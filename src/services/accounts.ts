// Contas de clientes: dois saldos SEPARADOS.
//  - "Cliente deve": valores lançados na conta e ainda não pagos (tabela receivables).
//  - "Cliente tem em haver": crédito pago antecipadamente ou concedido, para compras futuras (tabela credits).
// Os dois saldos NUNCA se compensam sozinhos: a compensação é uma ação explícita, confirmada e registrada.
import { db, uid } from '../data/db';
import { HAVER_METHOD_ID, type AccountItem, type CardBrand, type CreditEntry, type Receivable, type ReceivableEvent, type SaleDraft } from '../domain/types';
import { nowISO } from '../domain/dates';
import { formatBRL, roundCents } from '../domain/money';
import { audit, BusinessError, getSettings } from './core';
import { currentSession } from './cash';
import { applyStock } from './stock';
import { buildPayment, FIADO_TABLES, receiveFiado } from './fiado';
import { emptyDraft } from './drafts';
import { haverBalanceOf } from './haver';

export { haverBalanceOf, debtBalanceOf } from './haver';

/**
 * Adiciona haver ao cliente.
 *  - Com forma de pagamento: o cliente pagou antecipadamente (entra no caixa se for dinheiro).
 *  - Sem forma de pagamento: crédito concedido (ex.: troca), exige administrador.
 */
export async function addCredit(
  operatorId: string,
  input: { customerId: string; amountCents: number; methodId: string; acquirerId: string; installments: number; tenderedCents: number; notes: string; authorizedBy: string; cardBrand?: CardBrand | '' },
): Promise<CreditEntry> {
  if (!(input.amountCents > 0)) throw new BusinessError('Informe o valor do crédito.');
  return db.transaction('rw', [...FIADO_TABLES(), db.customers], async () => {
    const c = await db.customers.get(input.customerId);
    if (!c) throw new BusinessError('Cliente não encontrado.');
    const now = nowISO();
    let paymentId = '';
    let origin: CreditEntry['origin'] = 'credito_concedido';
    if (input.methodId) {
      if (input.methodId === HAVER_METHOD_ID) throw new BusinessError('Escolha uma forma de pagamento real para o crédito.');
      const m = await db.paymentMethods.get(input.methodId);
      if (!m) throw new BusinessError('Forma de pagamento não encontrada.');
      const session = await currentSession();
      if (!session) throw new BusinessError('Abra o caixa para receber o pagamento antecipado.');
      const acq = input.acquirerId ? await db.acquirers.get(input.acquirerId) : undefined;
      const p = buildPayment({ method: m, amountCents: input.amountCents, tenderedCents: input.tenderedCents, acquirer: acq, installments: input.installments, cardBrand: input.cardBrand, schedules: await db.feeSchedules.toArray(), saleId: '', receivableId: '', sessionId: session.id, operatorId, at: now });
      await db.payments.add(p);
      await db.cashMovements.add({ id: uid(), sessionId: session.id, kind: 'credito_cliente', methodKind: m.kind, physicalCash: m.physicalCash, amountCents: input.amountCents, reason: `Crédito (haver) de ${c.name}`, refType: 'credito', refId: input.customerId, operatorId, at: now });
      paymentId = p.id;
      origin = 'pagamento_antecipado';
    } else {
      const adm = input.authorizedBy ? await db.operators.get(input.authorizedBy) : undefined;
      if (!adm || adm.role !== 'admin') throw new BusinessError('Crédito sem pagamento exige autorização de administrador.');
      if (!input.notes.trim()) throw new BusinessError('Informe o motivo do crédito concedido.');
    }
    const row: CreditEntry = { id: uid(), customerId: input.customerId, kind: 'credito', amountCents: input.amountCents, origin, refType: paymentId ? 'pagamento' : 'manual', refId: paymentId, paymentId, operatorId, authorizedBy: input.authorizedBy, notes: input.notes.trim(), at: now };
    await db.credits.add(row);
    await audit(operatorId, 'conta.credito', 'customer', c.id, `Haver de ${formatBRL(input.amountCents)} para ${c.name} (${origin === 'pagamento_antecipado' ? 'pagamento antecipado' : 'crédito concedido'})`, row);
    return row;
  });
}

/**
 * Lança produtos ou valores avulsos na conta, SEM registrar venda (a venda acontece quando os
 * itens forem enviados ao PDV). Cada item vira uma pendência própria, para poder ser selecionado depois.
 * Produto do catálogo baixa o estoque no lançamento (a mercadoria saiu da loja); ao converter em
 * venda, o estoque não é baixado de novo.
 */
