// Confirmação de documento de compra importado: cria/vincula produtos e dá entrada no estoque
// SOMENTE após confirmação. Cada ITEM de uma NF-e (chave de acesso) só entra uma vez: dá para importar
// a nota em partes (alguns itens agora, o restante depois), sem nunca duplicar o estoque de um item.
import { db, uid } from '../data/db';
import type { PurchaseDoc, PurchaseLine } from '../domain/types';
import { nowISO } from '../domain/dates';
import { formatBRL, roundCents } from '../domain/money';
import { audit, BusinessError } from './core';
import { applyStock, syncLinkedCosts } from './stock';
import { emptyFiscal, newProduct, newSku } from './products';
import { stockUnitCostCents, type ParsedPurchase } from '../domain/importers';

export interface ImportedState {
  docs: PurchaseDoc[];
  /** Números dos itens da nota que já deram entrada. */
  lineNos: Set<number>;
}

/** O que já foi importado desta NF-e (pode ter sido em várias vezes). */
export async function importedState(accessKey: string): Promise<ImportedState | undefined> {
  if (!accessKey) return undefined;
  const docs = (await db.purchases.where('accessKey').equals(accessKey).toArray()).sort((a, b) => a.importedAt.localeCompare(b.importedAt));
  if (!docs.length) return undefined;
  const lineNos = new Set<number>();
  for (const d of docs) for (const l of d.lines) if (l.action !== 'ignorar') lineNos.add(l.lineNo);
  return { docs, lineNos };
}

export interface DuplicateHint {
  skuId: string;
  label: string;
  reason: 'codigo_barras' | 'codigo_fornecedor' | 'descricao';
}

export async function suggestMatches(line: PurchaseLine, supplierId: string): Promise<DuplicateHint[]> {
  const hints: DuplicateHint[] = [];
  const add = async (skuId: string, reason: DuplicateHint['reason']) => {
    if (hints.some((h) => h.skuId === skuId)) return;
    const s = await db.skus.get(skuId);
    const p = s ? await db.products.get(s.productId) : undefined;
    if (s && p) hints.push({ skuId, label: p.name + (s.variantName ? ` – ${s.variantName}` : ''), reason });
  };
  for (const code of [line.barcodeUnit, line.barcode]) if (code) for (const s of await db.skus.where('barcodes').equals(code).toArray()) await add(s.id, 'codigo_barras');
  if (line.supplierCode) for (const s of await db.skus.where('internalCode').equals(line.supplierCode).toArray()) await add(s.id, 'codigo_fornecedor');
  const words = line.description.toLowerCase().split(/\s+/).filter((w) => w.length > 3).slice(0, 3);
  if (words.length) {
    const prods = await db.products.filter((p) => words.every((w) => p.name.toLowerCase().includes(w)) && (!supplierId || !p.supplierId || p.supplierId === supplierId)).limit(5).toArray();
    for (const p of prods) for (const s of await db.skus.where('productId').equals(p.id).toArray()) await add(s.id, 'descricao');
  }
  return hints;
}

