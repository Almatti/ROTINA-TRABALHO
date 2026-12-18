import { describe, expect, it } from 'vitest';
import { calcFee, hasBrandRates } from './fees';
import type { FeeSchedule } from './types';

const base: FeeSchedule = {
  id: 's', acquirerId: 'm', validFrom: '2026-01-01', pixBp: 0, debitoBp: 240, creditoAvistaBp: 400,
  creditoParceladoBp: { '2': 500, '3': 600 }, transferenciaBp: 0, outroBp: 0, pixDays: 0, debitoDays: 1, creditoDays: 30,
  createdAt: '2026-01-01T00:00:00Z', createdBy: '',
  brandRates: { elo: { debitoBp: 299, creditoAvistaBp: 499, creditoParceladoBp: { '2': 650 } } },
};

describe('taxa por bandeira', () => {
  it('Visa/Master usam a padrão; Elo usa a própria', () => {
    const at = '2026-12-17T15:00:00Z';
    expect(calcFee([base], 'm', 'debito', 1, 2875, at, 'visa').netCents).toBe(2806); // 2,40%
    const elo = calcFee([base], 'm', 'debito', 1, 2875, at, 'elo');
    expect(elo.feeBp).toBe(299);
    expect(elo.netCents).toBe(2789); // R$ 28,75 − 2,99% = R$ 27,89
    expect(calcFee([base], 'm', 'credito', 2, 10000, at, 'elo').feeCents).toBe(650);
    expect(calcFee([base], 'm', 'credito', 3, 10000, at, 'elo').feeCents).toBe(499); // sem 3x próprio → à vista da bandeira
    expect(calcFee([base], 'm', 'credito', 2, 10000, at).feeCents).toBe(500); // sem bandeira → padrão
    expect(calcFee([base], 'm', 'pix', 1, 10000, at, 'elo').feeCents).toBe(0);
    expect(hasBrandRates(base)).toBe(true);
  });
});
