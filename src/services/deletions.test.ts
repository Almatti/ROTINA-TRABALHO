import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { initialize } from '../data/seed';
import { openCash, sessionSummary } from './cash';
import { completeSale } from './sales';
import { emptyDraft } from './drafts';
import { saveCustomer } from './fiado';
import { newProduct, newSku, saveProduct } from './products';
import { applyStock, manualStockMovement } from './stock';
import { addCredit, buildDraftFromAccount, launchToAccount, receiveAccountItems } from './accounts';
import { haverBalanceOf } from './haver';
import { clearCustomerAccount, deleteCredit, deleteCustomer, deleteProduct, deleteReceivable, deleteSale, deleteStockMovement, zeroStock } from './deletions';
import type { SaleDraft } from '../domain/types';

let adminId = '';
let cashId = '';
let n = 0;

beforeEach(async () => {
  useTestDb('pdv-del-' + n++);
  adminId = await initialize({ storeName: 'Teste', adminName: 'Admin', pin: '', demo: false, demoHistory: false });
  cashId = (await db.paymentMethods.toArray()).find((m) => m.kind === 'dinheiro')!.id;
  await openCash(adminId, 0, '');
});

async function mkProduct(price: number, stock: number) {
  const p = { ...newProduct(), name: 'Produto ' + price };
  const s = { ...newSku(p.id), priceCents: price, costCents: price / 2, internalCode: 'C' + price };
  await saveProduct(adminId, { product: p, skus: [s] });
  if (stock) await db.transaction('rw', db.skus, db.stockMovements, () => applyStock({ skuId: s.id, type: 'entrada', qty: stock, reason: 'Entrada', operatorId: adminId }));
  return { productId: p.id, skuId: s.id };
}
const pay = (amountCents: number) => ({ id: 'p' + Math.random(), shareId: '' as const, payerLabel: '', methodId: cashId, amountCents, tenderedCents: amountCents, acquirerId: '' as const, installments: 1 });
const stock = async (id: string) => (await db.skus.get(id))!.stockQty;

