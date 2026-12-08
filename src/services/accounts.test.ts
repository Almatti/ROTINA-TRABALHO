import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { initialize } from '../data/seed';
import { openCash } from './cash';
import { completeSale } from './sales';
import { emptyDraft } from './drafts';
import { saveCustomer } from './fiado';
import { newProduct, newSku, saveProduct } from './products';
import { ensureSystemData } from './system';
import { changeOwnerPassword, OWNER_SECRET_KEY, ownerSecretStatus, verifyOwnerPassword } from './authz';
import { addCredit, buildDraftFromAccount, buildStatement, haverBalanceOf, launchToAccount, receiveAccountItems, settleAccountInPdv } from './accounts';
import { emptyPromotion, savePromotion } from './promotions';
import { buildLines, cartTotals } from '../domain/cart';
import { bestPromoFor } from '../domain/promo';
import { HAVER_METHOD_ID, type SaleDraft } from '../domain/types';

let adminId = '';
let n = 0;
let cashId = '';
// Senha só de teste (a senha real da proprietária não aparece no código).
const TEST_PW = 'teste-proprietaria';

async function useTestOwnerSecret() {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(TEST_PW), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 1000 }, key, 256));
  const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
  await db.meta.put({ key: OWNER_SECRET_KEY, value: { algo: 'PBKDF2-SHA256', iterations: 1000, salt: b64(salt), hash: b64(bits), isDefault: true, mustReplaceBeforeOnline: true, updatedAt: new Date().toISOString() } });
}

beforeEach(async () => {
  useTestDb('pdv-acc-test-' + n++);
  await db.open();
  await ensureSystemData();
  adminId = await initialize({ storeName: 'Teste', adminName: 'Admin', pin: '', demo: false, demoHistory: false });
  cashId = (await db.paymentMethods.toArray()).find((m) => m.kind === 'dinheiro')!.id;
  await openCash(adminId, 0, '');
  await useTestOwnerSecret();
});

async function mkProduct(price: number, cost: number, stock = 0) {
  const p = { ...newProduct(), name: 'Produto ' + price };
  const s = { ...newSku(p.id), priceCents: price, costCents: cost, internalCode: 'C' + price };
  await saveProduct(adminId, { product: p, skus: [s] });
  if (stock) await db.skus.update(s.id, { stockQty: stock });
  return s.id;
}

const pay = (methodId: string, amountCents: number, tenderedCents = amountCents) => ({ id: 'p' + Math.random(), shareId: '' as const, payerLabel: '', methodId, amountCents, tenderedCents, acquirerId: '' as const, installments: 1 });

describe('regras de linha do carrinho', () => {
  const at = new Date(Date.now() + 60_000).toISOString(); // depois do início da promoção criada abaixo
  const promo = { ...emptyPromotion('x'), id: 'pr', name: 'Semana', status: 'ativa' as const, skuIds: ['a'], type: 'percentual' as const, value: 2000 };
  const price = (id: string) => (id === 'a' ? 1000 : 500);
  const ctx = (allowPromoStacking: boolean, saleDiscountCents = 0) => ({ skuPrice: price, promoFor: (id: string, cents: number) => bestPromoFor([promo], id, cents, at), allowPromoStacking, saleDiscountCents });

  it('aplica a promoção ativa e mostra original, desconto e final', () => {
    const lines = buildLines([{ id: '1', skuId: 'a', qty: 2, discountCents: 0 }], ctx(false));
    expect(lines[0].originalUnitCents).toBe(1000);
    expect(lines[0].unitPriceCents).toBe(800);
    expect(lines[0].promoDiscountCents).toBe(400);
    expect(lines[0].totalCents).toBe(1600);
  });

  it('não acumula desconto manual com promoção, salvo se permitido', () => {
    const items = [{ id: '1', skuId: 'a', qty: 1, discountCents: 100 }];
    expect(buildLines(items, ctx(false))[0].totalCents).toBe(800);
    expect(buildLines(items, ctx(true))[0].totalCents).toBe(700);
  });

  it('preço alterado substitui a promoção; desconto no total é distribuído', () => {
    const items = [
      { id: '1', skuId: 'a', qty: 1, discountCents: 0, priceOverride: { originalCents: 1000, newCents: 900, operatorId: 'o', authorizedAt: at, reason: '' } },
      { id: '2', skuId: 'b', qty: 1, discountCents: 0 },
    ];
    const lines = buildLines(items, ctx(false, 140));
    expect(lines[0].promoId).toBeFalsy();
    const t = cartTotals(lines);
    expect(t.saleDiscountCents).toBe(140);
    expect(t.totalCents).toBe(900 + 500 - 140);
  });
});

