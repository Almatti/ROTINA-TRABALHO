// Configuração inicial e dados de DEMONSTRAÇÃO (opcionais, identificados como exemplo).
import { db, uid } from './db';
import type { CashMovement, CashSession, FeeSchedule, Payment, PaymentMethod, Sale, SaleItem, Sku, StockMovement } from '../domain/types';
import { addDays, dayStartISO, localDay, nowISO } from '../domain/dates';
import { calcFee } from '../domain/fees';
import { summarizeCash } from '../domain/cash';
import { audit, defaultSettings, sha256 } from '../services/core';
import { emptyFiscal } from '../services/products';
import { SESSION_KEY } from '../services/operators';
import { HAVER_METHOD } from '../services/system';

export function defaultPaymentMethods(): PaymentMethod[] {
  const base: [string, PaymentMethod['kind'], boolean, boolean][] = [
    ['Dinheiro', 'dinheiro', false, false],
    ['Pix', 'pix', true, false],
    ['Cartão de débito', 'debito', true, false],
    ['Cartão de crédito', 'credito', true, true],
    ['Depósito / Transferência', 'transferencia', true, false],
  ];
  return base.map(([name, kind, usesAcquirer, inst], i) => ({ id: uid(), name, kind, physicalCash: kind === 'dinheiro', usesAcquirer, allowsInstallments: inst, active: true, order: i }));
}

export async function isInitialized(): Promise<boolean> {
  return (await db.operators.count()) > 0;
}

export async function initialize(opts: { storeName: string; adminName: string; pin: string; demo: boolean; demoHistory: boolean }) {
  const pinHash = await sha256(opts.pin);
  const adminId = uid();
  const t = nowISO();
  await db.transaction('rw', db.tables, async () => {
    const s = defaultSettings();
    s.storeName = opts.storeName.trim() || 'Minha Loja';
    await db.settings.put(s);
    await db.operators.add({ id: adminId, name: opts.adminName.trim() || 'Administrador', code: '001', role: 'admin', pinHash, active: true, createdAt: t });
    await db.paymentMethods.bulkPut([...defaultPaymentMethods(), HAVER_METHOD]);
    await db.meta.put({ key: SESSION_KEY, value: adminId });
    await db.meta.put({ key: 'createdAt', value: t });
    await audit(adminId, 'sistema.iniciar', 'settings', 'store', 'Sistema configurado pela primeira vez');
  });
  if (opts.demo) await loadDemo(adminId, opts.demoHistory);
  return adminId;
}

// ---------- Demonstração ----------
function ean13(base12: string): string {
  const d = base12.split('').map(Number);
  const s = d.reduce((acc, n, i) => acc + n * (i % 2 === 0 ? 1 : 3), 0);
  return base12 + ((10 - (s % 10)) % 10);
}

interface DemoProd {
  name: string;
  cat: string;
  brand: string;
  unit: string;
  variants: { v: string; cost: number; price: number; stock: number; min: number }[];
}

const DEMO: DemoProd[] = [
  { name: 'Refrigerante lata 350 ml', cat: 'Bebidas', brand: 'Exemplo', unit: 'UN', variants: [
    { v: 'Cola', cost: 289, price: 550, stock: 48, min: 12 },
    { v: 'Guaraná', cost: 269, price: 500, stock: 36, min: 12 },
    { v: 'Laranja', cost: 269, price: 500, stock: 4, min: 12 },
  ] },
  { name: 'Água mineral', cat: 'Bebidas', brand: 'Exemplo', unit: 'UN', variants: [
    { v: '500 ml sem gás', cost: 110, price: 300, stock: 60, min: 24 },
    { v: '500 ml com gás', cost: 130, price: 350, stock: 20, min: 12 },
    { v: '1,5 L', cost: 220, price: 550, stock: 0, min: 6 },
  ] },
  { name: 'Chocolate ao leite 90 g', cat: 'Mercearia', brand: 'Exemplo', unit: 'UN', variants: [{ v: '', cost: 520, price: 899, stock: 25, min: 10 }] },
  { name: 'Biscoito recheado 130 g', cat: 'Mercearia', brand: 'Exemplo', unit: 'UN', variants: [
    { v: 'Chocolate', cost: 210, price: 399, stock: 30, min: 10 },
    { v: 'Morango', cost: 210, price: 399, stock: 18, min: 10 },
  ] },
  { name: 'Café torrado e moído 500 g', cat: 'Mercearia', brand: 'Exemplo', unit: 'UN', variants: [{ v: '', cost: 1890, price: 2490, stock: 14, min: 5 }] },
  { name: 'Detergente líquido 500 ml', cat: 'Limpeza', brand: 'Exemplo', unit: 'UN', variants: [{ v: '', cost: 189, price: 349, stock: 40, min: 12 }] },
  { name: 'Pão de queijo', cat: 'Padaria', brand: 'Produção própria', unit: 'KG', variants: [{ v: '', cost: 2200, price: 4990, stock: 3.5, min: 1 }] },
  { name: 'Salgado assado', cat: 'Padaria', brand: 'Produção própria', unit: 'UN', variants: [
    { v: 'Frango', cost: 250, price: 700, stock: 15, min: 5 },
    { v: 'Presunto e queijo', cost: 260, price: 700, stock: 12, min: 5 },
  ] },
];

