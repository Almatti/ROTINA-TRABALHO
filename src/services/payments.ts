// Formas de pagamento, maquininhas/contas recebedoras, tabelas de taxas com vigência,
// recálculo explícito e conciliação (valor realmente recebido).
import { db, uid } from '../data/db';
import type { Acquirer, CardBrand, FeeSchedule, PaymentMethod } from '../domain/types';
import { nowISO } from '../domain/dates';
import { brandLabel, calcFee } from '../domain/fees';
import { formatBRL, formatBp } from '../domain/money';
import { audit, BusinessError } from './core';

export async function savePaymentMethod(operatorId: string, m: PaymentMethod) {
  if (!m.name.trim()) throw new BusinessError('Informe o nome da forma de pagamento.');
  const row = { ...m, name: m.name.trim(), physicalCash: m.kind === 'dinheiro' };
  await db.transaction('rw', db.paymentMethods, db.audit, async () => {
    await db.paymentMethods.put(row);
    await audit(operatorId, 'pagamento.forma', 'paymentMethod', m.id, `Forma de pagamento: ${m.name}`, row);
  });
}

export async function saveAcquirer(operatorId: string, a: Partial<Acquirer> & { name: string }) {
  if (!a.name.trim()) throw new BusinessError('Informe o nome da maquininha/conta.');
  const row: Acquirer = { id: a.id ?? uid(), name: a.name.trim(), notes: a.notes ?? '', active: a.active ?? true, createdAt: a.createdAt ?? nowISO() };
  await db.transaction('rw', db.acquirers, db.audit, async () => {
    await db.acquirers.put(row);
    await audit(operatorId, 'maquininha.salvar', 'acquirer', row.id, `Maquininha/conta: ${row.name}`);
  });
  return row;
}

/** Cria nova tabela de taxas. Tabelas anteriores são preservadas para vendas antigas. */
export async function addFeeSchedule(operatorId: string, s: Omit<FeeSchedule, 'id' | 'createdAt' | 'createdBy'>) {
  if (!s.acquirerId) throw new BusinessError('Selecione a maquininha/conta.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.validFrom)) throw new BusinessError('Informe a data de início de vigência.');
  const brandBps = Object.values(s.brandRates ?? {}).flatMap((r) => (r ? [r.debitoBp, r.creditoAvistaBp, ...Object.values(r.creditoParceladoBp)] : []));
  const all = [s.pixBp, s.debitoBp, s.creditoAvistaBp, s.transferenciaBp, s.outroBp, ...Object.values(s.creditoParceladoBp), ...brandBps];
  if (all.some((v) => v < 0 || v > 5000)) throw new BusinessError('Taxas devem estar entre 0% e 50%.');
  const row: FeeSchedule = { ...s, id: uid(), createdAt: nowISO(), createdBy: operatorId };
  await db.transaction('rw', db.feeSchedules, db.audit, async () => {
    await db.feeSchedules.add(row);
    await audit(operatorId, 'taxa.nova', 'feeSchedule', row.id, `Nova tabela de taxas vigente a partir de ${s.validFrom}`, row);
  });
  return row;
}

/** Recalcula taxas de pagamentos já registrados (ação explícita, com registro). */
export async function recalcFees(operatorId: string, paymentIds: string[], reason: string) {
  if (!reason.trim()) throw new BusinessError('Informe o motivo do recálculo.');
  let changed = 0;
  await db.transaction('rw', db.payments, db.feeSchedules, db.audit, async () => {
    const schedules = await db.feeSchedules.toArray();
    for (const id of paymentIds) {
      const p = await db.payments.get(id);
      if (!p || !p.acquirerId) continue;
      const f = calcFee(schedules, p.acquirerId, p.kind, p.installments, p.amountCents, p.createdAt, p.cardBrand);
      if (f.feeCents === p.feeCents && f.feeBp === p.feeBp) continue;
      const log = `${new Date().toLocaleString('pt-BR')}: taxa ${formatBp(p.feeBp)} (${formatBRL(p.feeCents)}) → ${formatBp(f.feeBp)} (${formatBRL(f.feeCents)}). Motivo: ${reason}`;
      await db.payments.update(id, { feeBp: f.feeBp, feeCents: f.feeCents, netCents: f.netCents, feeScheduleId: f.scheduleId, expectedSettlement: f.expectedSettlement, feeRecalcLog: [...(p.feeRecalcLog ?? []), log] });
      changed++;
    }
    await audit(operatorId, 'taxa.recalcular', 'payment', '', `Recálculo de taxas: ${changed} pagamento(s) alterado(s). ${reason}`, { paymentIds });
  });
  return changed;
}

/** Informa/corrige a bandeira do cartão de um pagamento e recalcula a taxa estimada (com registro). */
export async function setCardBrand(operatorId: string, paymentId: string, brand: CardBrand | '') {
  await db.transaction('rw', db.payments, db.feeSchedules, db.audit, async () => {
    const p = await db.payments.get(paymentId);
    if (!p) throw new BusinessError('Pagamento não encontrado.');
    if (p.kind !== 'debito' && p.kind !== 'credito') throw new BusinessError('Bandeira só se aplica a cartão.');
    const f = calcFee(await db.feeSchedules.toArray(), p.acquirerId, p.kind, p.installments, p.amountCents, p.createdAt, brand);
    const log = `${new Date().toLocaleString('pt-BR')}: bandeira ${brandLabel(p.cardBrand) || 'não informada'} → ${brandLabel(brand) || 'não informada'}; taxa ${formatBp(p.feeBp)} (${formatBRL(p.feeCents)}) → ${formatBp(f.feeBp)} (${formatBRL(f.feeCents)})`;
    await db.payments.update(paymentId, { cardBrand: brand, feeBp: f.feeBp, feeCents: f.feeCents, netCents: f.netCents, feeScheduleId: f.scheduleId, feeRecalcLog: [...(p.feeRecalcLog ?? []), log] });
    await audit(operatorId, 'pagamento.bandeira', 'payment', paymentId, log);
  });
}

/** Informa o valor efetivamente recebido para comparar com o estimado. */
export async function setActualNet(operatorId: string, paymentId: string, actualNetCents: number | null, note: string) {
  await db.transaction('rw', db.payments, db.audit, async () => {
    const p = await db.payments.get(paymentId);
    if (!p) throw new BusinessError('Pagamento não encontrado.');
    await db.payments.update(paymentId, { actualNetCents, actualNote: note });
    const diff = actualNetCents == null ? 0 : actualNetCents - p.netCents;
    await audit(operatorId, 'pagamento.realizado', 'payment', paymentId, actualNetCents == null ? 'Valor realizado removido' : `Realizado ${formatBRL(actualNetCents)} (estimado ${formatBRL(p.netCents)}, divergência ${formatBRL(diff)})`);
  });
}