describe('venda avulsa e haver', () => {
  it('item avulso não cria produto nem mexe no estoque e guarda a descrição', async () => {
    const before = await db.products.count();
    const draft: SaleDraft = { ...emptyDraft(adminId), items: [{ id: 'i', kind: 'avulso', skuId: '', qty: 2, discountCents: 0, description: 'Conserto', avulsoPriceCents: 1500 }] };
    draft.payments = [pay(cashId, 3000)];
    const sale = await completeSale(adminId, draft);
    expect(sale.totalCents).toBe(3000);
    expect(await db.products.count()).toBe(before);
    expect(await db.stockMovements.count()).toBe(0);
    const item = sale.items[0];
    expect(item.name).toBe('Conserto');
    expect(item.fiscalIssues?.length).toBeGreaterThan(0);
  });

  it('haver pago adiantado é usado numa compra e não mistura com a dívida', async () => {
    const c = await saveCustomer(adminId, { name: 'Ana' });
    await addCredit(adminId, { customerId: c.id, amountCents: 5000, methodId: cashId, acquirerId: '', installments: 1, tenderedCents: 5000, notes: '', authorizedBy: '' });
    expect(await haverBalanceOf(c.id)).toBe(5000);
    const sku = await mkProduct(2000, 1000, 5);
    const draft: SaleDraft = { ...emptyDraft(adminId), customerId: c.id, items: [{ id: 'i', skuId: sku, qty: 1, discountCents: 0 }] };
    draft.payments = [pay(HAVER_METHOD_ID, 2000, 0)];
    await completeSale(adminId, draft);
    expect(await haverBalanceOf(c.id)).toBe(3000);
    expect(await db.receivables.count()).toBe(0);
  });

  it('compensação com haver só acontece por ação explícita e fica no extrato', async () => {
    const c = await saveCustomer(adminId, { name: 'Bia' });
    const [r] = await launchToAccount(adminId, { customerId: c.id, items: [{ kind: 'avulso', skuId: '', description: 'Encomenda', qty: 1, unitPriceCents: 4000, totalCents: 4000 }], dueDate: '', notes: '', authorizedBy: adminId });
    await addCredit(adminId, { customerId: c.id, amountCents: 1000, methodId: cashId, acquirerId: '', installments: 1, tenderedCents: 1000, notes: '', authorizedBy: '' });
    // Nada se compensa sozinho:
    expect((await db.receivables.get(r.id))!.balanceCents).toBe(4000);
    expect(await haverBalanceOf(c.id)).toBe(1000);
    await receiveAccountItems(adminId, [r.id], { amountCents: 1000, methodId: HAVER_METHOD_ID, acquirerId: '', installments: 1, tenderedCents: 0, notes: '' });
    expect((await db.receivables.get(r.id))!.balanceCents).toBe(3000);
    expect(await haverBalanceOf(c.id)).toBe(0);
    const st = buildStatement(await db.receivables.toArray(), await db.receivableEvents.toArray(), await db.credits.toArray());
    const last = st[st.length - 1];
    expect(last.debtAfter).toBe(3000);
    expect(last.haverAfter).toBe(0);
    expect(st.some((s) => s.kind === 'compensacao')).toBe(true);
  });
});

