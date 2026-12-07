// Fluxo de venda: conclusão atômica (venda + pagamentos + caixa + estoque + fiado + auditoria),
// cancelamento e devolução com estorno vinculado ao original.
import { db, uid } from '../data/db';
import type { Payment, Receivable, Sale, SaleDraft, SaleItem } from '../domain/types';
import { nowISO } from '../domain/dates';
import { buildLines, cartTotals, settlement, validateShares } from '../domain/cart';
import { calcFee } from '../domain/fees';
import { formatBRL, roundCents, sum } from '../domain/money';
import { audit, BusinessError, getSettings, nextCounter } from './core';
import { applyStock } from './stock';
import { currentSession } from './cash';

const TABLES_SALE = () => [
  db.sales,
  db.payments,
  db.cashMovements,
  db.cashSessions,
  db.skus,
  db.products,
  db.stockMovements,
  db.receivables,
  db.receivableEvents,
  db.audit,
  db.meta,
  db.drafts,
  db.paymentMethods,
  db.acquirers,
  db.feeSchedules,
  db.settings,
  db.customers,
  db.operators,
];

export async function completeSale(operatorId: string, draft: SaleDraft): Promise<Sale> {
  if (!draft.items.length) throw new BusinessError('O carrinho está vazio.');
  return db.transaction('rw', TABLES_SALE(), async () => {
    const settings = await getSettings();
    const session = await currentSession(settings.terminalName);
    if (!session) throw new BusinessError('Abra o caixa antes de concluir vendas.');
    const skuIds = draft.items.map((i) => i.skuId);
    const skus = await db.skus.bulkGet(skuIds);
    const skuMap = new Map(skus.filter(Boolean).map((s) => [s!.id, s!]));
    for (const it of draft.items) {
      const s = skuMap.get(it.skuId);
      if (!s) throw new BusinessError('Um item do carrinho não existe mais no cadastro.');
      if (!(it.qty > 0)) throw new BusinessError('Quantidade inválida em um item.');
    }
    const lines = buildLines(draft.items, (id) => skuMap.get(id)!.priceCents);
    const totals = cartTotals(lines);
    const shareErr = validateShares(lines, draft.shares);
    if (shareErr) throw new BusinessError(shareErr);
    const fiadoCents = draft.fiado?.amountCents ?? 0;
    const st = settlement(totals.totalCents, draft.payments, fiadoCents);
    if (st.remainingCents > 0) throw new BusinessError(`Ainda falta ${formatBRL(st.remainingCents)} para concluir. Registre o pagamento ou pendure como fiado.`);
    if (st.remainingCents < 0) throw new BusinessError('Os pagamentos ultrapassam o total da venda. Ajuste os valores (troco só é permitido em dinheiro).');
    if (draft.fiado) {
      if (!draft.fiado.customerId) throw new BusinessError('Selecione o cliente do fiado.');
      const c = await db.customers.get(draft.fiado.customerId);
      if (!c) throw new BusinessError('Cliente do fiado não encontrado.');
      if (settings.fiadoRequiresAdmin) {
        const auth = draft.fiado.authorizedBy ? await db.operators.get(draft.fiado.authorizedBy) : undefined;
        if (!auth || auth.role !== 'admin') throw new BusinessError('Fiado precisa de autorização de um administrador.');
      }
    }
    const methods = new Map((await db.paymentMethods.toArray()).map((m) => [m.id, m]));
    const acquirers = new Map((await db.acquirers.toArray()).map((a) => [a.id, a]));
    const schedules = await db.feeSchedules.toArray();

    const now = nowISO();
    const number = await nextCounter('counter.sale');
    const saleId = uid();
    let negative = false;
    const items: SaleItem[] = [];
    for (const l of lines) {
      const s = skuMap.get(l.skuId)!;
      const p = await db.products.get(s.productId);
      const mv = await applyStock({ skuId: s.id, type: 'venda', qty: -l.qty, reason: `Venda nº ${number}`, refType: 'venda', refId: saleId, operatorId, at: now });
      if (mv.balanceAfter < 0) negative = true;
      if (mv.balanceAfter < 0 && !settings.allowNegativeStock) throw new BusinessError(`Estoque insuficiente para "${p?.name}". A configuração atual não permite saldo negativo.`);
      items.push({
        id: l.id,
        skuId: s.id,
        productId: s.productId,
        name: p?.name ?? '(produto)',
        variantName: s.variantName,
        internalCode: s.internalCode,
        categoryId: p?.categoryId ?? '',
        unitPriceCents: l.unitPriceCents,
        unitCostCents: s.costCents,
        qty: l.qty,
        discountCents: Math.min(l.discountCents, roundCents(l.unitPriceCents * l.qty)),
        totalCents: l.totalCents,
        stockBefore: +(mv.balanceAfter + l.qty).toFixed(3),
        stockAfter: mv.balanceAfter,
        returnedQty: 0,
      });
    }

    const payments: Payment[] = [];
    for (const dp of draft.payments) {
      const m = methods.get(dp.methodId);
      if (!m) throw new BusinessError('Forma de pagamento não encontrada.');
      if (dp.amountCents <= 0) continue;
      if (!m.physicalCash && dp.tenderedCents > dp.amountCents) throw new BusinessError('Troco só é permitido em pagamentos em dinheiro.');
      if (m.usesAcquirer && !dp.acquirerId && acquirers.size > 0) throw new BusinessError(`Selecione a maquininha/conta para o pagamento em ${m.name}.`);
      const acq = dp.acquirerId ? acquirers.get(dp.acquirerId) : undefined;
      const inst = m.allowsInstallments ? Math.max(1, dp.installments || 1) : 1;
      const fee = calcFee(schedules, dp.acquirerId, m.kind, inst, dp.amountCents, now);
      const change = m.physicalCash ? Math.max(0, dp.tenderedCents - dp.amountCents) : 0;
      payments.push({
        id: uid(),
        saleId,
        receivableId: '',
        sessionId: session.id,
        shareId: dp.shareId,
        payerLabel: dp.payerLabel,
        methodId: m.id,
        methodName: m.name,
        kind: m.kind,
        physicalCash: m.physicalCash,
        amountCents: dp.amountCents,
        tenderedCents: m.physicalCash ? Math.max(dp.tenderedCents, dp.amountCents) : dp.amountCents,
        changeCents: change,
        acquirerId: acq?.id ?? '',
        acquirerName: acq?.name ?? '',
        installments: inst,
        feeScheduleId: fee.scheduleId,
        feeBp: fee.feeBp,
        feeCents: fee.feeCents,
        netCents: fee.netCents,
        expectedSettlement: fee.expectedSettlement,
        actualNetCents: null,
        actualNote: '',
        status: 'ativo',
        createdAt: now,
        operatorId,
        feeRecalcLog: [],
      });
    }
    await db.payments.bulkAdd(payments);
    for (const p of payments) {
      // O movimento de caixa registra o valor aplicado (entregue − troco). Só dinheiro é físico.
      await db.cashMovements.add({ id: uid(), sessionId: session.id, kind: 'venda', methodKind: p.kind, physicalCash: p.physicalCash, amountCents: p.amountCents, reason: `Venda nº ${number} – ${p.methodName}${p.payerLabel ? ' (' + p.payerLabel + ')' : ''}`, refType: 'venda', refId: saleId, operatorId, at: now });
    }

    if (draft.fiado && fiadoCents > 0) {
      const rec: Receivable = {
        id: uid(),
        customerId: draft.fiado.customerId,
        saleId,
        saleNumber: number,
        description: draft.fiado.shareId ? `Venda nº ${number} – ${draft.shares.find((s) => s.id === draft.fiado!.shareId)?.payerLabel ?? ''}` : `Venda nº ${number}`,
        originalCents: fiadoCents,
        balanceCents: fiadoCents,
        dueDate: draft.fiado.dueDate,
        status: 'aberto',
        operatorId,
        authorizedBy: draft.fiado.authorizedBy,
        notes: draft.fiado.notes,
        createdAt: now,
        updatedAt: now,
      };
      await db.receivables.add(rec);
      await db.receivableEvents.add({ id: uid(), receivableId: rec.id, type: 'abertura', amountCents: fiadoCents, paymentId: '', operatorId, notes: draft.fiado.notes, at: now });
      await audit(operatorId, 'fiado.abrir', 'receivable', rec.id, `Fiado de ${formatBRL(fiadoCents)} na venda nº ${number}`, { authorizedBy: draft.fiado.authorizedBy });
    }

    const sale: Sale = {
      id: saleId,
      number,
      sessionId: session.id,
      terminal: settings.terminalName,
      operatorId,
      customerId: draft.fiado?.customerId || draft.customerId || '',
      status: 'concluida',
      items,
      shares: draft.shares,
      subtotalCents: totals.subtotalCents,
      discountCents: totals.discountCents,
      totalCents: totals.totalCents,
      paidCents: st.paidCents,
      fiadoCents,
      changeCents: st.changeCents,
      negativeStock: negative,
      notes: '',
      createdAt: draft.createdAt,
      completedAt: now,
      canceledAt: '',
      cancelReason: '',
      canceledBy: '',
    };
    await db.sales.add(sale);
    await db.drafts.delete(draft.id);
    await audit(operatorId, 'venda.concluir', 'sale', saleId, `Venda nº ${number}: ${formatBRL(totals.totalCents)}${fiadoCents ? ` (fiado ${formatBRL(fiadoCents)})` : ''}${negative ? ' – estoque negativo' : ''}`);
    return sale;
  });
}

