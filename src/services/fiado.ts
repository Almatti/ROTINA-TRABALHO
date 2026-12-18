// Fiado (venda a prazo excepcional): baixas parciais, quitação e cancelamento controlado.
import { db, uid } from '../data/db';
import { HAVER_METHOD_ID, type CardBrand, type Customer, type FeeSchedule, type Payment, type PaymentMethod } from '../domain/types';
import { nowISO } from '../domain/dates';
import { calcFee } from '../domain/fees';
import { formatBRL } from '../domain/money';
import { audit, BusinessError } from './core';
import { currentSession } from './cash';
import { applyStock } from './stock';
import { haverBalanceOf } from './haver';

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

/** Monta um registro de pagamento com taxa estimada (sem gravar). */
export function buildPayment(args: {
  method: PaymentMethod;
  amountCents: number;
  tenderedCents: number;
  acquirer?: { id: string; name: string };
  installments: number;
  cardBrand?: CardBrand | '';
  schedules: FeeSchedule[];
  saleId: string;
  receivableId: string;
  sessionId: string;
  shareId?: string;
  payerLabel?: string;
  operatorId: string;
  at: string;
}): Payment {
  const { method: m } = args;
  const inst = m.allowsInstallments ? Math.max(1, args.installments || 1) : 1;
  const brand = m.kind === 'debito' || m.kind === 'credito' ? args.cardBrand || '' : '';
  const fee = calcFee(args.schedules, args.acquirer?.id ?? '', m.kind, inst, args.amountCents, args.at, brand);
  return {
    id: uid(),
    saleId: args.saleId,
    receivableId: args.receivableId,
    sessionId: args.sessionId,
    shareId: args.shareId ?? '',
    payerLabel: args.payerLabel ?? '',
    methodId: m.id,
    methodName: m.name,
    kind: m.kind,
    physicalCash: m.physicalCash,
    amountCents: args.amountCents,
    tenderedCents: m.physicalCash ? Math.max(args.tenderedCents, args.amountCents) : args.amountCents,
    changeCents: m.physicalCash ? Math.max(0, args.tenderedCents - args.amountCents) : 0,
    acquirerId: args.acquirer?.id ?? '',
    acquirerName: args.acquirer?.name ?? '',
    installments: inst,
    cardBrand: brand,
    feeScheduleId: fee.scheduleId,
    feeBp: fee.feeBp,
    feeCents: fee.feeCents,
    netCents: fee.netCents,
    expectedSettlement: fee.expectedSettlement,
    actualNetCents: null,
    actualNote: '',
    status: 'ativo',
    createdAt: args.at,
    operatorId: args.operatorId,
    feeRecalcLog: [],
  };
}

export const FIADO_TABLES = () => [db.receivables, db.receivableEvents, db.payments, db.cashMovements, db.cashSessions, db.paymentMethods, db.acquirers, db.feeSchedules, db.audit, db.settings, db.credits, db.skus, db.stockMovements, db.operators];

/**
 * Baixa (parcial ou total) de um valor devido. Com a forma "Haver do cliente", é uma COMPENSAÇÃO:
 * consome o haver e reduz a dívida, sem entrar dinheiro no caixa (a tela pede confirmação explícita).
 */
