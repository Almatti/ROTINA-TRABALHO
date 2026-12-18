// Fluxo de venda: conclusão atômica (venda + pagamentos + caixa + estoque + fiado + auditoria),
// cancelamento e devolução com estorno vinculado ao original.
import { db, uid } from '../data/db';
import { HAVER_METHOD_ID, type Payment, type Receivable, type Sale, type SaleDraft, type SaleItem } from '../domain/types';
import { nowISO } from '../domain/dates';
import { buildLines, cartTotals, settlement, validateShares } from '../domain/cart';
import { bestPromoFor } from '../domain/promo';
import { fiscalIssuesForItem } from '../integrations/fiscal';
import { buildPayment } from './fiado';
import { haverBalanceOf } from './haver';
import { formatBRL, roundCents, sum } from '../domain/money';
import { audit, BusinessError, getSettings, nextCounter } from './core';
import { applyStock, roundQty } from './stock';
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
  db.promotions,
  db.credits,
];

/** Resolve as linhas do carrinho com as regras vigentes (promoções, desconto total, acúmulo). */
export async function resolveDraftLines(draft: SaleDraft, atISO = nowISO()) {
  const settings = await getSettings();
  const promos = await db.promotions.where('status').equals('ativa').toArray();
  const skuIds = draft.items.filter((i) => (i.kind ?? 'sku') === 'sku').map((i) => i.skuId);
  const skus = await db.skus.bulkGet(skuIds);
  const skuMap = new Map(skus.filter(Boolean).map((s) => [s!.id, s!]));
  const lines = buildLines(draft.items, {
    skuPrice: (id) => skuMap.get(id)?.priceCents ?? 0,
    promoFor: (id, price) => bestPromoFor(promos, id, price, atISO),
    saleDiscountCents: draft.saleDiscountCents ?? 0,
    allowPromoStacking: settings.allowPromoStacking,
  });
  return { lines, skuMap, settings };
}

