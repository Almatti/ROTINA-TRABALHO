// Regras do caixa físico.
// Dinheiro esperado = abertura + recebimentos em dinheiro (vendas, contas, haver antecipado) + reforços − sangrias
//                     − devoluções/estornos em espécie − outras saídas em espécie.
// Pix, cartões e transferências NÃO entram no dinheiro da gaveta.
import type { CashMovement, CashSession } from './types';

export interface CashSummary {
  openingCents: number;
  cashSalesCents: number;
  fiadoCashCents: number;
  creditCashCents: number; // haver pago antecipadamente em dinheiro
  reinforcementsCents: number;
  withdrawalsCents: number;
  refundsCashCents: number;
  otherOutCents: number;
  otherInCents: number;
  expectedCents: number;
  byMethodKind: Record<string, number>; // vendas + recebimentos por tipo (inclui não-físicos)
}

export function summarizeCash(session: Pick<CashSession, 'openingCents'>, movements: CashMovement[]): CashSummary {
  const s: CashSummary = {
    openingCents: session.openingCents,
    cashSalesCents: 0,
    fiadoCashCents: 0,
    creditCashCents: 0,
    reinforcementsCents: 0,
    withdrawalsCents: 0,
    refundsCashCents: 0,
    otherOutCents: 0,
    otherInCents: 0,
    expectedCents: 0,
    byMethodKind: {},
  };
  for (const m of movements) {
    if (m.kind === 'venda' || m.kind === 'recebimento_fiado' || m.kind === 'estorno' || m.kind === 'credito_cliente') {
      s.byMethodKind[m.methodKind] = (s.byMethodKind[m.methodKind] ?? 0) + m.amountCents;
    }
    if (!m.physicalCash) continue;
    switch (m.kind) {
      case 'venda':
        s.cashSalesCents += m.amountCents;
        break;
      case 'recebimento_fiado':
        s.fiadoCashCents += m.amountCents;
        break;
      case 'credito_cliente':
        s.creditCashCents += m.amountCents;
        break;
      case 'reforco':
        s.reinforcementsCents += m.amountCents;
        break;
      case 'sangria':
        s.withdrawalsCents += -m.amountCents;
        break;
      case 'estorno':
        s.refundsCashCents += -m.amountCents;
        break;
      case 'saida':
        s.otherOutCents += -m.amountCents;
        break;
      case 'entrada':
        s.otherInCents += m.amountCents;
        break;
      default:
        break;
    }
  }
  s.expectedCents =
    s.openingCents +
    s.cashSalesCents +
    s.fiadoCashCents +
    s.creditCashCents +
    s.reinforcementsCents +
    s.otherInCents -
    s.withdrawalsCents -
    s.refundsCashCents -
    s.otherOutCents;
  return s;
}

/** Cédulas e moedas brasileiras em centavos. */
export const DENOMINATIONS = [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 25, 10, 5];

export function countDenominations(d: Record<string, number>): number {
  return Object.entries(d).reduce((acc, [v, q]) => acc + Number(v) * (Number(q) || 0), 0);
}