export async function launchToAccount(
  operatorId: string,
  input: { customerId: string; items: AccountItem[]; dueDate: string; notes: string; authorizedBy: string },
): Promise<Receivable[]> {
  if (!input.items.length) throw new BusinessError('Adicione ao menos um item.');
  return db.transaction('rw', [...FIADO_TABLES(), db.customers, db.products], async () => {
    const settings = await getSettings();
    const c = await db.customers.get(input.customerId);
    if (!c) throw new BusinessError('Cliente não encontrado.');
    if (settings.fiadoRequiresAdmin) {
      const adm = input.authorizedBy ? await db.operators.get(input.authorizedBy) : undefined;
      if (!adm || adm.role !== 'admin') throw new BusinessError('Lançar na conta precisa de autorização de um administrador.');
    }
    const now = nowISO();
    const out: Receivable[] = [];
    for (const raw of input.items) {
      if (!(raw.qty > 0)) throw new BusinessError('Quantidade inválida.');
      if (!(raw.unitPriceCents > 0)) throw new BusinessError(`Informe o valor de "${raw.description || 'item'}".`);
      const item: AccountItem = { ...raw, description: raw.description.trim(), totalCents: roundCents(raw.unitPriceCents * raw.qty) };
      if (item.kind === 'avulso' && !item.description) throw new BusinessError('Informe a descrição do valor avulso.');
      if (item.kind === 'sku') {
        const sku = item.skuId ? await db.skus.get(item.skuId) : undefined;
        if (!sku) throw new BusinessError('Produto não encontrado.');
      }
      const id = uid();
      if (item.kind === 'sku') {
        const mv = await applyStock({ skuId: item.skuId, type: 'conta', qty: -item.qty, reason: `Lançado na conta de ${c.name}`, refType: 'fiado', refId: id, operatorId, at: now });
        if (mv.balanceAfter < 0 && !settings.allowNegativeStock) throw new BusinessError(`Estoque insuficiente para "${item.description}".`);
      }
      const r: Receivable = {
        id,
        customerId: c.id,
        saleId: '',
        saleNumber: 0,
        origin: 'lancamento',
        item,
        stockMoved: item.kind === 'sku',
        convertedSaleId: '',
        description: `${item.qty !== 1 ? item.qty + '× ' : ''}${item.description}`,
        originalCents: item.totalCents,
        balanceCents: item.totalCents,
        dueDate: input.dueDate,
        status: 'aberto',
        operatorId,
        authorizedBy: input.authorizedBy,
        notes: input.notes,
        createdAt: now,
        updatedAt: now,
      };
      await db.receivables.add(r);
      await db.receivableEvents.add({ id: uid(), receivableId: id, type: 'abertura', amountCents: r.originalCents, paymentId: '', operatorId, notes: 'Lançamento na conta (sem venda registrada)', at: now });
      out.push(r);
    }
    await audit(operatorId, 'conta.lancar', 'customer', c.id, `${out.length} item(ns) lançado(s) na conta de ${c.name}: ${formatBRL(out.reduce((a, r) => a + r.originalCents, 0))}`, { ids: out.map((r) => r.id) });
    return out;
  });
}

/**
 * Prepara o carrinho a partir de itens selecionados na conta.
 *  - Itens de venda a prazo (origin 'venda'): modo RECEBIMENTO — liquida a venda original,
 *    sem criar outra venda, sem duplicar receita e sem mexer no estoque.
 *  - Lançamentos sem venda: modo VENDA — os itens viram uma venda nova; o estoque já baixado
 *    no lançamento não é baixado de novo; o valor já pago entra como "pago anteriormente".
 * Não é permitido misturar os dois tipos no mesmo envio.
 */
export async function buildDraftFromAccount(operatorId: string, customerId: string, receivableIds: string[]): Promise<SaleDraft> {
  const recs = (await db.receivables.bulkGet(receivableIds)).filter(Boolean) as Receivable[];
  if (!recs.length) throw new BusinessError('Selecione os itens da conta.');
  if (recs.some((r) => r.status !== 'aberto' || r.customerId !== customerId)) throw new BusinessError('Há item que não está em aberto ou é de outro cliente.');
  const kinds = new Set(recs.map((r) => r.origin ?? 'venda'));
  if (kinds.size > 1) throw new BusinessError('Envie separadamente as vendas a prazo e os lançamentos sem venda.');
  const d = emptyDraft(operatorId);
  d.customerId = customerId;
  if (kinds.has('venda')) {
    d.mode = 'recebimento';
    d.receivables = recs.map((r) => ({ receivableId: r.id, amountCents: r.balanceCents }));
    d.label = 'Recebimento de conta';
    return d;
  }
  d.mode = 'venda';
  const skuPrices = new Map((await db.skus.bulkGet(recs.map((r) => r.item?.skuId || '__'))).filter(Boolean).map((s) => [s!.id, s!.priceCents]));
  d.items = recs.map((r) => {
    const it = r.item!;
    return {
      id: uid(),
      kind: it.kind,
      skuId: it.skuId,
      qty: it.qty,
      discountCents: 0,
      description: it.description,
      // O preço combinado no lançamento vale na conversão (registrado como preço da linha).
      avulsoPriceCents: it.kind === 'avulso' ? it.unitPriceCents : undefined,
      priceOverride: it.kind === 'sku' ? { originalCents: skuPrices.get(it.skuId) ?? it.unitPriceCents, newCents: it.unitPriceCents, operatorId: r.operatorId, authorizedAt: r.createdAt, reason: 'Preço do lançamento em conta' } : null,
      fromReceivableId: r.id,
      stockMovedAtLaunch: !!r.stockMoved,
    };
  });
  d.priorPaidCents = recs.reduce((a, r) => a + (r.originalCents - r.balanceCents), 0);
  d.label = 'Itens da conta';
  return d;
}