/** Cancela a venda inteira: estorna estoque, pagamentos e fiado sem apagar os originais. */
export async function cancelSale(operatorId: string, saleId: string, reason: string, refundMethod: 'mesma_forma' | 'dinheiro' = 'mesma_forma') {
  if (!reason.trim()) throw new BusinessError('Informe o motivo do cancelamento.');
  await db.transaction('rw', TABLES_SALE(), async () => {
    const sale = await db.sales.get(saleId);
    if (!sale) throw new BusinessError('Venda não encontrada.');
    if (sale.status === 'cancelada') throw new BusinessError('Venda já está cancelada.');
    const session = await currentSession();
    const payments = await db.payments.where('saleId').equals(saleId).filter((p) => p.status === 'ativo').toArray();
    const cashBack = sum(payments.filter((p) => p.physicalCash || refundMethod === 'dinheiro').map((p) => p.amountCents));
    if (cashBack > 0 && !session) throw new BusinessError('Para devolver dinheiro em espécie, abra o caixa primeiro.');
    const now = nowISO();
    for (const it of sale.items) {
      const q = it.qty - it.returnedQty;
      if (q > 0) await applyStock({ skuId: it.skuId, type: 'cancelamento', qty: q, reason: `Cancelamento venda nº ${sale.number}: ${reason}`, refType: 'venda', refId: sale.id, operatorId, at: now });
    }
    for (const p of payments) {
      await db.payments.update(p.id, { status: 'estornado' });
      const physical = p.physicalCash || refundMethod === 'dinheiro';
      if (session) {
        await db.cashMovements.add({ id: uid(), sessionId: session.id, kind: 'estorno', methodKind: physical ? 'dinheiro' : p.kind, physicalCash: physical, amountCents: -p.amountCents, reason: `Cancelamento venda nº ${sale.number} – ${p.methodName}`, refType: 'cancelamento', refId: sale.id, operatorId, at: now });
      }
    }
    const recs = await db.receivables.where('saleId').equals(saleId).toArray();
    for (const r of recs) {
      if (r.status === 'cancelado') continue;
      await db.receivables.update(r.id, { status: 'cancelado', balanceCents: 0, updatedAt: now });
      await db.receivableEvents.add({ id: uid(), receivableId: r.id, type: 'cancelamento', amountCents: r.balanceCents, paymentId: '', operatorId, notes: `Venda cancelada: ${reason}`, at: now });
    }
    await db.sales.update(saleId, { status: 'cancelada', canceledAt: now, cancelReason: reason.trim(), canceledBy: operatorId });
    await audit(operatorId, 'venda.cancelar', 'sale', saleId, `Venda nº ${sale.number} cancelada: ${reason}`, { refundMethod, cashBack });
  });
}