export async function completeSale(operatorId: string, draft: SaleDraft): Promise<Sale> {
  if (draft.mode === 'recebimento') throw new BusinessError('Este carrinho é um recebimento de conta. Use a conclusão de recebimento.');
  if (!draft.items.length) throw new BusinessError('O carrinho está vazio.');
  return db.transaction('rw', TABLES_SALE(), async () => {
    const now = nowISO();
    const { lines, skuMap, settings } = await resolveDraftLines(draft, now);
    const session = await currentSession(settings.terminalName);
    if (!session) throw new BusinessError('Abra o caixa antes de concluir vendas.');
    for (const it of draft.items) {
      const kind = it.kind ?? 'sku';
      if (!(it.qty > 0)) throw new BusinessError('Quantidade inválida em um item.');
      if (kind === 'avulso') {
        if (!it.description?.trim()) throw new BusinessError('Item avulso sem descrição.');
        if (!((it.avulsoPriceCents ?? 0) > 0)) throw new BusinessError(`Informe o valor do item avulso "${it.description}".`);
      } else if (!skuMap.get(it.skuId)) throw new BusinessError('Um item do carrinho não existe mais no cadastro.');
      if (it.priceOverride && !(it.priceOverride.newCents >= 0)) throw new BusinessError('Preço alterado inválido.');
    }
    const totals = cartTotals(lines);
    const shareErr = validateShares(lines, draft.shares);
    if (shareErr) throw new BusinessError(shareErr);

    // Itens vindos da conta do cliente (lançados sem venda): conferir e somar o que já foi pago.
    const fromIds = [...new Set(draft.items.map((i) => i.fromReceivableId).filter(Boolean) as string[])];
    const fromRecs = fromIds.length ? ((await db.receivables.bulkGet(fromIds)).filter(Boolean) as Receivable[]) : [];
    const customerId = draft.fiado?.customerId || draft.customerId || '';
    for (const r of fromRecs) {
      if (r.status !== 'aberto' || r.origin !== 'lancamento') throw new BusinessError(`O item "${r.description}" não está mais em aberto na conta.`);
      if (r.customerId !== customerId) throw new BusinessError('Itens da conta pertencem a outro cliente.');
    }
    if (fromRecs.length !== fromIds.length) throw new BusinessError('Item da conta não encontrado.');
    const priorPaid = sum(fromRecs.map((r) => r.originalCents - r.balanceCents));

    const fiadoCents = draft.fiado?.amountCents ?? 0;
    const st = settlement(totals.totalCents, draft.payments, fiadoCents, priorPaid);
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
    const haverUse = sum(draft.payments.filter((p) => p.methodId === HAVER_METHOD_ID).map((p) => p.amountCents));
    if (haverUse > 0) {
      if (!customerId) throw new BusinessError('Selecione o cliente para usar o haver.');
      const bal = await haverBalanceOf(customerId);
      if (haverUse > bal) throw new BusinessError(`Haver disponível (${formatBRL(bal)}) é menor que o valor usado (${formatBRL(haverUse)}).`);
    }
    const methods = new Map((await db.paymentMethods.toArray()).map((m) => [m.id, m]));
    const acquirers = new Map((await db.acquirers.toArray()).map((a) => [a.id, a]));
    const schedules = await db.feeSchedules.toArray();

    const number = await nextCounter('counter.sale');
    const saleId = uid();
    let negative = false;
    const items: SaleItem[] = [];
    const saleFiscalIssues: string[] = [];
    for (const l of lines) {
      const it = draft.items.find((i) => i.id === l.id)!;
      const base = { id: l.id, kind: l.kind, unitPriceCents: l.unitPriceCents, qty: l.qty, discountCents: l.discountCents, totalCents: l.totalCents, returnedQty: 0, originalUnitPriceCents: l.originalUnitCents, promoId: l.promoId || undefined, promoName: l.promoName || undefined, promoDiscountCents: l.promoDiscountCents, priceOverride: it.priceOverride ?? null, saleDiscountShareCents: l.saleDiscountShareCents };
      if (l.kind === 'avulso') {
        const issues = fiscalIssuesForItem('avulso', undefined, it.description ?? '');
        saleFiscalIssues.push(...issues);
        items.push({ ...base, skuId: '', productId: '', name: it.description!.trim(), variantName: '', internalCode: '', categoryId: '', unitCostCents: 0, stockBefore: 0, stockAfter: 0, fiscalIssues: issues, stockMovedAtLaunch: false });
        continue;
      }
      const s = skuMap.get(l.skuId)!;
      const p = await db.products.get(s.productId);
      const label = (p?.name ?? '') + (s.variantName ? ` ${s.variantName}` : '');
      let before = s.stockQty;
      let after = s.stockQty;
      if (!it.stockMovedAtLaunch) {
        const mv = await applyStock({ skuId: s.id, type: 'venda', qty: -l.qty, reason: `Venda nº ${number}`, refType: 'venda', refId: saleId, operatorId, at: now });
        // Saldo antes/depois em unidades desta variação (para "por unidade", convertido do maço).
        const per = s.stockLink?.perPack || 1;
        after = roundQty(mv.balanceAfter * per);
        before = roundQty((mv.balanceAfter - mv.qty) * per);
        if (mv.balanceAfter < 0) negative = true;
        if (mv.balanceAfter < 0 && !settings.allowNegativeStock) throw new BusinessError(`Estoque insuficiente para "${p?.name}". A configuração atual não permite saldo negativo.`);
      }
      const issues = fiscalIssuesForItem('sku', s, label);
      saleFiscalIssues.push(...issues);
      items.push({ ...base, skuId: s.id, productId: s.productId, name: p?.name ?? '(produto)', variantName: s.variantName, internalCode: s.internalCode, categoryId: p?.categoryId ?? '', unitCostCents: s.costCents, stockBefore: before, stockAfter: after, fiscalIssues: issues, stockMovedAtLaunch: !!it.stockMovedAtLaunch });
    }

    const payments: Payment[] = [];
    for (const dp of draft.payments) {
      const m = methods.get(dp.methodId);
      if (!m) throw new BusinessError('Forma de pagamento não encontrada.');
      if (dp.amountCents <= 0) continue;
      if (!m.physicalCash && dp.tenderedCents > dp.amountCents) throw new BusinessError('Troco só é permitido em pagamentos em dinheiro.');
      if (m.usesAcquirer && !dp.acquirerId && acquirers.size > 0) throw new BusinessError(`Selecione a maquininha/conta para o pagamento em ${m.name}.`);
      const acq = dp.acquirerId ? acquirers.get(dp.acquirerId) : undefined;
      payments.push(buildPayment({ method: m, amountCents: dp.amountCents, tenderedCents: dp.tenderedCents, acquirer: acq, installments: dp.installments, cardBrand: dp.cardBrand, schedules, saleId, receivableId: '', sessionId: session.id, shareId: dp.shareId, payerLabel: dp.payerLabel, operatorId, at: now }));
    }
    await db.payments.bulkAdd(payments);
    for (const p of payments) {
      if (p.methodId === HAVER_METHOD_ID) {
        // Uso de haver: não é dinheiro novo e não passa pelo caixa.
        await db.credits.add({ id: uid(), customerId, kind: 'uso', amountCents: -p.amountCents, origin: 'venda', refType: 'venda', refId: saleId, paymentId: p.id, operatorId, authorizedBy: '', notes: `Usado na venda nº ${number}`, at: now });
        continue;
      }
      // O movimento de caixa registra o valor aplicado (entregue − troco). Só dinheiro é físico.
      await db.cashMovements.add({ id: uid(), sessionId: session.id, kind: 'venda', methodKind: p.kind, physicalCash: p.physicalCash, amountCents: p.amountCents, reason: `Venda nº ${number} – ${p.methodName}${p.payerLabel ? ' (' + p.payerLabel + ')' : ''}`, refType: 'venda', refId: saleId, operatorId, at: now });
    }

    // Conversão de lançamentos da conta em venda: baixa as pendências e vincula pagamentos anteriores.
    for (const r of fromRecs) {
      await db.receivables.update(r.id, { status: 'convertido', balanceCents: 0, convertedSaleId: saleId, saleId, saleNumber: number, updatedAt: now });
      await db.receivableEvents.add({ id: uid(), receivableId: r.id, type: 'conversao', amountCents: r.balanceCents, paymentId: '', operatorId, notes: `Convertido na venda nº ${number}`, at: now });
      await db.payments.where('receivableId').equals(r.id).modify({ saleId });
    }

    if (draft.fiado && fiadoCents > 0) {
      const rec: Receivable = {
        id: uid(),
        customerId: draft.fiado.customerId,
        saleId,
        saleNumber: number,
        origin: 'venda',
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
      customerId,
      status: 'concluida',
      items,
      shares: draft.shares,
      subtotalCents: totals.subtotalCents,
      discountCents: totals.discountCents,
      saleDiscountCents: totals.saleDiscountCents,
      originalCents: totals.originalCents,
      promoDiscountCents: totals.promoDiscountCents,
      totalCents: totals.totalCents,
      paidCents: st.paidCents,
      fiadoCents,
      changeCents: st.changeCents,
      negativeStock: negative,
      fromReceivableIds: fromIds.length ? fromIds : undefined,
      fiscalStatus: 'nao_emitida',
      fiscalIssues: saleFiscalIssues,
      notes: '',
      createdAt: draft.createdAt,
      completedAt: now,
      canceledAt: '',
      cancelReason: '',
      canceledBy: '',
    };
    await db.sales.add(sale);
    await db.drafts.delete(draft.id);
    for (const it of items) {
      if (it.priceOverride && !it.stockMovedAtLaunch) {
        await audit(it.priceOverride.operatorId, 'venda.preco_alterado', 'sale', saleId, `Preço alterado na venda nº ${number}: "${it.name}${it.variantName ? ' ' + it.variantName : ''}" de ${formatBRL(it.priceOverride.originalCents)} para ${formatBRL(it.priceOverride.newCents)} (operador ${operatorId === it.priceOverride.operatorId ? 'responsável pela venda' : 'diferente do que concluiu'})`, { ...it.priceOverride, saleNumber: number, itemId: it.id, concludedBy: operatorId });
      }
    }
    if (totals.discountCents > 0) await audit(operatorId, 'venda.desconto', 'sale', saleId, `Descontos na venda nº ${number}: ${formatBRL(totals.discountCents)} (itens ${formatBRL(totals.itemDiscountCents)}, total ${formatBRL(totals.saleDiscountCents)})`);
    await audit(operatorId, 'venda.concluir', 'sale', saleId, `Venda nº ${number}: ${formatBRL(totals.totalCents)}${fiadoCents ? ` (fiado ${formatBRL(fiadoCents)})` : ''}${haverUse ? ` (haver ${formatBRL(haverUse)})` : ''}${negative ? ' – estoque negativo' : ''}`);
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
    const cashBack = sum(payments.filter((p) => p.methodId !== HAVER_METHOD_ID && (p.physicalCash || refundMethod === 'dinheiro')).map((p) => p.amountCents));
    if (cashBack > 0 && !session) throw new BusinessError('Para devolver dinheiro em espécie, abra o caixa primeiro.');
    const now = nowISO();
    for (const it of sale.items) {
      const q = it.qty - it.returnedQty;
      if (q > 0 && it.skuId) await applyStock({ skuId: it.skuId, type: 'cancelamento', qty: q, reason: `Cancelamento venda nº ${sale.number}: ${reason}`, refType: 'venda', refId: sale.id, operatorId, at: now });
    }
    for (const p of payments) {
      await db.payments.update(p.id, { status: 'estornado' });
      if (p.methodId === HAVER_METHOD_ID) {
        await db.credits.add({ id: uid(), customerId: sale.customerId, kind: 'estorno', amountCents: p.amountCents, origin: 'estorno', refType: 'venda', refId: sale.id, paymentId: p.id, operatorId, authorizedBy: '', notes: `Haver devolvido pelo cancelamento da venda nº ${sale.number}`, at: now });
        continue;
      }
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
      if (it.skuId) await applyStock({ skuId: it.skuId, type: 'devolucao', qty: q, reason: `Devolução venda nº ${sale.number}: ${reason}`, refType: 'venda', refId: sale.id, operatorId, at: now });
    }
    if (refund <= 0) throw new BusinessError('Selecione os itens a devolver.');
    if (method.id === HAVER_METHOD_ID) {
      if (!sale.customerId) throw new BusinessError('Venda sem cliente: não é possível devolver como haver.');
      await db.credits.add({ id: uid(), customerId: sale.customerId, kind: 'estorno', amountCents: refund, origin: 'estorno', refType: 'venda', refId: sale.id, paymentId: '', operatorId, authorizedBy: '', notes: `Devolução da venda nº ${sale.number}: ${reason}`, at: now });
    } else await db.cashMovements.add({ id: uid(), sessionId: session.id, kind: 'estorno', methodKind: method.kind, physicalCash: method.physicalCash, amountCents: -refund, reason: `Devolução venda nº ${sale.number} – ${method.name}: ${reason}`, refType: 'devolucao', refId: sale.id, operatorId, at: now });
    await db.sales.update(saleId, { items });
    await audit(operatorId, 'venda.devolver', 'sale', saleId, `Devolução de ${formatBRL(refund)} na venda nº ${sale.number} (${method.name})`, { selection, reason });
  });
}
