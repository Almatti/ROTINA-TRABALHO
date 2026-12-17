// Cadastro de produtos, variações (SKUs), imagens, categorias e fornecedores.
import { db, uid } from '../data/db';
import type { Category, FiscalData, ImageAsset, Product, Sku, Supplier } from '../domain/types';
import { nowISO } from '../domain/dates';
import { audit, BusinessError } from './core';
import { linkedCost, syncLinkedCosts } from './stock';

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

export function emptyFiscal(): FiscalData {
  return {
    ncm: '',
    cest: '',
    origem: '',
    cfopVenda: '',
    cstCsosn: '',
    cfopCompraRef: '',
    observacoes: '',
    source: 'manual',
    sourceRef: '',
    consultedAt: '',
    updatedAt: '',
    review: 'pendente',
    reviewedBy: '',
  };
}

export function newProduct(): Product {
  const t = nowISO();
  return { id: uid(), name: '', description: '', categoryId: '', brand: '', unit: 'UN', supplierId: '', imageId: '', notes: '', active: true, hasVariants: false, createdAt: t, updatedAt: t };
}

export function newSku(productId: string, variantName = ''): Sku {
  const t = nowISO();
  return {
    id: uid(),
    productId,
    variantName,
    internalCode: '',
    barcodes: [],
    imageId: '',
    costCents: 0,
    priceCents: 0,
    unit: 'UN',
    packQty: 1,
    fiscal: emptyFiscal(),
    stockQty: 0,
    minStock: 0,
    active: true,
    createdAt: t,
    updatedAt: t,
  };
}

/** Reduz/normaliza a imagem (máx. 800px) para economizar espaço local. */
export async function prepareImage(file: File): Promise<Blob> {
  if (!IMAGE_TYPES.includes(file.type)) throw new BusinessError('Formato de imagem não suportado. Use JPG, PNG, WEBP ou GIF.');
  if (file.size > MAX_IMAGE_BYTES * 4) throw new BusinessError('Imagem muito grande (máximo 12 MB antes da compressão).');
  if (file.type === 'image/gif' || typeof createImageBitmap === 'undefined') {
    if (file.size > MAX_IMAGE_BYTES) throw new BusinessError('Imagem muito grande (máximo 3 MB).');
    return file;
  }
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob: Blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao processar imagem'))), 'image/webp', 0.85));
  if (blob.size > MAX_IMAGE_BYTES) throw new BusinessError('Imagem muito grande mesmo após compressão.');
  return blob;
}

export async function storeImage(blob: Blob): Promise<string> {
  const img: ImageAsset = { id: uid(), blob, mime: blob.type || 'image/webp', size: blob.size, origin: 'upload local', createdAt: nowISO() };
  await db.images.add(img);
  return img.id;
}

export interface SaveProductInput {
  product: Product;
  skus: Sku[];
  removedImageIds?: string[];
  priceReason?: string;
}

/** Valida códigos duplicados entre SKUs diferentes. */
async function validateCodes(skus: Sku[]) {
  const seen = new Map<string, string>();
  for (const s of skus) {
    for (const code of [s.internalCode, ...s.barcodes].filter(Boolean)) {
      const k = code.trim();
      if (seen.has(k) && seen.get(k) !== s.id) throw new BusinessError(`Código "${k}" repetido em duas variações.`);
      seen.set(k, s.id);
      const others = await db.skus.where('barcodes').equals(k).toArray();
      const others2 = await db.skus.where('internalCode').equals(k).toArray();
      const conflict = [...others, ...others2].find((o) => o.id !== s.id);
      if (conflict) {
        const p = await db.products.get(conflict.productId);
        throw new BusinessError(`Código "${k}" já pertence a "${p?.name ?? 'outro produto'}${conflict.variantName ? ' – ' + conflict.variantName : ''}".`);
      }
    }
  }
}

