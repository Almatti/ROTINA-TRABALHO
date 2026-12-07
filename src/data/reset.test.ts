import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from './db';
import { initialize } from './seed';
import { startFresh } from './reset';
import { newProduct, newSku, saveProduct } from '../services/products';
import { saveCustomer } from '../services/fiado';

let adminId = '';
let n = 0;

beforeEach(async () => {
  useTestDb('pdv-reset-' + n++);
  adminId = await initialize({ storeName: 'Loja Real', adminName: 'Dona', pin: '', demo: true, demoHistory: true });
});

async function realProduct() {
  const p = { ...newProduct(), name: 'Produto real' };
  const s = { ...newSku(p.id), priceCents: 1000, costCents: 500, internalCode: 'R1' };
  await saveProduct(adminId, { product: p, skus: [s] });
  await db.skus.update(s.id, { stockQty: 7 });
  return { p, s };
}

describe('começar a usar (apagar dados de teste)', () => {
  it('remove demonstração e movimentos, mantém loja, operadores, formas de pagamento e produtos reais (estoque zerado)', async () => {
    const { p, s } = await realProduct();
    const methodsBefore = await db.paymentMethods.count();
    const ownerBefore = await db.meta.get('auth.owner');
    expect(await db.sales.count()).toBeGreaterThan(0);

    const r = await startFresh(adminId, { removeAllCatalog: false });

    expect(r.keptProducts).toBe(1);
    expect(await db.products.toArray()).toEqual([expect.objectContaining({ id: p.id })]);
    expect((await db.skus.get(s.id))!.stockQty).toBe(0);
    for (const t of ['sales', 'payments', 'cashSessions', 'cashMovements', 'stockMovements', 'receivables', 'credits'] as const) expect(await db[t].count()).toBe(0);
    expect(await db.suppliers.count()).toBe(0);
    expect(await db.acquirers.count()).toBe(0);
    expect(await db.feeSchedules.count()).toBe(0);
    expect(await db.customers.count()).toBe(0);
    expect(await db.categories.count()).toBe(0);
    expect(await db.meta.get('counter.sale')).toBeUndefined();
    expect((await db.settings.toArray())[0].storeName).toBe('Loja Real');
    expect(await db.operators.count()).toBe(1);
    expect(await db.paymentMethods.count()).toBe(methodsBefore);
    expect(await db.meta.get('auth.owner')).toEqual(ownerBefore);
    expect((await db.audit.toArray()).map((a) => a.action)).toEqual(['sistema.comecar']);
  });

  it('com a opção de apagar tudo, remove também produtos e clientes cadastrados à mão', async () => {
    await realProduct();
    await saveCustomer(adminId, { name: 'Cliente teste' });
    await startFresh(adminId, { removeAllCatalog: true });
    expect(await db.products.count()).toBe(0);
    expect(await db.skus.count()).toBe(0);
    expect(await db.customers.count()).toBe(0);
    expect(await db.operators.count()).toBe(1);
  });
});

describe('excluir todos os produtos', () => {
  it('recusa com vendas registradas e exclui depois da limpeza, mantendo clientes e configurações', async () => {
    const { deleteAllProducts } = await import('./reset');
    await realProduct();
    await expect(deleteAllProducts(adminId)).rejects.toThrow(/vendas registradas/);
    await startFresh(adminId, { removeAllCatalog: false });
    await saveCustomer(adminId, { name: 'Cliente real' });
    expect(await deleteAllProducts(adminId)).toBe(1);
    expect(await db.products.count()).toBe(0);
    expect(await db.skus.count()).toBe(0);
    expect(await db.customers.count()).toBe(1);
    expect(await db.operators.count()).toBe(1);
  });
});
