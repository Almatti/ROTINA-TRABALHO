import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { initialize } from '../data/seed';
import { applyProductImport, planProductImport, summarizeCheck } from './productImport';
import type { SheetData } from '../domain/xlsx';

let adminId = '';
let n = 0;
beforeEach(async () => {
  useTestDb('pdv-imp-' + n++);
  adminId = await initialize({ storeName: 'Teste', adminName: 'Admin', pin: '', demo: false, demoHistory: false });
});

const sheets: SheetData[] = [
  {
    name: 'Produtos',
    rows: [
      ['Nome', 'Código', 'Código de barras', 'Marca', 'Categoria', 'Subcategoria', 'Tipo de embalagem', 'Volume/Peso', 'Unidade base', 'Unidade de venda', 'Preço de venda', 'Custo atual', 'Estoque atual', 'Tem variações', 'Nº de variações', 'Embalagens', 'Ativo'],
      ['Refri Teste ', '010', '', 'Marca X', 'Bebidas', '', '', '', 'un', 'UN', '5', '0', '0', 'Sim', '2', '', 'Sim'],
      ['Biscoito Teste', '020', '7890000000017', '', 'Mercearia', '', '', '200g', 'un', 'UN', '4.5', '2.999', '-3', 'Não', '0', '', 'Sim'],
    ],
  },
  {
    name: 'Variações',
    rows: [
      ['Produto', 'Nome da variação', 'Código', 'Código de barras', 'Versão/sabor', 'Volume', 'Unidade do volume', 'Recipiente', 'Retornabilidade', 'Preço de venda', 'Custo atual', 'Estoque atual', 'Estoque mínimo', 'Embalagens', 'Ativo'],
      ['Refri Teste', 'Lata', '010A', '7890000000024', '', '', '', '', '', '4.5', '3', '12', '2', 'Fardo x12.0', 'Sim'],
      ['Refri Teste', 'Lata Zero', '010A', '7890000000024', '', '', '', '', '', '9.199999999999999', '3', '-4', '0', '', 'Sim'],
      ['Outro Teste', 'Unico', '', '', '', '', '', '', '', '2', '1', '1', '0', '', 'Sim'],
    ],
  },
];

describe('importação de planilha de produtos', () => {
  it('cria produtos, variações e saldo inicial, sem duplicar códigos', async () => {
    const plan = await planProductImport(sheets);
    expect(plan.products.map((p) => p.name)).toEqual(['Refri Teste', 'Biscoito Teste', 'Outro Teste']);
    expect(plan.warnings.some((w) => w.includes('010A'))).toBe(true);
    expect(plan.warnings.some((w) => w.includes('Outro Teste'))).toBe(true);
    const res = await applyProductImport(adminId, plan, 'positivos');
    expect(res).toEqual({ products: 3, skus: 4, stockMoves: 2 });
    const skus = await db.skus.toArray();
    const lata = skus.find((s) => s.variantName === 'Lata')!;
    const zero = skus.find((s) => s.variantName === 'Lata Zero')!;
    expect(lata.barcodes).toEqual(['7890000000024']);
    expect(lata.stockQty).toBe(12);
    expect(lata.minStock).toBe(2);
    expect(zero.internalCode).toBe('');
    expect(zero.barcodes).toEqual([]);
    expect(zero.priceCents).toBe(920);
    expect(zero.stockQty).toBe(0); // negativo não entra no modo "positivos"
    const bisc = skus.find((s) => s.internalCode === '020')!;
    expect(bisc.costCents).toBe(300);
    expect(bisc.fiscal.ncm).toBe('');
    expect((await db.categories.toArray()).map((c) => c.name).sort()).toEqual(['Bebidas', 'Mercearia']);
    // Segunda importação não duplica.
    const again = await planProductImport(sheets);
    expect(again.products.every((p) => p.exists)).toBe(true);
    expect((await applyProductImport(adminId, again, 'positivos')).products).toBe(0);
  });

  it('confere a planilha com o cadastro e adiciona variações que faltam', async () => {
    await applyProductImport(adminId, await planProductImport(sheets), 'positivos');
    let c = summarizeCheck(await planProductImport(sheets));
    expect(c).toMatchObject({ productsFound: 3, productsMissing: 0, skusFound: 4, skusTotal: 4, missingSkus: 0 });
    expect(c.diffs).toEqual([]);
    expect(c.codeNotes.length).toBe(2); // 010A e o código de barras repetidos ficaram na "Lata"
    expect(c.stockDiffs.length).toBe(2); // negativos começaram em 0
    const lata = (await db.skus.toArray()).find((s) => s.variantName === 'Lata')!;
    await db.skus.update(lata.id, { priceCents: 499 });
    const zero = (await db.skus.toArray()).find((s) => s.variantName === 'Lata Zero')!;
    await db.skus.delete(zero.id);
    const plan = await planProductImport(sheets);
    c = summarizeCheck(plan);
    expect(c.missingSkus).toBe(1);
    expect(c.diffs.some((d) => d.includes('preço cadastrado R$ 4,99'))).toBe(true);
    const r = await applyProductImport(adminId, plan, 'positivos');
    expect(r).toMatchObject({ products: 0, skus: 1 });
    expect((await db.skus.toArray()).some((s) => s.variantName === 'Lata Zero')).toBe(true);
    expect(summarizeCheck(await planProductImport(sheets)).missingSkus).toBe(0);
  });
});
