import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { initialize } from '../data/seed';
import { openCash } from './cash';
import { cancelSale, completeSale } from './sales';
import { emptyDraft } from './drafts';
import { newProduct, newSku, saveProduct, updatePrice } from './products';
import { manualStockMovement } from './stock';
import type { SaleDraft } from '../domain/types';

let adminId = '';
let n = 0;

beforeEach(async () => {
  useTestDb('pdv-pack-' + n++);
  adminId = await initialize({ storeName: 'Teste', adminName: 'Admin', pin: '', demo: false, demoHistory: false });
});

async function setup() {
  const p = { ...newProduct(), name: 'Palheiro Exemplo', hasVariants: true };
  const pack = { ...newSku(p.id), variantName: 'Tradicional', priceCents: 1000, costCents: 600, internalCode: 'PX1' };
  const unit = { ...newSku(p.id), variantName: 'Tradicional – unidade', priceCents: 100, costCents: 0, internalCode: 'PX1-UN', stockLink: { skuId: pack.id, perPack: 20 } };
  await saveProduct(adminId, { product: p, skus: [pack, unit] });
  await manualStockMovement(adminId, pack.id, 'entrada', 2, 'Compra');
  return { pack: pack.id, unit: unit.id };
}

async function sell(items: { skuId: string; qty: number }[], totalCents: number) {
  const cash = (await db.paymentMethods.toArray()).find((m) => m.kind === 'dinheiro')!;
  const draft: SaleDraft = {
    ...emptyDraft(adminId),
    items: items.map((i, k) => ({ id: 'i' + k, skuId: i.skuId, qty: i.qty, discountCents: 0 })),
    payments: [{ id: 'p', shareId: '', payerLabel: '', methodId: cash.id, amountCents: totalCents, tenderedCents: totalCents, acquirerId: '', installments: 1 }],
  };
  return completeSale(adminId, draft);
}

describe('venda de maço ou unidade', () => {
  it('unidade baixa 1/N do maço, custo derivado, e cancelamento devolve', async () => {
    const { pack, unit } = await setup();
    expect((await db.skus.get(unit))!.costCents).toBe(30); // 600 / 20
    await openCash(adminId, 0, '');
    const sale = await sell([{ skuId: pack, qty: 1 }, { skuId: unit, qty: 3 }], 1300);
    expect((await db.skus.get(pack))!.stockQty).toBeCloseTo(0.85, 6); // 2 − 1 − 3/20
    expect((await db.skus.get(unit))!.stockQty).toBe(0);
    const it = sale.items.find((i) => i.skuId === unit)!;
    expect(it.unitCostCents).toBe(30);
    expect(it.stockBefore).toBe(20); // 1 maço restante = 20 un.
    expect(it.stockAfter).toBe(17);
    const mvs = await db.stockMovements.where('skuId').equals(pack).toArray();
    expect(mvs.reduce((a, m) => a + m.qty, 0)).toBeCloseTo(0.85, 6);
    expect(await db.stockMovements.where('skuId').equals(unit).count()).toBe(0);

    await cancelSale(adminId, sale.id, 'Teste');
    expect((await db.skus.get(pack))!.stockQty).toBe(2);
  });

  it('20 unidades somam exatamente 1 maço e o custo acompanha o maço', async () => {
    const { pack, unit } = await setup();
    await openCash(adminId, 0, '');
    for (let k = 0; k < 20; k++) await sell([{ skuId: unit, qty: 1 }], 100);
    expect((await db.skus.get(pack))!.stockQty).toBe(1);
    await updatePrice(adminId, pack, 800, 1200, 'Reajuste');
    expect((await db.skus.get(unit))!.costCents).toBe(40);
  });

  it('recusa configuração inválida', async () => {
    const p = { ...newProduct(), name: 'Cigarro Exemplo', hasVariants: true };
    const pack = { ...newSku(p.id), variantName: 'Maço', priceCents: 1000 };
    const unit = { ...newSku(p.id), variantName: 'Unidade', priceCents: 100, stockLink: { skuId: pack.id, perPack: 1 } };
    await expect(saveProduct(adminId, { product: p, skus: [pack, unit] })).rejects.toThrow(/unidades/);
  });
});
