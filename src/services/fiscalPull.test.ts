import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, uid, useTestDb } from '../data/db';
import { initialize } from '../data/seed';
import { newProduct, newSku, saveProduct } from './products';
import { applyBulkPull, fiscalFromCandidate, matchSku, planBulkPull, type DocSource } from './fiscalPull';
import type { PurchaseLine } from '../domain/types';

let adminId = '';
let n = 0;

beforeEach(async () => {
  useTestDb('pdv-fiscal-' + n++);
  adminId = await initialize({ storeName: 'Teste', adminName: 'Admin', pin: '', demo: false, demoHistory: false });
});

const line = (p: Partial<PurchaseLine>): PurchaseLine => ({
  lineNo: 1, supplierCode: '', barcode: '', description: 'Item', ncm: '', cest: '', cfop: '6102', origem: '0', cstCsosn: '00',
  unit: 'UN', qty: 1, unitCostCents: 100, totalCents: 100, conversion: 1, action: 'criar', skuId: '', ...p,
});
const src = (lines: PurchaseLine[], extra: Partial<DocSource> = {}): DocSource => ({
  key: 'file:' + uid(), label: 'NF-e 1', sourceRef: 'NF-e 1 chave X', supplierId: '', supplierName: 'Fornecedor', date: '2026-11-01T10:00:00Z', saved: false, lines, ...extra,
});

describe('puxar dados fiscais', () => {
  it('liga por código de barras e código do fornecedor, nunca pelo nome', () => {
    const sku = { id: 's1', barcodes: ['7891000100103'], internalCode: 'F-ABC' };
    const doc = src([
      line({ lineNo: 1, barcode: '7891000100103', ncm: '2202.10.00', description: 'Outro nome qualquer' }),
      line({ lineNo: 2, supplierCode: 'ABC', ncm: '22021000' }),
      line({ lineNo: 3, description: 'Mesmo nome do produto', ncm: '99999999' }),
    ]);
    const m = matchSku(sku, '', [doc]);
    expect(m.map((c) => [c.lineNo, c.reason])).toEqual([[1, 'codigo_barras'], [2, 'codigo_fornecedor']]);
    expect(m[0].ncm).toBe('22021000');
  });

  it('código do fornecedor de outro fornecedor não vale', () => {
    const sku = { id: 's1', barcodes: [], internalCode: 'F-ABC' };
    const doc = src([line({ supplierCode: 'ABC', ncm: '22021000' })], { supplierId: 'forn-B' });
    expect(matchSku(sku, 'forn-A', [doc])).toHaveLength(0);
  });

  it('não copia CFOP/CST do fornecedor para a venda; usa o padrão da loja só em campo vazio', () => {
    const sku = newSku('p');
    const c = matchSku({ ...sku, barcodes: ['789'] }, '', [src([line({ barcode: '789', ncm: '22021000', cest: '0300700', cfop: '6102', cstCsosn: '10' })])])[0];
    const f = fiscalFromCandidate(sku.fiscal, c, { cfopVenda: '5102', cstCsosn: '102' });
    expect(f).toMatchObject({ ncm: '22021000', cest: '0300700', origem: '0', cfopCompraRef: '6102', cfopVenda: '5102', cstCsosn: '102', source: 'nfe_compra', review: 'pendente' });
    expect(f.observacoes).toContain('CST/CSOSN na nota do fornecedor: 10');
    const kept = fiscalFromCandidate({ ...sku.fiscal, cfopVenda: '5405', cstCsosn: '500' }, c, { cfopVenda: '5102', cstCsosn: '102' });
    expect([kept.cfopVenda, kept.cstCsosn]).toEqual(['5405', '500']);
  });

  it('em lote: preenche só quem corresponde, marca divergência e não mexe em quem já tem NCM', async () => {
    const p = { ...newProduct(), name: 'Suco', hasVariants: true };
    const a = { ...newSku(p.id), variantName: 'Uva', barcodes: ['111'] };
    const b = { ...newSku(p.id), variantName: 'Maçã', barcodes: ['222'] };
    const c = { ...newSku(p.id), variantName: 'Pera', barcodes: ['333'] };
    const d = { ...newSku(p.id), variantName: 'Manga', barcodes: ['444'], fiscal: { ...newSku('').fiscal, ncm: '20098990' } };
    await saveProduct(adminId, { product: p, skus: [a, b, c, d] });
    const docs = [
      src([line({ barcode: '111', ncm: '20096100' }), line({ lineNo: 2, barcode: '222', ncm: '20097900' }), line({ lineNo: 3, barcode: '444', ncm: '20098990' })], { date: '2026-10-01T00:00:00Z' }),
      src([line({ barcode: '222', ncm: '20097100' })], { date: '2026-11-01T00:00:00Z' }),
    ];
    const plan = await planBulkPull(docs);
    const by = Object.fromEntries(plan.map((r) => [r.label, r]));
    expect(by['Suco – Uva'].status).toBe('preencher');
    expect(by['Suco – Maçã'].status).toBe('divergente');
    expect(by['Suco – Maçã'].candidates[0].ncm).toBe('20097100'); // mais recente primeiro
    expect(by['Suco – Pera'].status).toBe('sem_nota');
    expect(by['Suco – Manga'].status).toBe('ja_tem');

    const picks = plan.filter((r) => r.status === 'preencher' || r.status === 'divergente').map((r) => ({ skuId: r.skuId, candidate: r.candidates[0], all: r.candidates }));
    expect(await applyBulkPull(adminId, picks, { cfopVenda: '', cstCsosn: '' })).toBe(2);
    expect((await db.skus.get(a.id))!.fiscal.ncm).toBe('20096100');
    const maca = (await db.skus.get(b.id))!.fiscal;
    expect(maca.ncm).toBe('20097100');
    expect(maca.observacoes).toContain('Notas divergentes');
    expect((await db.skus.get(c.id))!.fiscal.ncm).toBe('');
    expect(await db.audit.where('action').equals('fiscal.puxar').count()).toBe(1);
  });
});
