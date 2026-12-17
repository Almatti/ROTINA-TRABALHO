// Importação de produtos e variações a partir de planilha (.xlsx), no formato
// "Produtos" + "Variações" (uma linha por produto e uma por variação).
// Não inventa nada: dados fiscais não existem na planilha e ficam pendentes.
import { db } from '../data/db';
import type { Product, Sku } from '../domain/types';
import type { SheetData } from '../domain/xlsx';
import { applyStock } from './stock';
import { audit } from './core';
import { newProduct, newSku, normalizeText, saveCategory, saveProduct } from './products';

export type StockMode = 'positivos' | 'todos' | 'nenhum';

export interface PlannedSku {
  variantName: string;
  internalCode: string;
  barcode: string;
  priceCents: number;
  costCents: number;
  stock: number;
  minStock: number;
  active: boolean;
}
export interface PlannedProduct {
  name: string;
  brand: string;
  category: string;
  notes: string;
  active: boolean;
  hasVariants: boolean;
  skus: PlannedSku[];
  /** Já existe um produto com este nome no sistema: não será importado de novo. */
  exists: boolean;
  /** Produto existente: variações da planilha que não estão cadastradas (serão adicionadas). */
  missing: PlannedSku[];
  /** Produto existente: diferenças entre o cadastro e a planilha (só informa; nada é alterado). */
  diffs: string[];
  /** Produto existente: códigos repetidos na planilha que ficaram em outra variação (esperado). */
  codeNotes: string[];
  /** Produto existente: saldo diferente da planilha (normal depois de vendas/entradas). */
  stockDiffs: string[];
}
export interface ImportPlan {
  products: PlannedProduct[];
  warnings: string[];
}

