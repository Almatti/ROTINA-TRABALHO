// Campanhas promocionais: cálculo do preço promocional e escolha da promoção vigente.
// Regras:
//  - Vale somente com status 'ativa' e dentro do período [início, fim).
//  - Se mais de uma campanha vigente cobre o mesmo SKU, aplica-se UMA só: a de menor preço final
//    (promoções nunca se somam entre si).
//  - O preço promocional nunca fica acima do preço de tabela nem abaixo de zero.
import type { Promotion } from './types';
import { applyBp } from './money';
import { marginBp } from './pricing';

export function promoUnitPrice(p: Pick<Promotion, 'type' | 'value'>, priceCents: number): number {
  let v = priceCents;
  if (p.type === 'percentual') v = priceCents - applyBp(priceCents, p.value);
  else if (p.type === 'valor_off') v = priceCents - p.value;
  else v = p.value;
  return Math.max(0, Math.min(priceCents, v));
}

export function isPromoActive(p: Pick<Promotion, 'status' | 'startsAt' | 'endsAt'>, atISO: string): boolean {
  return p.status === 'ativa' && p.startsAt <= atISO && atISO < p.endsAt;
}

export interface PromoMatch {
  promoId: string;
  promoName: string;
  unitPriceCents: number;
}

export function bestPromoFor(promos: Promotion[], skuId: string, priceCents: number, atISO: string): PromoMatch | null {
  let best: PromoMatch | null = null;
  for (const p of promos) {
    if (!p.skuIds.includes(skuId) || !isPromoActive(p, atISO)) continue;
    const u = promoUnitPrice(p, priceCents);
    if (u >= priceCents) continue;
    if (!best || u < best.unitPriceCents) best = { promoId: p.id, promoName: p.name, unitPriceCents: u };
  }
  return best;
}

export interface PromoMarginRow {
  skuId: string;
  priceCents: number;
  promoCents: number;
  costCents: number;
  marginBp: number | null;
  belowMin: boolean;
}

/** Margem de cada SKU com o preço promocional, para o alerta de margem mínima. */
export function promoMargins(p: Pick<Promotion, 'type' | 'value' | 'skuIds'>, skus: { id: string; priceCents: number; costCents: number }[], minBp: number): PromoMarginRow[] {
  return skus
    .filter((s) => p.skuIds.includes(s.id))
    .map((s) => {
      const promoCents = promoUnitPrice(p, s.priceCents);
      const m = marginBp(s.costCents, promoCents);
      return { skuId: s.id, priceCents: s.priceCents, promoCents, costCents: s.costCents, marginBp: m, belowMin: m === null || m < minBp };
    });
}
