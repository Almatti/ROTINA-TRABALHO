// Utilitários monetários. Todo cálculo é feito em centavos inteiros.

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const num2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numQty = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });

export const formatBRL = (cents: number): string => brl.format((cents || 0) / 100);
export const formatNumber2 = (cents: number): string => num2.format((cents || 0) / 100);
export const formatQty = (q: number): string => numQty.format(q || 0);

/** Converte texto digitado ("12,50", "1.234,5", "R$ 3") em centavos. Retorna null se inválido. */
export function parseBRL(input: string): number | null {
  if (input == null) return null;
  let s = String(input).trim().replace(/R\$\s?/i, '').replace(/\s/g, '');
  if (s === '') return null;
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d{0,})?$/.test(s)) return null;
  const [int, frac = ''] = s.split('.');
  const cents = Number(int) * 100 + Number((frac + '00').slice(0, 2)) + (Number(frac[2] ?? '0') >= 5 ? 1 : 0);
  if (!Number.isFinite(cents)) return null;
  return neg ? -cents : cents;
}

/** Arredondamento "meio para cima" de valores (em centavos) vindos de multiplicações. */
export const roundCents = (v: number): number => Math.sign(v) * Math.round(Math.abs(v) + 1e-9);

/** Aplica percentual em pontos-base: amount × bp / 10000, arredondado ao centavo. */
export const applyBp = (amountCents: number, bp: number): number => roundCents((amountCents * bp) / 10000);

export const bpToPercent = (bp: number): number => bp / 100;
export const percentToBp = (p: number): number => Math.round(p * 100);

export function formatBp(bp: number): string {
  return `${(bp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
}

/** Converte "2,99" ou "2.99" (percentual) em pontos-base. */
export function parsePercentToBp(input: string): number | null {
  const s = String(input ?? '').trim().replace('%', '').replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

/** Distribui um total proporcionalmente aos pesos sem perder centavos (método do maior resto). */
export function distribute(totalCents: number, weights: number[]): number[] {
  const totalW = sum(weights);
  if (totalW <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (totalCents * w) / totalW);
  const base = raw.map((r) => Math.floor(r));
  let rest = totalCents - sum(base);
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f);
  for (let k = 0; rest > 0 && k < order.length; k++, rest--) base[order[k].i] += 1;
  return base;
}