const key = (s: string) => normalizeText(s).replace(/\s+/g, ' ').trim();
const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const cents = (s: string | undefined) => {
  const n = Number(String(s ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
};
const num = (s: string | undefined) => {
  const n = Number(String(s ?? '').replace(',', '.'));
  return Number.isFinite(n) ? +n.toFixed(3) : 0;
};
const yes = (s: string | undefined) => !/^(n|nao|não|false|0)$/i.test(clean(s));
const digits = (s: string | undefined) => clean(s).replace(/\D/g, '');
const fmt = (c: number) => (c / 100).toFixed(2).replace('.', ',');

function table(sheet: SheetData | undefined) {
  if (!sheet || !sheet.rows.length) return null;
  const head = (sheet.rows[0] ?? []).map(key);
  const col = (...names: string[]) => {
    for (const n of names) {
      const i = head.indexOf(key(n));
      if (i >= 0) return i;
    }
    return -1;
  };
  const rows = sheet.rows.slice(1).filter((r) => r && r.some((c) => clean(c)));
  return { col, rows };
}

/** Monta o plano de importação (sem gravar nada). */
export async function planProductImport(sheets: SheetData[]): Promise<ImportPlan> {
  const warnings: string[] = [];
  const pSheet = sheets.find((s) => key(s.name).startsWith('produto')) ?? sheets[0];
  const vSheet = sheets.find((s) => key(s.name).startsWith('varia'));
  const P = table(pSheet);
  if (!P || P.col('nome') < 0) throw new Error('Não achei a aba "Produtos" com a coluna "Nome".');
  const V = table(vSheet);

  const dbProducts = await db.products.toArray();
  const dbSkus = await db.skus.toArray();
  const existingId = new Map(dbProducts.map((p) => [key(p.name), p.id]));
  const existingNames = new Set(existingId.keys());
  const usedCodes = new Set<string>();
  const codeOwner = new Map<string, Sku>();
  for (const s of dbSkus)
    for (const c of [s.internalCode, ...s.barcodes])
      if (c) {
        usedCodes.add(c.trim());
        codeOwner.set(c.trim(), s);
      }

  const byName = new Map<string, PlannedProduct & { code: string; row: string[] }>();
  const order: string[] = [];
  const c = {
    nome: P.col('nome'), codigo: P.col('código', 'codigo'), ean: P.col('código de barras', 'codigo de barras', 'ean'),
    marca: P.col('marca'), cat: P.col('categoria'), sub: P.col('subcategoria'), emb: P.col('embalagens'),
    volume: P.col('volume/peso'), preco: P.col('preço de venda', 'preco de venda', 'preço'), custo: P.col('custo atual', 'custo'),
    estoque: P.col('estoque atual', 'estoque'), ativo: P.col('ativo'),
  };
  for (const r of P.rows) {
    const name = clean(r[c.nome]);
    if (!name) continue;
    const k = key(name);
    if (byName.has(k)) {
      warnings.push(`Produto "${name}" aparece duas vezes na aba Produtos; usei a primeira linha.`);
      continue;
    }
    const notes: string[] = [];
    const code = clean(r[c.codigo]);
    if (clean(r[c.emb])) notes.push(`Embalagens (planilha): ${clean(r[c.emb])}`);
    if (clean(r[c.volume])) notes.push(`Volume/peso: ${clean(r[c.volume])}`);
    byName.set(k, {
      name, code, row: r,
      brand: clean(r[c.marca]),
      category: clean(r[c.sub]) && clean(r[c.cat]) ? clean(r[c.cat]) : clean(r[c.cat]),
      notes: notes.join('\n'),
      active: c.ativo < 0 || yes(r[c.ativo]),
      hasVariants: false,
      skus: [],
      exists: existingNames.has(k),
      missing: [],
      diffs: [],
      codeNotes: [],
      stockDiffs: [],
    });
    order.push(k);
  }

  if (V) {
    const v = {
      prod: V.col('produto'), nome: V.col('nome da variação', 'nome da variacao', 'variação'), codigo: V.col('código', 'codigo'),
      ean: V.col('código de barras', 'codigo de barras'), preco: V.col('preço de venda', 'preco de venda'), custo: V.col('custo atual', 'custo'),
      estoque: V.col('estoque atual', 'estoque'), min: V.col('estoque mínimo', 'estoque minimo'), emb: V.col('embalagens'), ativo: V.col('ativo'),
    };
    for (const r of V.rows) {
      const pname = clean(r[v.prod]);
      if (!pname) continue;
      const k = key(pname);
      let prod = byName.get(k);
      if (!prod) {
        warnings.push(`A variação "${clean(r[v.nome])}" é do produto "${pname}", que não está na aba Produtos; o produto foi criado só com o nome.`);
        prod = { name: pname, code: '', row: [], brand: '', category: '', notes: '', active: true, hasVariants: false, skus: [], exists: existingNames.has(k), missing: [], diffs: [], codeNotes: [], stockDiffs: [] };
        byName.set(k, prod);
        order.push(k);
      }
      let vname = clean(r[v.nome]) || pname;
      let n = 2;
      while (prod.skus.some((s) => key(s.variantName) === key(vname))) vname = `${clean(r[v.nome]) || pname} (${n++})`;
      prod.hasVariants = true;
      prod.skus.push({
        variantName: vname,
        internalCode: clean(r[v.codigo]),
        barcode: digits(r[v.ean]),
        priceCents: cents(r[v.preco]),
        costCents: cents(r[v.custo]),
        stock: num(r[v.estoque]),
        minStock: Math.max(0, num(r[v.min])),
        active: v.ativo < 0 || yes(r[v.ativo]),
      });
      const emb = clean(r[v.emb]);
      if (emb) prod.notes = [prod.notes, `${vname} – embalagens (planilha): ${emb}`].filter(Boolean).join('\n');
    }
  }

  // Produtos sem variações: uma única variação com os dados da própria linha.
  for (const k of order) {
    const p = byName.get(k)!;
    if (p.skus.length) {
      if (p.code) p.notes = [`Código do produto (planilha): ${p.code}`, p.notes].filter(Boolean).join('\n');
      continue;
    }
    const r = p.row;
    p.skus.push({
      variantName: '',
      internalCode: p.code,
      barcode: digits(r[c.ean]),
      priceCents: cents(r[c.preco]),
      costCents: cents(r[c.custo]),
      stock: num(r[c.estoque]),
      minStock: 0,
      active: true,
    });
  }

  // Conferência dos produtos que já estão cadastrados.
  const productName = new Map(dbProducts.map((p) => [p.id, p.name]));
  const skuLabel = (s: Sku) => (productName.get(s.productId) ?? '?') + (s.variantName ? ` – ${s.variantName}` : '');
  for (const k of order) {
    const p = byName.get(k)!;
    if (!p.exists) continue;
    const pid = existingId.get(k)!;
    const mine = dbSkus.filter((s) => s.productId === pid);
    const byVar = new Map(mine.map((s) => [key(s.variantName), s]));
    for (const ps of p.skus) {
      const label = p.name + (ps.variantName ? ` – ${ps.variantName}` : '');
      const d = byVar.get(key(ps.variantName)) ?? (p.skus.length === 1 && mine.length === 1 ? mine[0] : undefined);
      if (!d) {
        p.missing.push(ps);
        continue;
      }
      if (d.priceCents !== ps.priceCents) p.diffs.push(`${label}: preço cadastrado R$ ${fmt(d.priceCents)}, planilha R$ ${fmt(ps.priceCents)}`);
      if (d.costCents !== ps.costCents) p.diffs.push(`${label}: custo cadastrado R$ ${fmt(d.costCents)}, planilha R$ ${fmt(ps.costCents)}`);
      for (const [code, has, what] of [[ps.internalCode, d.internalCode === ps.internalCode, 'código'], [ps.barcode, d.barcodes.includes(ps.barcode), 'código de barras']] as const) {
        if (!code || has) continue;
        const owner = codeOwner.get(code);
        if (owner && owner.id !== d.id) p.codeNotes.push(`${label}: ${what} "${code}" da planilha está em "${skuLabel(owner)}" (código repetido na planilha)`);
        else p.diffs.push(`${label}: ${what} "${code}" da planilha não está no cadastro`);
      }
      if (d.minStock !== ps.minStock) p.diffs.push(`${label}: estoque mínimo cadastrado ${d.minStock}, planilha ${ps.minStock}`);
      if (d.stockQty !== ps.stock) p.stockDiffs.push(`${label}: saldo atual ${d.stockQty}, planilha ${ps.stock}`);
    }
    if (p.missing.length && mine.length === 1 && !mine[0].variantName) {
      p.diffs.push(`${p.name}: está cadastrado sem variações, mas a planilha tem ${p.skus.length}; ajuste no cadastro do produto.`);
      p.missing = [];
    }
  }

  // Códigos repetidos (na planilha ou já usados no sistema) ficam só na primeira variação.
  for (const k of order) {
    const p = byName.get(k)!;
    for (const s of p.exists ? p.missing : p.skus) {
      const label = p.name + (s.variantName ? ` – ${s.variantName}` : '');
      if (s.barcode && s.barcode.length < 8) {
        warnings.push(`${label}: código de barras "${s.barcode}" curto demais; foi deixado em branco.`);
        s.barcode = '';
      }
      for (const field of ['internalCode', 'barcode'] as const) {
        const code = s[field];
        if (!code) continue;
        if (usedCodes.has(code)) {
          warnings.push(`${label}: ${field === 'barcode' ? 'código de barras' : 'código'} "${code}" repetido; foi deixado em branco nesta variação.`);
          s[field] = '';
        } else usedCodes.add(code);
      }
      if (s.costCents > 0 && s.priceCents > 0 && s.costCents > s.priceCents)
        warnings.push(`${label}: custo R$ ${fmt(s.costCents)} maior que o preço R$ ${fmt(s.priceCents)} — confira.`);
    }
  }

  const products = order.map((k) => {
    const { code: _c, row: _r, ...p } = byName.get(k)!;
    void _c;
    void _r;
    return p;
  });
  const skipped = products.filter((p) => p.exists);
  if (skipped.length) warnings.unshift(`${skipped.length} produto(s) já estão cadastrados com o mesmo nome: não são importados de novo (só as variações que faltarem).`);
  return { products, warnings };
}

export interface ImportResult {
  products: number;
  skus: number;
  stockMoves: number;
}

export function summarizeCheck(plan: ImportPlan) {
  const existing = plan.products.filter((p) => p.exists);
  const skusTotal = plan.products.reduce((a, p) => a + p.skus.length, 0);
  const skusFound = existing.reduce((a, p) => a + p.skus.length - p.missing.length, 0);
  const missingSkus = existing.reduce((a, p) => a + p.missing.length, 0);
  return {
    productsTotal: plan.products.length,
    productsFound: existing.length,
    productsMissing: plan.products.length - existing.length,
    skusTotal,
    skusFound,
    missingSkus,
    diffs: existing.flatMap((p) => p.diffs),
    codeNotes: existing.flatMap((p) => p.codeNotes),
    stockDiffs: existing.flatMap((p) => p.stockDiffs),
  };
}

/** Grava o plano: cria categorias, produtos, variações e (opcionalmente) o saldo inicial. */
export async function applyProductImport(operatorId: string, plan: ImportPlan, stockMode: StockMode, onProgress?: (done: number, total: number) => void): Promise<ImportResult> {
  const todo = plan.products.filter((p) => !p.exists);
  const cats = new Map((await db.categories.toArray()).map((c) => [key(c.name), c.id]));
  let skus = 0;
  let stockMoves = 0;
  let done = 0;
  for (const p of todo) {
    let categoryId = '';
    if (p.category) {
      categoryId = cats.get(key(p.category)) ?? '';
      if (!categoryId) {
        categoryId = (await saveCategory(operatorId, p.category)).id;
        cats.set(key(p.category), categoryId);
      }
    }
    const product: Product = { ...newProduct(), name: p.name, brand: p.brand, categoryId, notes: p.notes, active: p.active, hasVariants: p.hasVariants };
    const list: Sku[] = p.skus.map((s) => ({
      ...newSku(product.id, s.variantName),
      internalCode: s.internalCode,
      barcodes: s.barcode ? [s.barcode] : [],
      priceCents: s.priceCents,
      costCents: s.costCents,
      minStock: s.minStock,
      active: s.active,
    }));
    await saveProduct(operatorId, { product, skus: list, priceReason: 'Importação de planilha' });
    skus += list.length;
    const moves = list
      .map((sku, i) => ({ sku, qty: p.skus[i].stock }))
      .filter(({ qty }) => qty !== 0 && (stockMode === 'todos' || (stockMode === 'positivos' && qty > 0)));
    if (moves.length) {
      await db.transaction('rw', db.skus, db.stockMovements, async () => {
        for (const { sku, qty } of moves) await applyStock({ skuId: sku.id, type: 'ajuste', qty, reason: 'Saldo inicial (importação de planilha)', refType: 'importacao', operatorId });
      });
      stockMoves += moves.length;
    }
    onProgress?.(++done, todo.length);
  }
  for (const p of plan.products.filter((x) => x.exists && x.missing.length)) {
    const prod = (await db.products.toArray()).find((x) => key(x.name) === key(p.name));
    if (!prod) continue;
    const current = await db.skus.where('productId').equals(prod.id).toArray();
    const added: Sku[] = p.missing.map((s) => ({
      ...newSku(prod.id, s.variantName),
      internalCode: s.internalCode,
      barcodes: s.barcode ? [s.barcode] : [],
      priceCents: s.priceCents,
      costCents: s.costCents,
      minStock: s.minStock,
      active: s.active,
    }));
    await saveProduct(operatorId, { product: { ...prod, hasVariants: true }, skus: [...current, ...added], priceReason: 'Importação de planilha' });
    skus += added.length;
    const moves = added.map((sku, i) => ({ sku, qty: p.missing[i].stock })).filter(({ qty }) => qty !== 0 && (stockMode === 'todos' || (stockMode === 'positivos' && qty > 0)));
    if (moves.length) {
      await db.transaction('rw', db.skus, db.stockMovements, async () => {
        for (const { sku, qty } of moves) await applyStock({ skuId: sku.id, type: 'ajuste', qty, reason: 'Saldo inicial (importação de planilha)', refType: 'importacao', operatorId });
      });
      stockMoves += moves.length;
    }
  }
  await audit(operatorId, 'produto.importar_planilha', 'product', '', `Planilha importada: ${todo.length} produto(s), ${skus} variação(ões)`, { stockMode, stockMoves });
  return { products: todo.length, skus, stockMoves };
}
