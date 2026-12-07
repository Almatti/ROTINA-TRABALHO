import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb, TABLE_NAMES } from './db';
import { initialize } from './seed';
import { KEPT_TABLES, startFresh } from './reset';
import { newProduct, newSku, saveProduct } from '../services/products';
import { saveCustomer } from '../services/fiado';

let adminId = '';
let n = 0;

beforeEach(async () => {
  useTestDb('pdv-reset-' + n++);
  adminId = await initialize({ storeName: 'Loja Real', adminName: 'Dona', pin: '', demo: true, demoHistory: true });
});

describe('começar a usar (apagar todos os dados de teste)', () => {
  it('apaga tudo e mantém só empresa, maquininhas/taxas, operadores, formas de pagamento e senha', async () => {
    const p = { ...newProduct(), name: 'Produto teste' };
    await saveProduct(adminId, { product: p, skus: [{ ...newSku(p.id), priceCents: 1000, costCents: 500, internalCode: 'R1' }] });
    await saveCustomer(adminId, { name: 'Cliente teste' });
    const acq = await db.acquirers.toArray();
    const fees = await db.feeSchedules.toArray();
    const methods = await db.paymentMethods.count();
    const owner = await db.meta.get('auth.owner');
    expect(await db.sales.count()).toBeGreaterThan(0);

    const r = await startFresh(adminId);

    expect(r.removedProducts).toBe(9);
    for (const t of TABLE_NAMES) {
      if (KEPT_TABLES.includes(t)) continue;
      if (t === 'audit') expect((await db.audit.toArray()).map((a) => a.action)).toEqual(['sistema.comecar']);
      else expect(await db[t].count(), t).toBe(0);
    }
    expect((await db.settings.toArray())[0].storeName).toBe('Loja Real');
    expect(await db.acquirers.toArray()).toEqual(acq);
    expect(await db.feeSchedules.toArray()).toEqual(fees);
    expect(await db.paymentMethods.count()).toBe(methods);
    expect(await db.operators.count()).toBe(1);
    expect(await db.meta.get('auth.owner')).toEqual(owner);
    expect(await db.meta.get('counter.sale')).toBeUndefined();
  });
});
