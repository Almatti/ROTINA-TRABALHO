// Taxas de maquininha / instituição de pagamento.
// Valor da taxa = valor bruto × percentual ; Líquido estimado = bruto − taxa.
// A taxa NÃO altera o total da venda nem o dinheiro físico do caixa.
import type { CardBrand, FeeSchedule, PaymentKind } from './types';

export const CARD_BRANDS: { id: CardBrand; label: string }[] = [
  { id: 'visa', label: 'Visa' },
  { id: 'mastercard', label: 'Mastercard' },
  { id: 'elo', label: 'Elo' },
  { id: 'hipercard', label: 'Hipercard' },
  { id: 'amex', label: 'Amex' },
  { id: 'outra', label: 'Outra bandeira' },
];
export const brandLabel = (b?: string) => CARD_BRANDS.find((x) => x.id === b)?.label ?? '';

/** A tabela tem taxa diferente para alguma bandeira? (então a bandeira precisa ser informada no cartão) */
export const hasBrandRates = (s: FeeSchedule | null | undefined) => !!s?.brandRates && Object.keys(s.brandRates).length > 0;
import { applyBp } from './money';

/** Tabela vigente para a data (maior validFrom <= data). */
export function scheduleFor(schedules: FeeSchedule[], acquirerId: string, dateISO: string): FeeSchedule | null {
  const day = dateISO.slice(0, 10);
  const list = schedules
    .filter((s) => s.acquirerId === acquirerId && s.validFrom <= day)
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : a.validFrom > b.validFrom ? -1 : b.createdAt.localeCompare(a.createdAt)));
  return list[0] ?? null;
}

export function feeBpFor(s: FeeSchedule | null, kind: PaymentKind, installments: number, brand?: CardBrand | ''): number {
  if (!s) return 0;
  // Bandeira com taxa própria substitui débito/crédito padrão.
  const r = brand ? s.brandRates?.[brand] : undefined;
  const debito = r ? r.debitoBp : s.debitoBp;
  const avista = r ? r.creditoAvistaBp : s.creditoAvistaBp;
  const parcelado = r ? r.creditoParceladoBp : s.creditoParceladoBp;
  switch (kind) {
    case 'pix':
      return s.pixBp;
    case 'debito':
      return debito;
    case 'credito':
      if (installments <= 1) return avista;
      return parcelado[String(installments)] ?? avista;
    case 'transferencia':
      return s.transferenciaBp;
    case 'outro':
      return s.outroBp;
    default:
      return 0;
  }
}

export function settlementDays(s: FeeSchedule | null, kind: PaymentKind): number | null {
  if (!s) return null;
  if (kind === 'pix') return s.pixDays;
  if (kind === 'debito') return s.debitoDays;
  if (kind === 'credito') return s.creditoDays;
  return null;
}

export interface FeeCalc {
  feeBp: number;
  feeCents: number;
  netCents: number;
  scheduleId: string;
  expectedSettlement: string;
}

export function calcFee(
  schedules: FeeSchedule[],
  acquirerId: string,
  kind: PaymentKind,
  installments: number,
  amountCents: number,
  dateISO: string,
  brand?: CardBrand | '',
): FeeCalc {
  if (!acquirerId || kind === 'dinheiro') {
    return { feeBp: 0, feeCents: 0, netCents: amountCents, scheduleId: '', expectedSettlement: '' };
  }
  const s = scheduleFor(schedules, acquirerId, dateISO);
  const bp = feeBpFor(s, kind, installments, brand);
  const fee = applyBp(amountCents, bp);
  const days = settlementDays(s, kind);
  let expected = '';
  if (days != null) {
    const d = new Date(dateISO);
    d.setDate(d.getDate() + days);
    expected = d.toISOString().slice(0, 10);
  }
  return { feeBp: bp, feeCents: fee, netCents: amountCents - fee, scheduleId: s?.id ?? '', expectedSettlement: expected };
}