/** Regras da venda por unidade (variação ligada ao estoque de um maço). */
async function validateStockLinks(skus: Sku[]) {
  for (const s of skus) {
    if (!s.stockLink?.skuId) continue;
    const name = s.variantName || 'unidade';
    const per = s.stockLink.perPack;
    if (!Number.isInteger(per) || per < 2) throw new BusinessError(`"${name}": informe quantas unidades vêm em cada maço/pacote (2 ou mais).`);
    if (s.stockLink.skuId === s.id) throw new BusinessError(`"${name}": a variação não pode baixar o próprio estoque.`);
    const parent = skus.find((x) => x.id === s.stockLink!.skuId) ?? (await db.skus.get(s.stockLink.skuId));
    if (!parent) throw new BusinessError(`"${name}": o maço escolhido não existe.`);
    if (parent.stockLink) throw new BusinessError(`"${name}": escolha um maço que tenha estoque próprio (não outra variação por unidade).`);
    if (s.unit === 'KG' || parent.unit === 'KG') throw new BusinessError(`"${name}": venda por unidade não se aplica a produtos vendidos por KG.`);
  }
}

export async function saveProduct(operatorId: string, input: SaveProductInput) {
  const { product, skus } = input;
  if (!product.name.trim()) throw new BusinessError('Informe o nome do produto.');
  if (!skus.length) throw new BusinessError('O produto precisa de pelo menos uma variação/SKU.');
  for (const s of skus) {
    if (s.priceCents < 0 || s.costCents < 0) throw new BusinessError('Preço e custo não podem ser negativos.');
    if (product.hasVariants && !s.variantName.trim()) throw new BusinessError('Dê um nome para cada variação (ex.: sabor, tamanho).');
  }
  await validateCodes(skus);
  await validateStockLinks(skus);
  const t = nowISO();
  await db.transaction('rw', [db.products, db.skus, db.priceHistory, db.audit, db.images], async () => {
    const existing = await db.products.get(product.id);
    await db.products.put({ ...product, name: product.name.trim(), hasVariants: skus.length > 1 || product.hasVariants, updatedAt: t });
    for (const s of skus) {
      const prev = await db.skus.get(s.id);
      // O saldo de estoque só muda via movimentação; preserva o saldo atual ao editar.
      const link = s.stockLink?.skuId ? { skuId: s.stockLink.skuId, perPack: Math.round(s.stockLink.perPack) } : null;
      const parent = link ? skus.find((x) => x.id === link.skuId) ?? (await db.skus.get(link.skuId)) : undefined;
      const stockQty = link ? 0 : prev ? prev.stockQty : 0;
      if (link && parent) s.costCents = linkedCost(parent.costCents, link.perPack);
      await db.skus.put({ ...s, stockLink: link, productId: product.id, stockQty, barcodes: s.barcodes.map((b) => b.trim()).filter(Boolean), updatedAt: t });
      if (prev && (prev.costCents !== s.costCents || prev.priceCents !== s.priceCents)) {
        await db.priceHistory.add({ id: uid(), skuId: s.id, at: t, operatorId, oldCostCents: prev.costCents, newCostCents: s.costCents, oldPriceCents: prev.priceCents, newPriceCents: s.priceCents, reason: input.priceReason || 'Edição do cadastro' });
      } else if (!prev) {
        await db.priceHistory.add({ id: uid(), skuId: s.id, at: t, operatorId, oldCostCents: 0, newCostCents: s.costCents, oldPriceCents: 0, newPriceCents: s.priceCents, reason: 'Cadastro inicial' });
      }
    }
    await syncLinkedCosts(skus.filter((s) => !s.stockLink).map((s) => s.id));
    for (const id of input.removedImageIds ?? []) if (id) await db.images.delete(id);
    await audit(operatorId, existing ? 'produto.editar' : 'produto.criar', 'product', product.id, `${existing ? 'Editado' : 'Cadastrado'}: ${product.name}`, { skus: skus.map((s) => ({ id: s.id, variant: s.variantName, price: s.priceCents, cost: s.costCents })) });
  });
}

export async function setSkuActive(operatorId: string, skuId: string, active: boolean) {
  await db.transaction('rw', db.skus, db.audit, async () => {
    await db.skus.update(skuId, { active, updatedAt: nowISO() });
    await audit(operatorId, active ? 'sku.ativar' : 'sku.desativar', 'sku', skuId, active ? 'Variação ativada' : 'Variação desativada');
  });
}

