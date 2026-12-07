// Regras do carrinho e da liquidação (pagamentos divididos por valor, por pessoa e por itens).
import type { DraftItem, DraftPayment, ItemKind, PaymentShare, ShareAllocation } from './types';
import { distribute, roundCents, sum } from './money';
import type { PromoMatch } from './promo';

export interface CartLine {
  id: string;
  kind: ItemKind;
  skuId: string;
  qty: number;
  /** Preço de tabela (ou valor avulso informado). */
  originalUnitCents: number;
  /** Preço praticado: tabela, promoção ou alteração autorizada. */
  unitPriceCents: number;
  promoId: string;
  promoName: string;
  promoDiscountCents: number; // (tabela − promo) × qtd
  overridden: boolean;
  itemDiscountCents: number; // desconto manual do item
  saleDiscountShareCents: number; // rateio do desconto no total
  discountCents: number; // item + rateio
  totalCents: number;
}

export interface LineContext {
  skuPrice: (skuId: string) => number;
  promoFor?: (skuId: string, priceCents: number) => PromoMatch | null;
  saleDiscountCents?: number;
  /** Permite desconto manual (item ou total) sobre item em promoção. */
  allowPromoStacking?: boolean;
}

export function lineTotal(unitPriceCents: number, qty: number, discountCents: number): number {
  return Math.max(0, roundCents(unitPriceCents * qty) - discountCents);
}

/**
 * Resolve preço e descontos de cada linha.
 * Ordem: preço de tabela → promoção vigente (ou alteração autorizada, que substitui a promoção)
 * → desconto manual do item → rateio do desconto no total da venda.
 * Sem acúmulo (padrão): item em promoção não recebe desconto manual nem rateio do desconto total.
 */
export function buildLines(items: DraftItem[], ctxOrPrice: LineContext | ((skuId: string) => number)): CartLine[] {
  const ctx: LineContext = typeof ctxOrPrice === 'function' ? { skuPrice: ctxOrPrice } : ctxOrPrice;
  const pre = items.map((it) => {
    const kind: ItemKind = it.kind ?? 'sku';
    const original = kind === 'avulso' ? it.avulsoPriceCents ?? 0 : ctx.skuPrice(it.skuId);
    let unit = original;
    let promo: PromoMatch | null = null;
    const overridden = !!it.priceOverride;
    if (it.priceOverride) unit = it.priceOverride.newCents;
    else if (kind === 'sku' && ctx.promoFor) {
      promo = ctx.promoFor(it.skuId, original);
      if (promo) unit = promo.unitPriceCents;
    }
    const gross = roundCents(unit * it.qty);
    const stackBlocked = !!promo && !ctx.allowPromoStacking;
    const itemDiscount = stackBlocked ? 0 : Math.min(Math.max(0, it.discountCents), gross);
    return { it, kind, original, unit, promo, overridden, gross, itemDiscount, eligible: !stackBlocked };
  });
  const eligibleNet = pre.map((p) => (p.eligible ? p.gross - p.itemDiscount : 0));
  const saleDisc = Math.min(Math.max(0, ctx.saleDiscountCents ?? 0), sum(eligibleNet));
  const shares = distribute(saleDisc, eligibleNet);
  return pre.map((p, i) => {
    const discount = p.itemDiscount + shares[i];
    return {
      id: p.it.id,
      kind: p.kind,
      skuId: p.it.skuId,
      qty: p.it.qty,
      originalUnitCents: p.original,
      unitPriceCents: p.unit,
      promoId: p.promo?.promoId ?? '',
      promoName: p.promo?.promoName ?? '',
      promoDiscountCents: p.promo ? Math.max(0, roundCents(p.original * p.it.qty) - p.gross) : 0,
      overridden: p.overridden,
      itemDiscountCents: p.itemDiscount,
      saleDiscountShareCents: shares[i],
      discountCents: discount,
      totalCents: Math.max(0, p.gross - discount),
    };
  });
}

export function cartTotals(lines: CartLine[]) {
  const subtotal = sum(lines.map((l) => roundCents(l.unitPriceCents * l.qty)));
  const discount = sum(lines.map((l) => l.discountCents));
  return {
    originalCents: sum(lines.map((l) => roundCents(l.originalUnitCents * l.qty))),
    promoDiscountCents: sum(lines.map((l) => l.promoDiscountCents)),
    subtotalCents: subtotal,
    itemDiscountCents: sum(lines.map((l) => l.itemDiscountCents)),
    saleDiscountCents: sum(lines.map((l) => l.saleDiscountShareCents)),
    discountCents: discount,
    totalCents: subtotal - discount,
    itemsCount: sum(lines.map((l) => l.qty)),
  };
}

/** Base sobre a qual o desconto no total pode incidir (sem itens em promoção, se não houver acúmulo). */
export function saleDiscountBase(lines: CartLine[], allowPromoStacking: boolean): number {
  return sum(lines.filter((l) => !l.promoId || allowPromoStacking).map((l) => roundCents(l.unitPriceCents * l.qty) - l.itemDiscountCents));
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
  priorPaidCents = 0,
): SettlementState {
  const paid = sum(payments.map((p) => p.amountCents)) + priorPaidCents;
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
