// Precificação: margem x markup.
// Margem (%)  = (preço - custo) / preço × 100
// Markup (%)  = (preço - custo) / custo × 100
// Preço p/ margem alvo = custo / (1 - margem alvo)
// Os valores são ESTIMATIVAS baseadas apenas no custo cadastrado; não consideram impostos,
// taxas de cartão, perdas, frete ou despesas fixas.

export interface PricingResult {
  profitCents: number;
  marginBp: number | null; // null quando preço = 0
  markupBp: number | null; // null quando custo = 0
  priceForMinCents: number | null;
  priceForTargetCents: number | null;
  belowMin: boolean;
}

export function marginBp(costCents: number, priceCents: number): number | null {
  if (priceCents <= 0) return null;
  return Math.round(((priceCents - costCents) / priceCents) * 10000);
}

export function markupBp(costCents: number, priceCents: number): number | null {
  if (costCents <= 0) return null;
  return Math.round(((priceCents - costCents) / costCents) * 10000);
}

/** Preço necessário para atingir a margem alvo, arredondado PARA CIMA ao centavo. */
export function priceForMargin(costCents: number, targetBp: number): number | null {
  if (targetBp >= 10000 || costCents < 0) return null;
  const p = costCents / (1 - targetBp / 10000);
  return Math.ceil(p - 1e-9);
}

export function pricing(costCents: number, priceCents: number, minBp: number, targetBp: number): PricingResult {
  const m = marginBp(costCents, priceCents);
  return {
    profitCents: priceCents - costCents,
    marginBp: m,
    markupBp: markupBp(costCents, priceCents),
    priceForMinCents: priceForMargin(costCents, minBp),
    priceForTargetCents: priceForMargin(costCents, targetBp),
    belowMin: costCents > 0 && (m === null || m < minBp),
  };
}