export async function setProductActive(operatorId: string, productId: string, active: boolean) {
  await db.transaction('rw', db.products, db.skus, db.audit, async () => {
    await db.products.update(productId, { active, updatedAt: nowISO() });
    await audit(operatorId, active ? 'produto.ativar' : 'produto.desativar', 'product', productId, active ? 'Produto ativado' : 'Produto desativado');
  });
}

/** Altera somente custo/preço (usado pela tela de Precificação), registrando histórico. */
export async function updatePrice(operatorId: string, skuId: string, costCents: number, priceCents: number, reason: string) {
  if (costCents < 0 || priceCents < 0) throw new BusinessError('Valores inválidos.');
  await db.transaction('rw', db.skus, db.priceHistory, db.audit, async () => {
    const s = await db.skus.get(skuId);
    if (!s) throw new BusinessError('SKU não encontrado.');
    if (s.costCents === costCents && s.priceCents === priceCents) return;
    const t = nowISO();
    if (s.stockLink) costCents = s.costCents; // custo da unidade vem do maço
    await db.skus.update(skuId, { costCents, priceCents, updatedAt: t });
    await syncLinkedCosts([skuId]);
    await db.priceHistory.add({ id: uid(), skuId, at: t, operatorId, oldCostCents: s.costCents, newCostCents: costCents, oldPriceCents: s.priceCents, newPriceCents: priceCents, reason: reason || 'Precificação' });
    await audit(operatorId, 'preco.alterar', 'sku', skuId, `Preço/custo alterado`, { from: [s.costCents, s.priceCents], to: [costCents, priceCents] });
  });
}

// ----- Busca -----
export interface SkuView {
  sku: Sku;
  product: Product;
  label: string;
}

export async function findByExactCode(code: string): Promise<SkuView[]> {
  const c = code.trim();
  if (!c) return [];
  const a = await db.skus.where('barcodes').equals(c).toArray();
  const b = await db.skus.where('internalCode').equals(c).toArray();
  const uniq = new Map([...a, ...b].map((s) => [s.id, s]));
  const out: SkuView[] = [];
  for (const s of uniq.values()) {
    const p = await db.products.get(s.productId);
    if (p) out.push({ sku: s, product: p, label: p.name + (s.variantName ? ` – ${s.variantName}` : '') });
  }
  return out;
}

export function normalizeText(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// ----- Categorias / fornecedores -----
export async function saveCategory(operatorId: string, name: string, id?: string) {
  const n = name.trim();
  if (!n) throw new BusinessError('Informe o nome da categoria.');
  const cat: Category = { id: id ?? uid(), name: n, createdAt: nowISO() };
  await db.transaction('rw', db.categories, db.audit, async () => {
    await db.categories.put(cat);
    await audit(operatorId, 'categoria.salvar', 'category', cat.id, `Categoria: ${n}`);
  });
  return cat;
}

export async function saveSupplier(operatorId: string, s: Partial<Supplier> & { name: string }) {
  if (!s.name.trim()) throw new BusinessError('Informe o nome do fornecedor.');
  const row: Supplier = { id: s.id ?? uid(), name: s.name.trim(), cnpj: s.cnpj ?? '', phone: s.phone ?? '', notes: s.notes ?? '', createdAt: s.createdAt ?? nowISO() };
  await db.transaction('rw', db.suppliers, db.audit, async () => {
    await db.suppliers.put(row);
    await audit(operatorId, 'fornecedor.salvar', 'supplier', row.id, `Fornecedor: ${row.name}`);
  });
  return row;
}

/**
 * Salva um item vendido como avulso no cadastro, para uso futuro (escolha explícita da usuária).
 * Não movimenta estoque e não altera a venda já feita. Dados fiscais ficam pendentes de revisão.
 */
export async function saveAvulsoAsProduct(operatorId: string, input: { name: string; priceCents: number }) {
  const name = input.name.trim();
  if (!name) throw new BusinessError('Informe a descrição do produto.');
  const p = { ...newProduct(), name, notes: 'Criado a partir de venda avulsa no PDV. Revise categoria, custo e dados fiscais.' };
  const s = { ...newSku(p.id), priceCents: input.priceCents };
  await saveProduct(operatorId, { product: p, skus: [s], removedImageIds: [], priceReason: 'Cadastro a partir de venda avulsa' });
  return { product: p, sku: s };
}
