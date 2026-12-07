// Abertura, movimentações e fechamento de caixa.
import { db, uid } from '../data/db';
import type { CashClosing, CashMovement, CashMovementKind, CashSession } from '../domain/types';
import { nowISO } from '../domain/dates';
import { summarizeCash } from '../domain/cash';
import { formatBRL } from '../domain/money';
import { audit, BusinessError, getSettings } from './core';

export async function currentSession(terminal?: string): Promise<CashSession | undefined> {
  const t = terminal ?? (await getSettings()).terminalName;
  return db.cashSessions.where('status').equals('aberto').filter((s) => s.terminal === t).first();
}

/** Troco deixado no último fechamento deste terminal (sugestão para a abertura). */
export async function suggestedOpening(terminal: string): Promise<{ cents: number; fromSessionId: string; closedAt: string }> {
  const closed = await db.cashSessions.where('terminal').equals(terminal).filter((s) => s.status === 'fechado' && !!s.closing).toArray();
  closed.sort((a, b) => (b.closing!.closedAt > a.closing!.closedAt ? 1 : -1));
  const last = closed[0];
  return { cents: last?.closing?.leaveCents ?? 0, fromSessionId: last?.id ?? '', closedAt: last?.closing?.closedAt ?? '' };
}

export async function openCash(operatorId: string, openingCents: number, reason: string) {
  if (!operatorId) throw new BusinessError('Selecione o operador antes de abrir o caixa.');
  if (openingCents < 0) throw new BusinessError('Valor de abertura inválido.');
  const settings = await getSettings();
  const terminal = settings.terminalName;
  const sug = await suggestedOpening(terminal);
  if (sug.fromSessionId && openingCents !== sug.cents && !reason.trim()) throw new BusinessError('O valor difere do troco deixado no último fechamento. Informe o motivo da alteração.');
  const session: CashSession = {
    id: uid(),
    terminal,
    operatorId,
    status: 'aberto',
    openedAt: nowISO(),
    openingSuggestedCents: sug.cents,
    openingCents,
    openingChangeReason: openingCents !== sug.cents ? reason.trim() : '',
    closing: null,
  };
  await db.transaction('rw', db.cashSessions, db.cashMovements, db.audit, async () => {
    const already = await db.cashSessions.where('status').equals('aberto').filter((s) => s.terminal === terminal).first();
    if (already) throw new BusinessError(`Já existe um caixa aberto no terminal ${terminal}.`);
    await db.cashSessions.add(session);
    await db.cashMovements.add({ id: uid(), sessionId: session.id, kind: 'abertura', methodKind: 'dinheiro', physicalCash: false, amountCents: 0, reason: `Abertura com ${formatBRL(openingCents)} (sugerido ${formatBRL(sug.cents)})`, refType: '', refId: '', operatorId, at: session.openedAt });
    await audit(operatorId, 'caixa.abrir', 'cashSession', session.id, `Caixa aberto com ${formatBRL(openingCents)}`, { sugerido: sug.cents, motivo: session.openingChangeReason });
  });
  return session;
}

const MANUAL_KINDS: CashMovementKind[] = ['reforco', 'sangria', 'saida', 'entrada'];
export const CASH_KIND_LABEL: Record<CashMovementKind, string> = {
  abertura: 'Abertura',
  venda: 'Venda',
  recebimento_fiado: 'Recebimento de conta',
  credito_cliente: 'Haver (crédito) de cliente',
  reforco: 'Reforço',
  sangria: 'Sangria',
  saida: 'Saída (despesa)',
  entrada: 'Entrada avulsa',
  estorno: 'Estorno/devolução',
};

export async function manualCashMovement(operatorId: string, kind: CashMovementKind, amountCents: number, reason: string) {
  if (!MANUAL_KINDS.includes(kind)) throw new BusinessError('Tipo de movimento inválido.');
  if (!(amountCents > 0)) throw new BusinessError('Informe um valor maior que zero.');
  if (!reason.trim()) throw new BusinessError('Informe o motivo.');
  await db.transaction('rw', db.cashSessions, db.cashMovements, db.audit, db.settings, async () => {
    const s = await currentSession();
    if (!s) throw new BusinessError('Abra o caixa antes de registrar movimentações.');
    const signed = kind === 'sangria' || kind === 'saida' ? -amountCents : amountCents;
    const mv: CashMovement = { id: uid(), sessionId: s.id, kind, methodKind: 'dinheiro', physicalCash: true, amountCents: signed, reason: reason.trim(), refType: 'manual', refId: '', operatorId, at: nowISO() };
    await db.cashMovements.add(mv);
    await audit(operatorId, 'caixa.' + kind, 'cashSession', s.id, `${CASH_KIND_LABEL[kind]}: ${formatBRL(amountCents)} – ${reason.trim()}`);
  });
}

export async function sessionSummary(sessionId: string) {
  const s = await db.cashSessions.get(sessionId);
  if (!s) throw new BusinessError('Sessão de caixa não encontrada.');
  const mvs = await db.cashMovements.where('sessionId').equals(sessionId).toArray();
  return { session: s, movements: mvs, summary: summarizeCash(s, mvs) };
}

export async function closeCash(
  operatorId: string,
  input: { denominations: Record<string, number>; countedCents: number; withdrawCents: number; leaveCents: number; notes: string },
) {
  if (input.withdrawCents < 0 || input.leaveCents < 0) throw new BusinessError('Valores de retirada/troco inválidos.');
  if (input.withdrawCents + input.leaveCents !== input.countedCents)
    throw new BusinessError('Retirada + troco para o próximo dia precisa ser igual ao dinheiro contado.');
  return db.transaction('rw', [db.cashSessions, db.cashMovements, db.audit, db.settings, db.drafts], async () => {
    const s = await currentSession();
    if (!s) throw new BusinessError('Não há caixa aberto.');
    const mvs = await db.cashMovements.where('sessionId').equals(s.id).toArray();
    const sum = summarizeCash(s, mvs);
    const diff = input.countedCents - sum.expectedCents;
    if (diff !== 0 && !input.notes.trim()) throw new BusinessError('Há diferença entre o esperado e o contado. Registre uma observação.');
    const closing: CashClosing = {
      countedCents: input.countedCents,
      denominations: input.denominations,
      expectedCents: sum.expectedCents,
      diffCents: diff,
      withdrawCents: input.withdrawCents,
      leaveCents: input.leaveCents,
      notes: input.notes.trim(),
      operatorId,
      closedAt: nowISO(),
      summary: { ...sum.byMethodKind, abertura: sum.openingCents, sangrias: sum.withdrawalsCents, reforcos: sum.reinforcementsCents, estornos: sum.refundsCashCents, saidas: sum.otherOutCents, entradas: sum.otherInCents, vendasDinheiro: sum.cashSalesCents, fiadoDinheiro: sum.fiadoCashCents },
    };
    await db.cashSessions.update(s.id, { status: 'fechado', closing });
    await audit(operatorId, 'caixa.fechar', 'cashSession', s.id, `Caixa fechado. Esperado ${formatBRL(sum.expectedCents)}, contado ${formatBRL(input.countedCents)}, diferença ${formatBRL(diff)}. Troco: ${formatBRL(input.leaveCents)}`, closing);
    return closing;
  });
}