describe('exclusões', () => {
  it('excluir venda devolve o estoque, tira do caixa e apaga o fiado da venda', async () => {
    const c = await saveCustomer(adminId, { name: 'Ana' });
    const { skuId } = await mkProduct(1000, 10);
    const draft: SaleDraft = { ...emptyDraft(adminId), customerId: c.id, items: [{ id: 'i', skuId, qty: 3, discountCents: 0 }] };
    draft.payments = [pay(1000)];
    draft.fiado = { shareId: '', customerId: c.id, amountCents: 2000, dueDate: '', notes: '', authorizedBy: adminId };
    const sale = await completeSale(adminId, draft);
    expect(await stock(skuId)).toBe(7);
    expect((await sessionSummary(sale.sessionId)).summary.expectedCents).toBe(1000);

    await deleteSale(adminId, sale.id, 'lançada errado');
    expect(await db.sales.count()).toBe(0);
    expect(await stock(skuId)).toBe(10);
    expect(await db.payments.count()).toBe(0);
    expect(await db.receivables.count()).toBe(0);
    expect((await sessionSummary(sale.sessionId)).summary.expectedCents).toBe(0);
    expect((await db.audit.toArray()).some((a) => a.action === 'venda.excluir')).toBe(true);
  });

  it('excluir venda que veio da conta faz os itens voltarem a ficar pendentes, mantendo o que já foi pago', async () => {
    const c = await saveCustomer(adminId, { name: 'Bia' });
    const { skuId } = await mkProduct(1000, 10);
    const [r] = await launchToAccount(adminId, { customerId: c.id, items: [{ kind: 'sku', skuId, description: 'Produto', qty: 2, unitPriceCents: 1000, totalCents: 2000 }], dueDate: '', notes: '', authorizedBy: adminId });
    await receiveAccountItems(adminId, [r.id], { amountCents: 500, methodId: cashId, acquirerId: '', installments: 1, tenderedCents: 500, notes: '' });
    const d = await buildDraftFromAccount(adminId, c.id, [r.id]);
    d.payments = [pay(1500)];
    const sale = await completeSale(adminId, d);
    expect((await db.receivables.get(r.id))!.status).toBe('convertido');

    await deleteSale(adminId, sale.id, 'teste');
    const back = (await db.receivables.get(r.id))!;
    expect(back.status).toBe('aberto');
    expect(back.balanceCents).toBe(1500);
    expect(await stock(skuId)).toBe(8); // o lançamento da conta continua com a mercadoria fora
    expect((await db.payments.where('receivableId').equals(r.id).toArray()).map((p) => p.amountCents)).toEqual([500]);
  });

  it('excluir lançamento da conta devolve o estoque; fiado de venda e lançamento convertido são bloqueados', async () => {
    const c = await saveCustomer(adminId, { name: 'Cris' });
    const { skuId } = await mkProduct(1000, 10);
    const [r] = await launchToAccount(adminId, { customerId: c.id, items: [{ kind: 'sku', skuId, description: 'Produto', qty: 4, unitPriceCents: 1000, totalCents: 4000 }], dueDate: '', notes: '', authorizedBy: adminId });
    expect(await stock(skuId)).toBe(6);
    await deleteReceivable(adminId, r.id, 'errado');
    expect(await stock(skuId)).toBe(10);
    expect(await db.receivables.count()).toBe(0);

    const draft: SaleDraft = { ...emptyDraft(adminId), customerId: c.id, items: [{ id: 'i', skuId, qty: 1, discountCents: 0 }] };
    draft.fiado = { shareId: '', customerId: c.id, amountCents: 1000, dueDate: '', notes: '', authorizedBy: adminId };
    await completeSale(adminId, draft);
    const fiado = (await db.receivables.toArray())[0];
    await expect(deleteReceivable(adminId, fiado.id, 'x')).rejects.toThrow(/fiado da venda/);
  });

  it('haver: exclui crédito não usado e bloqueia o que já foi usado; zerar conta limpa tudo', async () => {
    const c = await saveCustomer(adminId, { name: 'Davi' });
    const cr = await addCredit(adminId, { customerId: c.id, amountCents: 3000, methodId: cashId, acquirerId: '', installments: 1, tenderedCents: 3000, notes: '', authorizedBy: '' });
    const session = (await db.cashSessions.toArray())[0];
    expect((await sessionSummary(session.id)).summary.expectedCents).toBe(3000);
    await deleteCredit(adminId, cr.id, 'lançado em duplicidade');
    expect(await haverBalanceOf(c.id)).toBe(0);
    expect((await sessionSummary(session.id)).summary.expectedCents).toBe(0);

    await addCredit(adminId, { customerId: c.id, amountCents: 3000, methodId: cashId, acquirerId: '', installments: 1, tenderedCents: 3000, notes: '', authorizedBy: '' });
    await launchToAccount(adminId, { customerId: c.id, items: [{ kind: 'avulso', skuId: '', description: 'Serviço', qty: 1, unitPriceCents: 900, totalCents: 900 }], dueDate: '', notes: '', authorizedBy: adminId });
    await clearCustomerAccount(adminId, c.id, 'acerto');
    expect(await db.receivables.where('customerId').equals(c.id).count()).toBe(0);
    expect(await db.credits.where('customerId').equals(c.id).count()).toBe(0);
    expect(await haverBalanceOf(c.id)).toBe(0);
  });

  it('excluir cliente apaga a conta; excluir produto apaga variações e estoque e mantém o nome nas vendas', async () => {
    const c = await saveCustomer(adminId, { name: 'Eva' });
    await launchToAccount(adminId, { customerId: c.id, items: [{ kind: 'avulso', skuId: '', description: 'X', qty: 1, unitPriceCents: 100, totalCents: 100 }], dueDate: '', notes: '', authorizedBy: adminId });
    await deleteCustomer(adminId, c.id, 'teste');
    expect(await db.customers.count()).toBe(0);
    expect(await db.receivables.count()).toBe(0);

    const { productId, skuId } = await mkProduct(500, 5);
    const draft: SaleDraft = { ...emptyDraft(adminId), items: [{ id: 'i', skuId, qty: 1, discountCents: 0 }] };
    draft.payments = [pay(500)];
    const sale = await completeSale(adminId, draft);
    await deleteProduct(adminId, productId, 'não vendo mais');
    expect(await db.products.count()).toBe(0);
    expect(await db.skus.count()).toBe(0);
    expect(await db.stockMovements.count()).toBe(0);
    expect((await db.sales.get(sale.id))!.items[0].name).toBe('Produto 500');
  });

  it('estoque: exclui movimentação manual, bloqueia a de venda e zera o saldo', async () => {
    const { skuId } = await mkProduct(800, 10);
    await manualStockMovement(adminId, skuId, 'perda', 2, 'quebrou', -1);
    expect(await stock(skuId)).toBe(8);
    const perda = (await db.stockMovements.toArray()).find((m) => m.type === 'perda')!;
    await deleteStockMovement(adminId, perda.id, 'não quebrou');
    expect(await stock(skuId)).toBe(10);

    const draft: SaleDraft = { ...emptyDraft(adminId), items: [{ id: 'i', skuId, qty: 1, discountCents: 0 }] };
    draft.payments = [pay(800)];
    await completeSale(adminId, draft);
    const venda = (await db.stockMovements.toArray()).find((m) => m.type === 'venda')!;
    await expect(deleteStockMovement(adminId, venda.id, 'x')).rejects.toThrow(/exclua a venda/);

    await zeroStock(adminId, skuId, 'contagem');
    expect(await stock(skuId)).toBe(0);
  });
});
