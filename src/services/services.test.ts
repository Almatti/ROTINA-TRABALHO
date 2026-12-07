import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { initialize } from '../data/seed';
import { closeCash, manualCashMovement, openCash, sessionSummary, suggestedOpening } from './cash';
import { cancelSale, completeSale } from './sales';
import { emptyDraft } from './drafts';
import { receiveFiado, saveCustomer } from './fiado';
import { newProduct, newSku, saveProduct } from './products';
import { buildAllocations, buildLines } from '../domain/cart';
import { exportBackup, validateBackup } from '../data/backup';
import type { SaleDraft } from '../domain/types';

let adminId = '';
let n = 0;

beforeEach(async () => {
  useTestDb('pdv-test-' + n++);
  adminId = await initialize({ storeName: 'Teste', adminName: 'Admin', pin: '', demo: false, demoHistory: false });
});

async function mkProduct(price: number, cost: number, stock = 0) {
  const p = { ...newProduct(), name: 'Produto ' + price };
  const s = { ...newSku(p.id), priceCents: price, costCents: cost, internalCode: 'C' + price };
  await saveProduct(adminId, { product: p, skus: [s] });
  if (stock) await db.skus.update(s.id, { stockQty: stock });
  return s.id;
}

describe('fluxo de caixa e venda', () => {
  it('abre caixa, vende com pagamento dividido, sangria e fecha com troco sugerido', async () => {
    const methods = await db.paymentMethods.toArray();
    const cash = methods.find((m) => m.kind === 'dinheiro')!;
    const pix = methods.find((m) => m.kind === 'pix')!;
    await openCash(adminId, 5000, '');
    const sku = await mkProduct(1000, 600);
    const draft: SaleDraft = { ...emptyDraft(adminId), items: [{ id: 'i1', skuId: sku, qty: 3, discountCents: 0 }] };
    draft.payments = [
      { id: 'p1', shareId: '', payerLabel: '', methodId: cash.id, amountCents: 1000, tenderedCents: 2000, acquirerId: '', installments: 1 },
      { id: 'p2', shareId: '', payerLabel: '', methodId: pix.id, amountCents: 2000, tenderedCents: 0, acquirerId: '', installments: 1 },
    ];
    const sale = await completeSale(adminId, draft);
    expect(sale.totalCents).toBe(3000);
    expect(sale.negativeStock).toBe(true); // vendeu sem estoque, com aviso
    expect((await db.skus.get(sku))!.stockQty).toBe(-3);
    await manualCashMovement(adminId, 'sangria', 2000, 'Depósito');
    const sum = await sessionSummary(sale.sessionId);
    expect(sum.summary.expectedCents).toBe(5000 + 1000 - 2000);
    await closeCash(adminId, { denominations: { '2000': 2 }, countedCents: 4000, withdrawCents: 1000, leaveCents: 3000, notes: '' });
    expect((await suggestedOpening('CAIXA-01')).cents).toBe(3000);
  });

  it('divide por itens e deixa parte como fiado', async () => {
    const methods = await db.paymentMethods.toArray();
    const cash = methods.find((m) => m.kind === 'dinheiro')!;
    await openCash(adminId, 0, '');
    const a = await mkProduct(1000, 500, 10);
    const b = await mkProduct(2500, 1000, 10);
    const items = [
      { id: 'i1', skuId: a, qty: 2, discountCents: 0 },
      { id: 'i2', skuId: b, qty: 1, discountCents: 0 },
    ];
    const lines = buildLines(items, (id) => (id === a ? 1000 : 2500));
    const r1 = buildAllocations(lines, [], { i1: 1 });
    const s1 = { id: 's1', payerLabel: 'Ana', allocations: r1.allocations, amountCents: 1000 };
    const r2 = buildAllocations(lines, [s1], { i1: 1, i2: 1 });
    const s2 = { id: 's2', payerLabel: 'Beto', allocations: r2.allocations, amountCents: 3500 };
    const cust = await saveCustomer(adminId, { name: 'Beto' });
    const draft: SaleDraft = {
      ...emptyDraft(adminId),
      items,
      shares: [s1, s2],
      payments: [{ id: 'p', shareId: 's1', payerLabel: 'Ana', methodId: cash.id, amountCents: 1000, tenderedCents: 1000, acquirerId: '', installments: 1 }],
      fiado: { shareId: 's2', customerId: cust.id, amountCents: 3500, dueDate: '', notes: '', authorizedBy: adminId },
    };
    const sale = await completeSale(adminId, draft);
    expect(sale.fiadoCents).toBe(3500);
    const rec = (await db.receivables.toArray())[0];
    expect(rec.balanceCents).toBe(3500);
    await receiveFiado(adminId, rec.id, { amountCents: 1500, methodId: cash.id, acquirerId: '', installments: 1, tenderedCents: 1500, notes: '' });
    expect((await db.receivables.get(rec.id))!.balanceCents).toBe(2000);
    const sum = await sessionSummary(sale.sessionId);
    expect(sum.summary.expectedCents).toBe(2500); // 1000 venda + 1500 fiado em dinheiro; fiado aberto não conta
  });

  it('cancelamento estorna estoque sem apagar movimento original', async () => {
    const cash = (await db.paymentMethods.toArray()).find((m) => m.kind === 'dinheiro')!;
    await openCash(adminId, 0, '');
    const a = await mkProduct(500, 200, 5);
    const sale = await completeSale(adminId, { ...emptyDraft(adminId), items: [{ id: 'i', skuId: a, qty: 2, discountCents: 0 }], payments: [{ id: 'p', shareId: '', payerLabel: '', methodId: cash.id, amountCents: 1000, tenderedCents: 1000, acquirerId: '', installments: 1 }] });
    await cancelSale(adminId, sale.id, 'Erro de digitação');
    expect((await db.skus.get(a))!.stockQty).toBe(5);
    const mvs = await db.stockMovements.where('skuId').equals(a).toArray();
    expect(mvs.map((m) => m.type).sort()).toEqual(['cancelamento', 'venda']);
    expect((await sessionSummary(sale.sessionId)).summary.expectedCents).toBe(0);
  });

  it('impede concluir com saldo pendente', async () => {
    await openCash(adminId, 0, '');
    const a = await mkProduct(500, 200);
    await expect(completeSale(adminId, { ...emptyDraft(adminId), items: [{ id: 'i', skuId: a, qty: 1, discountCents: 0 }] })).rejects.toThrow(/falta/);
  });

  it('backup exportado é válido', async () => {
    await mkProduct(500, 200);
    const b = await exportBackup();
    const v = validateBackup(JSON.parse(JSON.stringify(b)));
    expect(v.ok).toBe(true);
    expect(v.counts.skus).toBe(1);
    expect(validateBackup({ format: 'x' }).ok).toBe(false);
  });
});
