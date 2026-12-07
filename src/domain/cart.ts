// Regras do carrinho e da liquidação (pagamentos divididos por valor, por pessoa e por itens).
import type { DraftItem, DraftPayment, PaymentShare, ShareAllocation } from './types';
import { roundCents, sum } from './money';

export interface CartLine {
  id: string;
  skuId: string;
  qty: number;
  unitPriceCents: number;
  discountCents: number;
  totalCents: number;
}

export function lineTotal(unitPriceCents: number, qty: number, discountCents: number): number {
  return Math.max(0, roundCents(unitPriceCents * qty) - discountCents);
}

export function buildLines(items: DraftItem[], priceOf: (skuId: string) => number): CartLine[] {
  return items.map((it) => {
    const unit = priceOf(it.skuId);
    return {
      id: it.id,
      skuId: it.skuId,
      qty: it.qty,
      unitPriceCents: unit,
      discountCents: it.discountCents,
      totalCents: lineTotal(unit, it.qty, it.discountCents),
    };
  });
}

export function cartTotals(lines: CartLine[]) {
  const subtotal = sum(lines.map((l) => roundCents(l.unitPriceCents * l.qty)));
  const discount = sum(lines.map((l) => Math.min(l.discountCents, roundCents(l.unitPriceCents * l.qty))));
  return { subtotalCents: subtotal, discountCents: discount, totalCents: subtotal - discount, itemsCount: sum(lines.map((l) => l.qty)) };
}

// ----- Alocação por itens -----

export interface ItemAllocationState {
  itemId: string;
  qty: number;
  allocatedQty: number;
  allocatedCents: number;
  remainingQty: number;
  remainingCents: number;
  status: 'pendente' | 'parcial' | 'pago';
}

export function allocationState(lines: CartLine[], shares: PaymentShare[]): ItemAllocationState[] {
  return lines.map((l) => {
    const allocs = shares.flatMap((s) => s.allocations.filter((a) => a.itemId === l.id));
    const aq = sum(allocs.map((a) => a.qty));
    const ac = sum(allocs.map((a) => a.amountCents));
    const rq = Math.max(0, +(l.qty - aq).toFixed(3));
    return {
      itemId: l.id,
      qty: l.qty,
      allocatedQty: aq,
      allocatedCents: ac,
      remainingQty: rq,
      remainingCents: Math.max(0, l.totalCents - ac),
      status: aq <= 0 ? 'pendente' : rq <= 0 ? 'pago' : 'parcial',
    };
  });
}

/** Valor de uma quantidade parcial de um item. A última fração leva o resto (sem perder centavos). */
export function amountForQty(line: CartLine, state: ItemAllocationState, qty: number): number {
  if (qty <= 0) return 0;
  if (qty >= state.remainingQty - 1e-9) return state.remainingCents;
  return roundCents((line.totalCents * qty) / line.qty);
}

export function buildAllocations(
  lines: CartLine[],
  shares: PaymentShare[],
  selection: Record<string, number>,
): { allocations: ShareAllocation[]; error: string | null } {
  const state = allocationState(lines, shares);
  const allocations: ShareAllocation[] = [];
  for (const [itemId, qty] of Object.entries(selection)) {
    if (!qty || qty <= 0) continue;
    const line = lines.find((l) => l.id === itemId);
    const st = state.find((s) => s.itemId === itemId);
    if (!line || !st) return { allocations: [], error: 'Item não encontrado no carrinho.' };
    if (qty > st.remainingQty + 1e-9) {
      return { allocations: [], error: 'Quantidade selecionada maior que a quantidade ainda pendente do item.' };
    }
    allocations.push({ itemId, qty, amountCents: amountForQty(line, st, qty) });
  }
  if (!allocations.length) return { allocations: [], error: 'Selecione ao menos um item.' };
  return { allocations, error: null };
}

/** Garante que nenhuma quantidade de item foi liquidada mais de uma vez. */
export function validateShares(lines: CartLine[], shares: PaymentShare[]): string | null {
  for (const st of allocationState(lines, shares)) {
    if (st.allocatedQty > st.qty + 1e-9) return 'Há item com quantidade atribuída a mais de um pagamento.';
  }
  return null;
}

// ----- Saldo da venda -----
export interface SettlementState {
  totalCents: number;
  paidCents: number;
  fiadoCents: number;
  remainingCents: number;
  changeCents: number;
  overpaidNonCash: boolean;
}

export function settlement(
  totalCents: number,
  payments: Pick<DraftPayment, 'amountCents' | 'tenderedCents'>[],
  fiadoCents: number,
): SettlementState {
  const paid = sum(payments.map((p) => p.amountCents));
  const change = sum(payments.map((p) => Math.max(0, (p.tenderedCents || 0) - p.amountCents)));
  const remaining = totalCents - paid - fiadoCents;
  return {
    totalCents,
    paidCents: paid,
    fiadoCents,
    remainingCents: remaining,
    changeCents: change,
    overpaidNonCash: remaining < 0,
  };
}

/** Quanto já foi pago para uma parcela (pessoa/itens). */
export function sharePaid(shareId: string, payments: DraftPayment[], fiado: { shareId: string; amountCents: number } | null): number {
  return sum(payments.filter((p) => p.shareId === shareId).map((p) => p.amountCents)) + (fiado && fiado.shareId === shareId ? fiado.amountCents : 0);
}