/** Conclui um RECEBIMENTO de conta feito no PDV: distribui os pagamentos entre os itens selecionados. */
export async function settleAccountInPdv(operatorId: string, draft: SaleDraft) {
  if (draft.mode !== 'recebimento' || !draft.receivables?.length) throw new BusinessError('Nada a receber.');
  const total = draft.receivables.reduce((a, r) => a + r.amountCents, 0);
  const paid = draft.payments.reduce((a, p) => a + p.amountCents, 0);
  if (paid !== total) throw new BusinessError(`Os pagamentos (${formatBRL(paid)}) devem somar exatamente o valor a receber (${formatBRL(total)}).`);
  return db.transaction('rw', [...FIADO_TABLES(), db.drafts, db.customers], async () => {
    const queue = draft.receivables!.map((r) => ({ ...r }));
    for (const dp of draft.payments) {
      let left = dp.amountCents;
      const change = Math.max(0, dp.tenderedCents - dp.amountCents);
      for (const q of queue) {
        if (left <= 0) break;
        if (q.amountCents <= 0) continue;
        const part = Math.min(left, q.amountCents);
        const last = part === left;
        // O troco (dinheiro entregue a mais) fica registrado na última parte do pagamento.
        await receiveFiado(operatorId, q.receivableId, { amountCents: part, methodId: dp.methodId, acquirerId: dp.acquirerId, installments: dp.installments, cardBrand: dp.cardBrand, tenderedCents: part + (last ? change : 0), notes: 'Recebido pelo PDV' });
        const r = await db.receivables.get(q.receivableId);
        if (r) await db.receivableEvents.add({ id: uid(), receivableId: r.id, type: 'liquidacao_pdv', amountCents: part, paymentId: '', operatorId, notes: r.saleId ? `Liquida a venda original nº ${r.saleNumber} (sem nova venda)` : 'Recebido pelo PDV', at: nowISO() });
        q.amountCents -= part;
        left -= part;
      }
    }
    await db.drafts.delete(draft.id);
    await audit(operatorId, 'conta.receber_pdv', 'customer', draft.customerId, `Recebimento de conta no PDV: ${formatBRL(total)} em ${draft.receivables!.length} item(ns)`);
    return { totalCents: total, changeCents: draft.payments.reduce((a, p) => a + Math.max(0, p.tenderedCents - p.amountCents), 0) };
  });
}

// ----- Extrato -----
export interface StatementRow {
  at: string;
  operatorId: string;
  kind: 'compra' | 'lancamento' | 'pagamento' | 'compensacao' | 'cancelamento' | 'conversao' | 'credito' | 'uso_haver' | 'estorno_haver' | 'ajuste';
  label: string;
  origin: string;
  debtDelta: number; // efeito em "deve"
  haverDelta: number; // efeito em "haver"
  debtAfter: number;
  haverAfter: number;
  creditId?: string; // movimento de haver (para excluir crédito lançado por engano)
}

const KIND_LABEL: Record<StatementRow['kind'], string> = {
  compra: 'Compra lançada (venda a prazo)',
  lancamento: 'Lançamento na conta',
  pagamento: 'Pagamento',
  compensacao: 'Compensação com haver',
  cancelamento: 'Cancelamento',
  conversao: 'Convertido em venda',
  credito: 'Crédito adicionado (haver)',
  uso_haver: 'Haver usado em compra',
  estorno_haver: 'Estorno para o haver',
  ajuste: 'Ajuste',
};