export async function loadDemo(operatorId: string, withHistory: boolean) {
  const t = nowISO();
  const skus: Sku[] = [];
  const initialStock = new Map<string, number>();
  await db.transaction('rw', db.tables, async () => {
    const cats = new Map<string, string>();
    for (const c of [...new Set(DEMO.map((d) => d.cat))]) {
      const id = uid();
      cats.set(c, id);
      await db.categories.add({ id, name: c, createdAt: t });
    }
    const supplierId = uid();
    await db.suppliers.add({ id: supplierId, name: 'Distribuidora Exemplo (demonstração)', cnpj: '', phone: '', notes: 'Dado de demonstração', createdAt: t });
    let code = 1000;
    let bc = 0;
    for (const d of DEMO) {
      const pid = uid();
      await db.products.add({ id: pid, name: d.name, description: '', categoryId: cats.get(d.cat)!, brand: d.brand, unit: d.unit, supplierId, imageId: '', notes: 'Produto de demonstração', active: true, hasVariants: d.variants.length > 1, createdAt: t, updatedAt: t });
      for (const v of d.variants) {
        code++;
        bc++;
        const s: Sku = {
          id: uid(),
          productId: pid,
          variantName: v.v,
          internalCode: String(code),
          barcodes: [ean13('2000000' + String(bc).padStart(5, '0'))],
          imageId: '',
          costCents: v.cost,
          priceCents: v.price,
          unit: d.unit,
          packQty: 1,
          fiscal: { ...emptyFiscal(), observacoes: 'Demonstração: dados fiscais não preenchidos.' },
          stockQty: 0,
          minStock: v.min,
          active: true,
          createdAt: t,
          updatedAt: t,
        };
        skus.push(s);
        initialStock.set(s.id, v.stock);
        await db.skus.add(s);
        await db.priceHistory.add({ id: uid(), skuId: s.id, at: t, operatorId, oldCostCents: 0, newCostCents: v.cost, oldPriceCents: 0, newPriceCents: v.price, reason: 'Cadastro (demonstração)' });
      }
    }
    const acqId = uid();
    await db.acquirers.add({ id: acqId, name: 'Maquininha Exemplo', notes: 'Taxas de EXEMPLO – edite com as taxas reais do seu contrato.', active: true, createdAt: t });
    const fs: FeeSchedule = {
      id: uid(),
      acquirerId: acqId,
      validFrom: addDays(localDay(), -60),
      pixBp: 0,
      debitoBp: 139,
      creditoAvistaBp: 349,
      creditoParceladoBp: { '2': 459, '3': 529, '4': 599, '5': 669, '6': 739, '7': 809, '8': 879, '9': 949, '10': 1019, '11': 1089, '12': 1159 },
      transferenciaBp: 0,
      outroBp: 0,
      pixDays: 0,
      debitoDays: 1,
      creditoDays: 30,
      createdAt: t,
      createdBy: operatorId,
    };
    await db.feeSchedules.add(fs);
    await db.customers.add({ id: uid(), name: 'Cliente Exemplo', phone: '', document: '', notes: 'Demonstração', createdAt: t, updatedAt: t });
    await audit(operatorId, 'sistema.demo', 'settings', 'store', 'Dados de demonstração carregados');
  });

  // Estoque inicial (via movimentação de entrada) + histórico opcional.
  await db.transaction('rw', db.tables, async () => {
    const start = withHistory ? dayStartISO(addDays(localDay(), -45)) : t;
    for (const s of skus) {
      const initial = (initialStock.get(s.id) ?? 10) + (withHistory ? (s.unit === 'KG' ? 20 : 120) : 0);
      await addStock(s.id, initial, start, operatorId, 'entrada', 'Estoque inicial (demonstração)');
    }
    if (withHistory) await demoHistory(operatorId, skus);
  });
}

async function addStock(skuId: string, qty: number, at: string, operatorId: string, type: StockMovement['type'], reason: string, refId = '') {
  const s = await db.skus.get(skuId);
  if (!s) return;
  const bal = +(s.stockQty + qty).toFixed(3);
  await db.skus.update(skuId, { stockQty: bal });
  await db.stockMovements.add({ id: uid(), skuId, type, qty, balanceAfter: bal, unitCostCents: s.costCents, reason, refType: type === 'venda' ? 'venda' : 'demo', refId, operatorId, at });
}