export async function confirmPurchase(operatorId: string, parsed: ParsedPurchase, lines: PurchaseLine[], fileName: string, defaultMarginBp: number) {
  if (!lines.some((l) => l.action !== 'ignorar')) throw new BusinessError('Nenhuma linha selecionada para importar.');
  for (const l of lines) {
    if (l.action === 'vincular' && !l.skuId) throw new BusinessError(`Linha ${l.lineNo}: selecione o produto a vincular.`);
    if (l.action !== 'ignorar' && !(l.qty > 0 && l.conversion > 0)) throw new BusinessError(`Linha ${l.lineNo}: quantidade/conversão inválida.`);
  }
  return db.transaction('rw', [db.purchases, db.suppliers, db.products, db.skus, db.stockMovements, db.priceHistory, db.audit], async () => {
    const prev = await importedState(parsed.accessKey);
    if (prev) {
      const again = lines.filter((l) => l.action !== 'ignorar' && prev.lineNos.has(l.lineNo));
      if (again.length)
        throw new BusinessError(`${again.length === 1 ? 'O item' : 'Os itens'} ${again.map((l) => l.lineNo).join(', ')} desta NF-e já ${again.length === 1 ? 'foi importado' : 'foram importados'}. O estoque não será duplicado; importe só os itens que faltam.`);
    }
    const now = nowISO();
    let supplierId = '';
    if (parsed.supplierCnpj || parsed.supplierName) {
      const existing = parsed.supplierCnpj ? await db.suppliers.where('cnpj').equals(parsed.supplierCnpj).first() : undefined;
      if (existing) supplierId = existing.id;
      else {
        supplierId = uid();
        await db.suppliers.add({ id: supplierId, name: parsed.supplierName || 'Fornecedor', cnpj: parsed.supplierCnpj, phone: '', notes: 'Criado pela importação de NF-e', createdAt: now });
      }
    }
    const docId = uid();
    const ref = parsed.accessKey ? `NF-e ${parsed.number}/${parsed.series} chave ${parsed.accessKey}` : `Importação ${fileName}`;
    const finalLines: PurchaseLine[] = [];
    for (const l of lines) {
      if (l.action === 'ignorar') {
        finalLines.push(l);
        continue;
      }
      const stockQty = +(l.qty * l.conversion).toFixed(3);
      // Custo por unidade de estoque já com impostos e despesas da linha (ST, IPI, frete...).
      const unitCost = stockUnitCostCents(l);
      let skuId = l.skuId;
      const fiscalFromDoc = {
        ...emptyFiscal(),
        ncm: l.ncm,
        cest: l.cest,
        origem: l.origem,
        cstCsosn: '',
        cfopCompraRef: l.cfop,
        source: 'nfe_compra' as const,
        sourceRef: ref,
        updatedAt: now,
        review: 'pendente' as const,
        observacoes: l.cstCsosn ? `CST/CSOSN no documento do fornecedor: ${l.cstCsosn} (refere-se à operação do fornecedor; revisar para a venda).` : '',
      };
      // Com caixa (conversão > 1), o código de barras do produto é o da UNIDADE: o da caixa venderia
      // uma unidade ao bipar a caixa.
      const skuBarcode = l.conversion > 1 ? (l.barcodeUnit ?? (l.conversionFromDoc ? '' : l.barcode)) : l.barcode;
      if (l.action === 'criar') {
        const stockUnit = l.conversion > 1 ? 'UN' : l.unit || 'UN';
        const packNote = l.conversion > 1 ? ` · compra em ${l.unit} com ${l.conversion}${l.barcode && l.barcode !== skuBarcode ? ` (EAN da embalagem ${l.barcode})` : ''}` : '';
        const p = { ...newProduct(), name: l.description, unit: stockUnit, supplierId, notes: `Criado a partir de ${ref}${packNote}` };
        const s = { ...newSku(p.id), internalCode: l.supplierCode ? `F-${l.supplierCode}` : '', barcodes: skuBarcode ? [skuBarcode] : [], costCents: unitCost, priceCents: Math.ceil(unitCost / (1 - defaultMarginBp / 10000)), unit: stockUnit, fiscal: fiscalFromDoc };
        if (s.internalCode && (await db.skus.where('internalCode').equals(s.internalCode).count())) s.internalCode = '';
        if (skuBarcode && (await db.skus.where('barcodes').equals(skuBarcode).count())) s.barcodes = [];
        await db.products.add(p);
        await db.skus.add(s);
        await db.priceHistory.add({ id: uid(), skuId: s.id, at: now, operatorId, oldCostCents: 0, newCostCents: unitCost, oldPriceCents: 0, newPriceCents: s.priceCents, reason: `Cadastro via importação (${ref}) – preço sugerido p/ margem desejada, revisar` });
        skuId = s.id;
      } else {
        const s = await db.skus.get(skuId);
        if (!s) throw new BusinessError(`Linha ${l.lineNo}: produto vinculado não existe.`);
        // Se a linha foi ligada à variação "por unidade", o custo vai para o maço (custo × unidades por maço).
        const costSku = s.stockLink ? await db.skus.get(s.stockLink.skuId) : s;
        const costValue = s.stockLink ? Math.round(unitCost * s.stockLink.perPack) : unitCost;
        if (costSku && costSku.costCents !== costValue) {
          await db.priceHistory.add({ id: uid(), skuId: costSku.id, at: now, operatorId, oldCostCents: costSku.costCents, newCostCents: costValue, oldPriceCents: costSku.priceCents, newPriceCents: costSku.priceCents, reason: `Custo atualizado pela importação (${ref})` });
          await db.skus.update(costSku.id, { costCents: costValue });
          await syncLinkedCosts([costSku.id]);
        }
        const conflicts = (s.fiscal.ncm && l.ncm && s.fiscal.ncm !== l.ncm) || (s.fiscal.cest && l.cest && s.fiscal.cest !== l.cest);
        if (conflicts) {
          await db.skus.update(s.id, { fiscal: { ...s.fiscal, review: 'conflito', observacoes: `${s.fiscal.observacoes}\nConflito com ${ref}: NCM ${l.ncm} CEST ${l.cest}`.trim() } });
        } else if (!s.fiscal.ncm && l.ncm) {
          await db.skus.update(s.id, { fiscal: { ...fiscalFromDoc, cfopVenda: s.fiscal.cfopVenda, cstCsosn: s.fiscal.cstCsosn } });
        }
        if (skuBarcode && !s.barcodes.includes(skuBarcode) && !(await db.skus.where('barcodes').equals(skuBarcode).count())) {
          await db.skus.update(s.id, { barcodes: [...s.barcodes, skuBarcode] });
        }
      }
      await applyStock({ skuId, type: 'entrada', qty: stockQty, reason: `Entrada ${ref} – linha ${l.lineNo}`, refType: 'compra', refId: docId, operatorId, unitCostCents: unitCost, at: now });
      finalLines.push({ ...l, skuId });
    }
    const doc: PurchaseDoc = {
      id: docId,
      source: parsed.source,
      accessKey: parsed.accessKey,
      number: parsed.number,
      series: parsed.series,
      issueDate: parsed.issueDate,
      supplierId,
      supplierName: parsed.supplierName,
      supplierCnpj: parsed.supplierCnpj,
      totalCents: parsed.totalCents,
      fileName,
      lines: finalLines,
      status: 'confirmado',
      importedAt: now,
      operatorId,
      ...(prev ? { complementOf: prev.docs[0].id } : {}),
    };
    await db.purchases.add(doc);
    await audit(operatorId, 'compra.importar', 'purchase', docId, `Importado ${ref}: ${finalLines.filter((l) => l.action !== 'ignorar').length} linha(s), total ${formatBRL(parsed.totalCents)}`);
    return doc;
  });
}