/** Devolução parcial de itens com reembolso. O valor reembolsado é proporcional ao total do item. */
export async function returnItems(operatorId: string, saleId: string, selection: Record<string, number>, refundMethodId: string, reason: string) {
  if (!reason.trim()) throw new BusinessError('Informe o motivo da devolução.');
  await db.transaction('rw', TABLES_SALE(), async () => {
    const sale = await db.sales.get(saleId);
    if (!sale || sale.status !== 'concluida') throw new BusinessError('Venda não encontrada ou cancelada.');
    const method = await db.paymentMethods.get(refundMethodId);
    if (!method) throw new BusinessError('Selecione a forma de reembolso.');
    const session = await currentSession();
    if (!session) throw new BusinessError('Abra o caixa para registrar a devolução.');
    const now = nowISO();
    let refund = 0;
    const items = sale.items.map((it) => ({ ...it }));
    for (const [itemId, q] of Object.entries(selection)) {
      if (!q) continue;
      const it = items.find((i) => i.id === itemId);
      if (!it) continue;
      if (q > it.qty - it.returnedQty + 1e-9) throw new BusinessError(`Quantidade de devolução maior que a vendida em "${it.name}".`);
      refund += roundCents((it.totalCents * q) / it.qty);
      it.returnedQty = +(it.returnedQty + q).toFixed(3);
      await applyStock({ skuId: it.skuId, type: 'devolucao', qty: q, reason: `Devolução venda nº ${sale.number}: ${reason}`, refType: 'venda', refId: sale.id, operatorId, at: now });
    }
    if (refund <= 0) throw new BusinessError('Selecione os itens a devolver.');
    await db.cashMovements.add({ id: uid(), sessionId: session.id, kind: 'estorno', methodKind: method.kind, physicalCash: method.physicalCash, amountCents: -refund, reason: `Devolução venda nº ${sale.number} – ${method.name}: ${reason}`, refType: 'devolucao', refId: sale.id, operatorId, at: now });
    await db.sales.update(saleId, { items });
    await audit(operatorId, 'venda.devolver', 'sale', saleId, `Devolução de ${formatBRL(refund)} na venda nº ${sale.number} (${method.name})`, { selection, reason });
  });
}