export async function receiveFiado(
  operatorId: string,
  receivableId: string,
  input: { amountCents: number; methodId: string; acquirerId: string; installments: number; tenderedCents: number; notes: string; cardBrand?: CardBrand | '' },
): Promise<Payment> {
  if (!(input.amountCents > 0)) throw new BusinessError('Informe o valor recebido.');
  return db.transaction('rw', FIADO_TABLES(), async () => {
    const r = await db.receivables.get(receivableId);
    if (!r || r.status !== 'aberto') throw new BusinessError('Esta conta não está em aberto.');
    if (input.amountCents > r.balanceCents) throw new BusinessError(`Valor maior que o saldo devedor (${formatBRL(r.balanceCents)}).`);
    const m = await db.paymentMethods.get(input.methodId);
    if (!m) throw new BusinessError('Selecione a forma de pagamento.');
    const isHaver = m.id === HAVER_METHOD_ID;
    const session = await currentSession();
    if (!session && !isHaver) throw new BusinessError('Abra o caixa para registrar o recebimento.');
    if (isHaver) {
      const bal = await haverBalanceOf(r.customerId);
      if (input.amountCents > bal) throw new BusinessError(`Haver disponível (${formatBRL(bal)}) é menor que o valor a compensar.`);
    }
    const acq = input.acquirerId ? await db.acquirers.get(input.acquirerId) : undefined;
    const now = nowISO();
    const p = buildPayment({ method: m, amountCents: input.amountCents, tenderedCents: input.tenderedCents, acquirer: acq, installments: input.installments, cardBrand: input.cardBrand, schedules: await db.feeSchedules.toArray(), saleId: r.saleId, receivableId: r.id, sessionId: session?.id ?? '', operatorId, at: now });
    await db.payments.add(p);
    if (isHaver) {
      await db.credits.add({ id: uid(), customerId: r.customerId, kind: 'uso', amountCents: -input.amountCents, origin: 'compensacao', refType: 'fiado', refId: r.id, paymentId: p.id, operatorId, authorizedBy: '', notes: `Compensação com ${r.description}${input.notes ? ' – ' + input.notes : ''}`, at: now });
    } else {
      await db.cashMovements.add({ id: uid(), sessionId: session!.id, kind: 'recebimento_fiado', methodKind: m.kind, physicalCash: m.physicalCash, amountCents: input.amountCents, reason: `Recebimento de conta – ${r.description}`, refType: 'fiado', refId: r.id, operatorId, at: now });
    }
    const balance = r.balanceCents - input.amountCents;
    await db.receivables.update(r.id, { balanceCents: balance, status: balance === 0 ? 'quitado' : 'aberto', updatedAt: now });
    await db.receivableEvents.add({ id: uid(), receivableId: r.id, type: 'baixa', amountCents: input.amountCents, paymentId: p.id, operatorId, notes: (isHaver ? 'Compensado com haver. ' : '') + input.notes, at: now });
    await audit(operatorId, isHaver ? 'conta.compensar_haver' : 'fiado.baixa', 'receivable', r.id, `${isHaver ? 'Compensação com haver' : 'Baixa'} de ${formatBRL(input.amountCents)} (${m.name}) em "${r.description}". Saldo: ${formatBRL(balance)}`);
    return p;
  });
}

export async function cancelFiado(operatorId: string, receivableId: string, reason: string) {
  if (!reason.trim()) throw new BusinessError('Informe o motivo do cancelamento.');
  await db.transaction('rw', FIADO_TABLES(), async () => {
    const op = await db.operators.get(operatorId);
    if (op?.role !== 'admin') throw new BusinessError('Somente administradores podem cancelar um valor devido.');
    const r = await db.receivables.get(receivableId);
    if (!r || r.status !== 'aberto') throw new BusinessError('Esta conta não está em aberto.');
    const now = nowISO();
    // Lançamento de produto sem venda: devolve ao estoque o que saiu no lançamento.
    if (r.origin === 'lancamento' && r.stockMoved && r.item?.skuId) {
      await applyStock({ skuId: r.item.skuId, type: 'cancelamento', qty: r.item.qty, reason: `Cancelamento de lançamento em conta: ${reason}`, refType: 'fiado', refId: r.id, operatorId, at: now });
    }
    await db.receivables.update(r.id, { status: 'cancelado', balanceCents: 0, updatedAt: now });
    await db.receivableEvents.add({ id: uid(), receivableId: r.id, type: 'cancelamento', amountCents: r.balanceCents, paymentId: '', operatorId, notes: reason.trim(), at: now });
    await audit(operatorId, 'fiado.cancelar', 'receivable', r.id, `Valor devido cancelado (saldo ${formatBRL(r.balanceCents)}): ${reason}`);
  });
}