describe('enviar conta ao PDV', () => {
  it('lançamento sem venda vira venda nova sem baixar estoque de novo', async () => {
    const c = await saveCustomer(adminId, { name: 'Caio' });
    const sku = await mkProduct(1000, 500, 10);
    const [r] = await launchToAccount(adminId, { customerId: c.id, items: [{ kind: 'sku', skuId: sku, description: 'Produto', qty: 2, unitPriceCents: 1000, totalCents: 2000 }], dueDate: '', notes: '', authorizedBy: adminId });
    expect((await db.skus.get(sku))!.stockQty).toBe(8);
    await receiveAccountItems(adminId, [r.id], { amountCents: 500, methodId: cashId, acquirerId: '', installments: 1, tenderedCents: 500, notes: '' });
    const d = await buildDraftFromAccount(adminId, c.id, [r.id]);
    expect(d.mode).toBe('venda');
    expect(d.priorPaidCents).toBe(500);
    d.payments = [pay(cashId, 1500)];
    const sale = await completeSale(adminId, d);
    expect(sale.totalCents).toBe(2000);
    expect((await db.skus.get(sku))!.stockQty).toBe(8);
    expect((await db.receivables.get(r.id))!.status).toBe('convertido');
  });

  it('venda a prazo é liquidada no PDV sem criar nova venda', async () => {
    const c = await saveCustomer(adminId, { name: 'Duda' });
    const sku = await mkProduct(3000, 1000, 10);
    const draft: SaleDraft = { ...emptyDraft(adminId), customerId: c.id, items: [{ id: 'i', skuId: sku, qty: 1, discountCents: 0 }] };
    draft.fiado = { shareId: '', customerId: c.id, amountCents: 3000, dueDate: '', notes: '', authorizedBy: adminId };
    await completeSale(adminId, draft);
    const salesBefore = await db.sales.count();
    const stockBefore = (await db.skus.get(sku))!.stockQty;
    const rec = (await db.receivables.toArray())[0];
    const d = await buildDraftFromAccount(adminId, c.id, [rec.id]);
    expect(d.mode).toBe('recebimento');
    d.payments = [pay(cashId, 3000, 5000)];
    const res = await settleAccountInPdv(adminId, d);
    expect(res.changeCents).toBe(2000);
    expect(await db.sales.count()).toBe(salesBefore);
    expect((await db.skus.get(sku))!.stockQty).toBe(stockBefore);
    expect((await db.receivables.get(rec.id))!.status).toBe('quitado');
  });

  it('não mistura venda a prazo e lançamento no mesmo envio', async () => {
    const c = await saveCustomer(adminId, { name: 'Edu' });
    const sku = await mkProduct(1000, 100, 10);
    const draft: SaleDraft = { ...emptyDraft(adminId), customerId: c.id, items: [{ id: 'i', skuId: sku, qty: 1, discountCents: 0 }] };
    draft.fiado = { shareId: '', customerId: c.id, amountCents: 1000, dueDate: '', notes: '', authorizedBy: adminId };
    await completeSale(adminId, draft);
    await launchToAccount(adminId, { customerId: c.id, items: [{ kind: 'avulso', skuId: '', description: 'X', qty: 1, unitPriceCents: 100, totalCents: 100 }], dueDate: '', notes: '', authorizedBy: adminId });
    const ids = (await db.receivables.toArray()).map((r) => r.id);
    await expect(buildDraftFromAccount(adminId, c.id, ids)).rejects.toThrow(/separadamente/);
  });
});

describe('senha da proprietária e promoções', () => {
  it('senha inicial confere, troca gera novo hash e bloqueia após tentativas erradas', async () => {
    expect((await ownerSecretStatus()).isDefault).toBe(true);
    expect(await verifyOwnerPassword(TEST_PW, { operatorId: adminId, why: 'teste' })).toBe(true);
    expect(await verifyOwnerPassword('0000', { operatorId: adminId, why: 'teste' })).toBe(false);
    await changeOwnerPassword(adminId, TEST_PW, 'nova-senha');
    expect((await ownerSecretStatus()).isDefault).toBe(false);
    expect(await verifyOwnerPassword(TEST_PW, { operatorId: adminId, why: 'teste' })).toBe(false);
    const raw = JSON.stringify(await db.meta.toArray());
    expect(raw).not.toContain('nova-senha');
    for (let i = 0; i < 4; i++) await verifyOwnerPassword('errada', { operatorId: adminId, why: 'teste' });
    await expect(verifyOwnerPassword('nova-senha', { operatorId: adminId, why: 'teste' })).rejects.toThrow();
  }, 20000);

  it('promoção abaixo da margem mínima exige a senha da proprietária', async () => {
    const sku = await mkProduct(1000, 800, 1);
    const p = { ...emptyPromotion(adminId), name: 'Queima', skuIds: [sku], value: 2000, status: 'ativa' as const };
    await expect(savePromotion(adminId, p)).rejects.toThrow('BELOW_MARGIN');
    const saved = await savePromotion(adminId, p, TEST_PW);
    expect(saved.belowMinMarginAuthorized).toBe(true);
  }, 20000);
});