/** Extrato cronológico com saldos "deve" e "haver" atualizados após cada movimento. */
export function buildStatement(recs: Receivable[], events: ReceivableEvent[], credits: CreditEntry[]): StatementRow[] {
  const recMap = new Map(recs.map((r) => [r.id, r]));
  const rows: Omit<StatementRow, 'debtAfter' | 'haverAfter'>[] = [];
  for (const e of events) {
    const r = recMap.get(e.receivableId);
    if (!r || e.type === 'liquidacao_pdv') continue;
    const ref = r.saleId ? `Venda nº ${r.saleNumber}` : 'Lançamento sem venda';
    if (e.type === 'abertura') rows.push({ at: e.at, operatorId: e.operatorId, kind: r.origin === 'lancamento' ? 'lancamento' : 'compra', label: r.description, origin: ref, debtDelta: e.amountCents, haverDelta: 0 });
    else if (e.type === 'baixa') {
      const comp = e.notes.startsWith('Compensado com haver');
      rows.push({ at: e.at, operatorId: e.operatorId, kind: comp ? 'compensacao' : 'pagamento', label: r.description, origin: ref, debtDelta: -e.amountCents, haverDelta: 0 });
    } else if (e.type === 'cancelamento') rows.push({ at: e.at, operatorId: e.operatorId, kind: 'cancelamento', label: `${r.description} – ${e.notes}`, origin: ref, debtDelta: -e.amountCents, haverDelta: 0 });
    else if (e.type === 'conversao') rows.push({ at: e.at, operatorId: e.operatorId, kind: 'conversao', label: `${r.description} – ${e.notes}`, origin: ref, debtDelta: -e.amountCents, haverDelta: 0 });
  }
  for (const c of credits) {
    const kind: StatementRow['kind'] = c.kind === 'credito' ? 'credito' : c.kind === 'uso' ? (c.origin === 'compensacao' ? 'compensacao' : 'uso_haver') : c.kind === 'estorno' ? 'estorno_haver' : 'ajuste';
    const origin = c.origin === 'pagamento_antecipado' ? 'Pagamento antecipado' : c.origin === 'credito_concedido' ? 'Crédito concedido' : c.origin === 'venda' ? 'Venda' : c.origin === 'compensacao' ? 'Compensação' : c.origin === 'estorno' ? 'Estorno/devolução' : 'Ajuste';
    rows.push({ at: c.at, operatorId: c.operatorId, kind, label: c.notes || KIND_LABEL[kind], origin, debtDelta: 0, haverDelta: c.amountCents, creditId: c.id });
  }
  rows.sort((a, b) => a.at.localeCompare(b.at));
  let debt = 0;
  let haver = 0;
  return rows.map((r) => {
    debt += r.debtDelta;
    haver += r.haverDelta;
    return { ...r, debtAfter: debt, haverAfter: haver };
  });
}

export const STATEMENT_KIND_LABEL = KIND_LABEL;

export async function customerSummary(customerId: string) {
  const [haver, recs] = await Promise.all([haverBalanceOf(customerId), db.receivables.where('customerId').equals(customerId).toArray()]);
  const open = recs.filter((r) => r.status === 'aberto');
  return { haverCents: haver, deveCents: open.reduce((a, r) => a + r.balanceCents, 0), openCount: open.length };
}

/**
 * Recebe (ou compensa com haver) vários itens da conta de uma vez, numa única transação.
 * O valor é distribuído do item mais antigo para o mais novo; cada baixa fica ligada ao seu item.
 */
export async function receiveAccountItems(
  operatorId: string,
  receivableIds: string[],
  input: { amountCents: number; methodId: string; acquirerId: string; installments: number; tenderedCents: number; notes: string; cardBrand?: CardBrand | '' },
) {
  if (!(input.amountCents > 0)) throw new BusinessError('Informe o valor.');
  return db.transaction('rw', [...FIADO_TABLES(), db.customers], async () => {
    const recs = ((await db.receivables.bulkGet(receivableIds)).filter(Boolean) as Receivable[])
      .filter((r) => r.status === 'aberto')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (!recs.length) throw new BusinessError('Nenhum item em aberto selecionado.');
    if (new Set(recs.map((r) => r.customerId)).size > 1) throw new BusinessError('Os itens são de clientes diferentes.');
    const due = recs.reduce((a, r) => a + r.balanceCents, 0);
    if (input.amountCents > due) throw new BusinessError(`Valor maior que o total selecionado (${formatBRL(due)}).`);
    const change = Math.max(0, input.tenderedCents - input.amountCents);
    let left = input.amountCents;
    let count = 0;
    for (const r of recs) {
      if (left <= 0) break;
      const part = Math.min(left, r.balanceCents);
      left -= part;
      count++;
      await receiveFiado(operatorId, r.id, { ...input, amountCents: part, tenderedCents: input.tenderedCents ? part + (left === 0 ? change : 0) : 0 });
    }
    return { count, changeCents: change };
  });
}
