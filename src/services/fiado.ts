// Fiado (venda a prazo excepcional): baixas parciais, quitação e cancelamento controlado.
import { db, uid } from '../data/db';
import type { Customer, Payment } from '../domain/types';
import { nowISO } from '../domain/dates';
import { calcFee } from '../domain/fees';
import { formatBRL } from '../domain/money';
import { audit, BusinessError } from './core';
import { currentSession } from './cash';

export async function saveCustomer(operatorId: string, c: Partial<Customer> & { name: string }) {
  if (!c.name.trim()) throw new BusinessError('Informe o nome do cliente.');
  const t = nowISO();
  const row: Customer = { id: c.id ?? uid(), name: c.name.trim(), phone: c.phone ?? '', document: c.document ?? '', notes: c.notes ?? '', createdAt: c.createdAt ?? t, updatedAt: t };
  await db.transaction('rw', db.customers, db.audit, async () => {
    await db.customers.put(row);
    await audit(operatorId, 'cliente.salvar', 'customer', row.id, `Cliente: ${row.name}`);
  });
  return row;
}

export async function receiveFiado(
  operatorId: string,
  receivableId: string,
  input: { amountCents: number; methodId: string; acquirerId: string; installments: number; tenderedCents: number; notes: string },
) {
  if (!(input.amountCents > 0)) throw new BusinessError('Informe o valor recebido.');
  await db.transaction('rw', [db.receivables, db.receivableEvents, db.payments, db.cashMovements, db.cashSessions, db.paymentMethods, db.acquirers, db.feeSchedules, db.audit, db.settings], async () => {
    const r = await db.receivables.get(receivableId);
    if (!r || r.status !== 'aberto') throw new BusinessError('Fiado não está em aberto.');
    if (input.amountCents > r.balanceCents) throw new BusinessError(`Valor maior que o saldo devedor (${formatBRL(r.balanceCents)}).`);
    const m = await db.paymentMethods.get(input.methodId);
    if (!m) throw new BusinessError('Selecione a forma de pagamento.');
    const session = await currentSession();
    if (!session) throw new BusinessError('Abra o caixa para registrar o recebimento.');
    const acq = input.acquirerId ? await db.acquirers.get(input.acquirerId) : undefined;
    const now = nowISO();
    const fee = calcFee(await db.feeSchedules.toArray(), input.acquirerId, m.kind, input.installments || 1, input.amountCents, now);
    const p: Payment = {
      id: uid(),
      saleId: r.saleId,
      receivableId: r.id,
      sessionId: session.id,
      shareId: '',
      payerLabel: '',
      methodId: m.id,
      methodName: m.name,
      kind: m.kind,
      physicalCash: m.physicalCash,
      amountCents: input.amountCents,
      tenderedCents: m.physicalCash ? Math.max(input.tenderedCents, input.amountCents) : input.amountCents,
      changeCents: m.physicalCash ? Math.max(0, input.tenderedCents - input.amountCents) : 0,
      acquirerId: acq?.id ?? '',
      acquirerName: acq?.name ?? '',
      installments: input.installments || 1,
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
    };
    await db.payments.add(p);
    await db.cashMovements.add({ id: uid(), sessionId: session.id, kind: 'recebimento_fiado', methodKind: m.kind, physicalCash: m.physicalCash, amountCents: input.amountCents, reason: `Recebimento de fiado – ${r.description}`, refType: 'fiado', refId: r.id, operatorId, at: now });
    const balance = r.balanceCents - input.amountCents;
    await db.receivables.update(r.id, { balanceCents: balance, status: balance === 0 ? 'quitado' : 'aberto', updatedAt: now });
    await db.receivableEvents.add({ id: uid(), receivableId: r.id, type: 'baixa', amountCents: input.amountCents, paymentId: p.id, operatorId, notes: input.notes, at: now });
    await audit(operatorId, 'fiado.baixa', 'receivable', r.id, `Baixa de ${formatBRL(input.amountCents)} (${m.name}). Saldo: ${formatBRL(balance)}`);
  });
}

export async function cancelFiado(operatorId: string, receivableId: string, reason: string) {
  if (!reason.trim()) throw new BusinessError('Informe o motivo do cancelamento.');
  await db.transaction('rw', db.receivables, db.receivableEvents, db.audit, db.operators, async () => {
    const op = await db.operators.get(operatorId);
    if (op?.role !== 'admin') throw new BusinessError('Somente administradores podem cancelar um fiado.');
    const r = await db.receivables.get(receivableId);
    if (!r || r.status !== 'aberto') throw new BusinessError('Fiado não está em aberto.');
    const now = nowISO();
    await db.receivables.update(r.id, { status: 'cancelado', balanceCents: 0, updatedAt: now });
    await db.receivableEvents.add({ id: uid(), receivableId: r.id, type: 'cancelamento', amountCents: r.balanceCents, paymentId: '', operatorId, notes: reason.trim(), at: now });
    await audit(operatorId, 'fiado.cancelar', 'receivable', r.id, `Fiado cancelado (saldo ${formatBRL(r.balanceCents)} perdoado): ${reason}`);
  });
}
