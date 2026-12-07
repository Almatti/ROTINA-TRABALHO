import { describe, expect, it } from 'vitest';
import { applyBp, distribute, parseBRL } from './money';
import { marginBp, markupBp, priceForMargin, pricing } from './pricing';
import { calcFee, scheduleFor } from './fees';
import { summarizeCash, countDenominations } from './cash';
import { allocationState, buildAllocations, buildLines, cartTotals, settlement } from './cart';
import { validGtin } from './importers';
import type { CashMovement, FeeSchedule } from './types';

describe('dinheiro', () => {
  it('converte texto brasileiro em centavos', () => {
    expect(parseBRL('12,50')).toBe(1250);
    expect(parseBRL('1.234,56')).toBe(123456);
    expect(parseBRL('R$ 3')).toBe(300);
    expect(parseBRL('0,1')).toBe(10);
    expect(parseBRL('abc')).toBeNull();
  });
  it('aplica percentual em pontos-base', () => {
    expect(applyBp(10000, 199)).toBe(199);
    expect(applyBp(1999, 349)).toBe(70);
  });
  it('distribui sem perder centavos', () => {
    const d = distribute(1000, [1, 1, 1]);
    expect(d.reduce((a, b) => a + b, 0)).toBe(1000);
  });
});

describe('precificação', () => {
  it('margem e markup corretos', () => {
    expect(marginBp(1000, 1500)).toBe(3333);
    expect(markupBp(1000, 1500)).toBe(5000);
  });
  it('preço para margem alvo (exemplo do enunciado)', () => {
    expect(priceForMargin(1000, 3000)).toBe(1429);
    expect(priceForMargin(1000, 4000)).toBe(1667);
  });
  it('alerta abaixo da margem mínima', () => {
    expect(pricing(1000, 1300, 3000, 4000).belowMin).toBe(true);
    expect(pricing(1000, 1500, 3000, 4000).belowMin).toBe(false);
  });
});

describe('taxas', () => {
  const base: FeeSchedule = { id: 'a', acquirerId: 'm', validFrom: '2026-01-01', pixBp: 0, debitoBp: 100, creditoAvistaBp: 300, creditoParceladoBp: { '3': 500 }, transferenciaBp: 0, outroBp: 0, pixDays: 0, debitoDays: 1, creditoDays: 30, createdAt: '2026-01-01T00:00:00Z', createdBy: '' };
  const novo: FeeSchedule = { ...base, id: 'b', validFrom: '2026-06-01', creditoAvistaBp: 400 };
  it('usa a tabela vigente na data do pagamento (sem retroagir)', () => {
    expect(scheduleFor([base, novo], 'm', '2026-05-31T10:00:00Z')?.id).toBe('a');
    expect(scheduleFor([base, novo], 'm', '2026-06-02T10:00:00Z')?.id).toBe('b');
  });
  it('calcula taxa e líquido, inclusive parcelado', () => {
    const f = calcFee([base], 'm', 'credito', 3, 10000, '2026-03-01T10:00:00Z');
    expect(f.feeCents).toBe(500);
    expect(f.netCents).toBe(9500);
    expect(calcFee([base], 'm', 'dinheiro', 1, 10000, '2026-03-01T10:00:00Z').feeCents).toBe(0);
  });
});

describe('caixa', () => {
  const mv = (kind: CashMovement['kind'], amount: number, physical = true, methodKind: CashMovement['methodKind'] = 'dinheiro'): CashMovement => ({ id: Math.random().toString(), sessionId: 's', kind, methodKind, physicalCash: physical, amountCents: amount, reason: '', refType: '', refId: '', operatorId: '', at: '' });
  it('dinheiro esperado ignora Pix/cartão e desconta sangria', () => {
    const s = summarizeCash({ openingCents: 10000 }, [mv('venda', 5000), mv('venda', 7000, false, 'pix'), mv('sangria', -3000), mv('reforco', 2000), mv('estorno', -500), mv('saida', -1000)]);
    expect(s.expectedCents).toBe(10000 + 5000 + 2000 - 3000 - 500 - 1000);
    expect(s.byMethodKind.pix).toBe(7000);
  });
  it('conta cédulas e moedas', () => {
    expect(countDenominations({ '10000': 2, '50': 3 })).toBe(20150);
  });
});

describe('divisão por itens', () => {
  const lines = buildLines(
    [
      { id: 'i1', skuId: 'a', qty: 3, discountCents: 0 },
      { id: 'i2', skuId: 'b', qty: 1, discountCents: 100 },
    ],
    (id) => (id === 'a' ? 1000 : 2000),
  );
  it('totais', () => {
    expect(cartTotals(lines).totalCents).toBe(4900);
  });
  it('quantidade parcial e impede liquidar duas vezes', () => {
    const r1 = buildAllocations(lines, [], { i1: 1 });
    expect(r1.error).toBeNull();
    expect(r1.allocations[0].amountCents).toBe(1000);
    const shares = [{ id: 's1', payerLabel: 'Pessoa 1', allocations: r1.allocations, amountCents: 1000 }];
    const st = allocationState(lines, shares);
    expect(st[0].status).toBe('parcial');
    expect(buildAllocations(lines, shares, { i1: 3 }).error).not.toBeNull();
    const r2 = buildAllocations(lines, shares, { i1: 2, i2: 1 });
    expect(r2.allocations.reduce((a, x) => a + x.amountCents, 0)).toBe(3900);
  });
  it('saldo restante e troco', () => {
    const s = settlement(4900, [{ amountCents: 3000, tenderedCents: 5000 }], 1900);
    expect(s.remainingCents).toBe(0);
    expect(s.changeCents).toBe(2000);
  });
});

describe('GTIN', () => {
  it('valida dígito verificador', () => {
    expect(validGtin('7891000315507')).toBe(true);
    expect(validGtin('7891000315508')).toBe(false);
  });
});
