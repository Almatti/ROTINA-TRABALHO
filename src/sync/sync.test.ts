import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb, type PdvDB } from '../data/db';
import { initialize } from '../data/seed';
import { connectAsNewStore, joinStore, syncNow, type PushRow, type Remote, type RemoteRow } from './engine';
import { setTracking, syncDbFor } from './tracking';
import { newProduct, newSku, saveProduct } from '../services/products';
import { applyStock } from '../services/stock';
import { startFresh } from '../data/reset';

/** Nuvem falsa com as mesmas regras do Supabase (pdv.push / pdv.clear_tables). */
class FakeCloud implements Remote {
  rows = new Map<string, RemoteRow>();
  clock = 0;
  private now() {
    return new Date(Date.UTC(2026, 0, 1) + ++this.clock * 1000).toISOString();
  }
  async push(_s: string, _d: string, rows: PushRow[]) {
    for (const r of rows) {
      const k = r.tbl + '/' + r.id;
      const cur = this.rows.get(k);
      if (cur && cur.client_ts > r.ts) continue;
      this.rows.set(k, { tbl: r.tbl, id: r.id, data: r.deleted ? null : JSON.parse(JSON.stringify(r.data)), deleted: r.deleted, client_ts: r.ts, updated_at: this.now() });
    }
  }
  async clear(_s: string, tables: string[], ts: number) {
    for (const r of this.rows.values()) if (tables.includes(r.tbl) && !r.deleted && r.client_ts <= ts) Object.assign(r, { deleted: true, data: null, client_ts: ts, updated_at: this.now() });
  }
  async pull(_s: string, since: string | null, offset: number, limit: number) {
    return [...this.rows.values()].filter((r) => !since || r.updated_at >= since).sort((a, b) => a.updated_at.localeCompare(b.updated_at) || (a.tbl + a.id).localeCompare(b.tbl + b.id)).slice(offset, offset + limit);
  }
  live(tbl: string) {
    return [...this.rows.values()].filter((r) => r.tbl === tbl && !r.deleted);
  }
}

let n = 0;
let cloud: FakeCloud;
const tick = () => new Promise((r) => setTimeout(r, 5));

async function device(name: string) {
  const d = useTestDb(`sync-${n}-${name}`);
  return d;
}

beforeEach(() => {
  n++;
  cloud = new FakeCloud();
});

async function mkProduct(adminId: string, name: string) {
  const p = { ...newProduct(), name };
  const s = { ...newSku(p.id), priceCents: 1000, costCents: 500, internalCode: name };
  await saveProduct(adminId, { product: p, skus: [s] });
  return s.id;
}

describe('sincronização com a nuvem', () => {
  it('cria a loja na nuvem, liga um segundo aparelho e troca alterações nos dois sentidos', async () => {
    // Aparelho A: configura e cria a loja na nuvem.
    await device('A');
    const adminId = await initialize({ storeName: 'Loja', adminName: 'Dona', pin: '1234', demo: false, demoHistory: false });
    const skuA = await mkProduct(adminId, 'Café');
    await connectAsNewStore(cloud, 'store-1', 'Loja');
    expect(cloud.live('products')).toHaveLength(1);
    expect(cloud.live('operators')).toHaveLength(1);
    expect(cloud.live('drafts')).toHaveLength(0);
    expect(cloud.rows.has('meta/session.operatorId')).toBe(false);

    // Aparelho B: entra na mesma loja e recebe tudo.
    const dbB = await device('B');
    await joinStore(cloud, 'store-1', 'Loja');
    expect(await dbB.products.count()).toBe(1);
    expect((await dbB.settings.toArray())[0].storeName).toBe('Loja');
    expect(await dbB.operators.count()).toBe(1);

    // B cadastra outro produto e vende do Café (movimentação de estoque).
    await mkProduct(adminId, 'Pão');
    await db.transaction('rw', db.skus, db.stockMovements, () => applyStock({ skuId: skuA, type: 'entrada', qty: 10, reason: 'Entrada', operatorId: adminId }));
    await tick();
    await syncNow(cloud);
    expect(cloud.live('products')).toHaveLength(2);
    expect(await syncDbFor(dbB.name).outbox.count()).toBe(0);
  });

  it('não reenvia o que veio da nuvem e recalcula o estoque com vendas de dois aparelhos', async () => {
    const dbA = await device('A');
    const adminId = await initialize({ storeName: 'Loja', adminName: 'Dona', pin: '', demo: false, demoHistory: false });
    const sku = await mkProduct(adminId, 'Café');
    await connectAsNewStore(cloud, 's', 'Loja');
    expect(await syncDbFor(dbA.name).outbox.count()).toBe(0);

    const dbB = await device('B');
    await joinStore(cloud, 's', 'Loja');
    expect(await syncDbFor(dbB.name).outbox.count()).toBe(0); // o que baixou não volta para a fila

    // B: entrada de 10 e venda de 2 → saldo 8
    await db.transaction('rw', db.skus, db.stockMovements, async () => {
      await applyStock({ skuId: sku, type: 'entrada', qty: 10, reason: 'Entrada', operatorId: adminId });
      await applyStock({ skuId: sku, type: 'venda', qty: -2, reason: 'Venda', operatorId: adminId });
    });
    await tick();
    await syncNow(cloud);

    // A (sem saber de B) vende 1 → localmente -1; depois sincroniza
    useTestDb(dbA.name);
    setTracking(dbA.name, true);
    await db.transaction('rw', db.skus, db.stockMovements, () => applyStock({ skuId: sku, type: 'venda', qty: -1, reason: 'Venda', operatorId: adminId }));
    await tick();
    await syncNow(cloud);
    expect((await db.skus.get(sku))!.stockQty).toBe(7); // 10 - 2 - 1, não sobrescreveu

    // B sincroniza e também chega a 7
    useTestDb(dbB.name);
    await syncNow(cloud);
    expect((await db.skus.get(sku))!.stockQty).toBe(7);
    expect(await db.stockMovements.count()).toBe(3);
  });

  it('"Começar a usar" também limpa a nuvem, mantendo empresa e maquininhas', async () => {
    await device('A');
    const adminId = await initialize({ storeName: 'Loja', adminName: 'Dona', pin: '', demo: true, demoHistory: false });
    await connectAsNewStore(cloud, 's', 'Loja');
    expect(cloud.live('products').length).toBeGreaterThan(0);
    await startFresh(adminId);
    await tick();
    await syncNow(cloud);
    expect(cloud.live('products')).toHaveLength(0);
    expect(cloud.live('customers')).toHaveLength(0);
    expect(cloud.live('acquirers').length).toBeGreaterThan(0);
    expect(cloud.live('settings')).toHaveLength(1);
    expect(cloud.live('audit')).toHaveLength(1);
  });
});