/** 30 dias de vendas fictícias (demonstração), com caixa aberto e fechado em cada dia. */
async function demoHistory(operatorId: string, skus: Sku[]) {
  const methods = (await db.paymentMethods.orderBy('order').toArray()).filter((m) => !m.system);
  const acq = (await db.acquirers.toArray())[0];
  const schedules = await db.feeSchedules.toArray();
  const settings = defaultSettings();
  let saleNo = 0;
  let leave = 10000;
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const popularity = skus.map((_, i) => 1 + ((i * 37) % 7));
  for (let back = 30; back >= 1; back--) {
    const day = addDays(localDay(), -back);
    const open = new Date(dayStartISO(day));
    open.setHours(8);
    const session: CashSession = { id: uid(), terminal: settings.terminalName, operatorId, status: 'fechado', openedAt: open.toISOString(), openingSuggestedCents: leave, openingCents: leave, openingChangeReason: '', closing: null };
    const mvs: CashMovement[] = [];
    const nSales = 6 + Math.floor(rnd() * 10) + (new Date(open).getDay() >= 5 ? 6 : 0);
    for (let k = 0; k < nSales; k++) {
      saleNo++;
      const at = new Date(open.getTime() + (k + 1) * ((10 * 3600 * 1000) / (nSales + 1))).toISOString();
      const saleId = uid();
      const nItems = 1 + Math.floor(rnd() * 3);
      const items: SaleItem[] = [];
      for (let j = 0; j < nItems; j++) {
        const idx = Math.floor(rnd() * skus.length);
        if (rnd() * 8 > popularity[idx]) continue;
        const s = skus[idx];
        if (items.some((x) => x.skuId === s.id)) continue;
        const p = await db.products.get(s.productId);
        const qty = s.unit === 'KG' ? Math.round((0.2 + rnd() * 0.5) * 1000) / 1000 : 1 + Math.floor(rnd() * 3);
        const cur = (await db.skus.get(s.id))!;
        const total = Math.round(s.priceCents * qty);
        items.push({ id: uid(), skuId: s.id, productId: s.productId, name: p!.name, variantName: s.variantName, internalCode: s.internalCode, categoryId: p!.categoryId, unitPriceCents: s.priceCents, unitCostCents: s.costCents, qty, discountCents: 0, totalCents: total, stockBefore: cur.stockQty, stockAfter: +(cur.stockQty - qty).toFixed(3), returnedQty: 0 });
        await addStock(s.id, -qty, at, operatorId, 'venda', `Venda nº ${saleNo} (demonstração)`, saleId);
      }
      if (!items.length) {
        saleNo--;
        continue;
      }
      const total = items.reduce((a, i) => a + i.totalCents, 0);
      const r = rnd();
      const m = methods[r < 0.35 ? 0 : r < 0.65 ? 1 : r < 0.8 ? 2 : 3];
      const fee = calcFee(schedules, m.usesAcquirer ? acq.id : '', m.kind, 1, total, at);
      const pay: Payment = { id: uid(), saleId, receivableId: '', sessionId: session.id, shareId: '', payerLabel: '', methodId: m.id, methodName: m.name, kind: m.kind, physicalCash: m.physicalCash, amountCents: total, tenderedCents: total, changeCents: 0, acquirerId: m.usesAcquirer ? acq.id : '', acquirerName: m.usesAcquirer ? acq.name : '', installments: 1, feeScheduleId: fee.scheduleId, feeBp: fee.feeBp, feeCents: fee.feeCents, netCents: fee.netCents, expectedSettlement: fee.expectedSettlement, actualNetCents: null, actualNote: '', status: 'ativo', createdAt: at, operatorId, feeRecalcLog: [] };
      await db.payments.add(pay);
      const mv: CashMovement = { id: uid(), sessionId: session.id, kind: 'venda', methodKind: m.kind, physicalCash: m.physicalCash, amountCents: total, reason: `Venda nº ${saleNo} – ${m.name} (demonstração)`, refType: 'venda', refId: saleId, operatorId, at };
      mvs.push(mv);
      const sale: Sale = { id: saleId, number: saleNo, sessionId: session.id, terminal: settings.terminalName, operatorId, customerId: '', status: 'concluida', items, shares: [], subtotalCents: total, discountCents: 0, totalCents: total, paidCents: total, fiadoCents: 0, changeCents: 0, negativeStock: false, notes: 'Demonstração', createdAt: at, completedAt: at, canceledAt: '', cancelReason: '', canceledBy: '' };
      await db.sales.add(sale);
    }
    const sum = summarizeCash(session, mvs);
    if (sum.expectedCents > 30000) {
      const w = sum.expectedCents - 20000;
      const close = new Date(open.getTime() + 9 * 3600 * 1000).toISOString();
      mvs.push({ id: uid(), sessionId: session.id, kind: 'sangria', methodKind: 'dinheiro', physicalCash: true, amountCents: -Math.floor(w / 2), reason: 'Sangria (demonstração)', refType: 'manual', refId: '', operatorId, at: close });
    }
    const final = summarizeCash(session, mvs);
    leave = Math.min(final.expectedCents, 10000);
    session.closing = { countedCents: final.expectedCents, denominations: {}, expectedCents: final.expectedCents, diffCents: 0, withdrawCents: final.expectedCents - leave, leaveCents: leave, notes: 'Demonstração', operatorId, closedAt: new Date(open.getTime() + 11 * 3600 * 1000).toISOString(), summary: {} };
    await db.cashSessions.add(session);
    await db.cashMovements.bulkAdd(mvs);
  }
  await db.meta.put({ key: 'counter.sale', value: saleNo });
}
