// "Puxar dados fiscais": preenche NCM, CEST e origem de cada variação a partir das NF-e de compra
// (XML do fornecedor) — as já importadas no sistema e as que forem carregadas só para consulta.
//
// Regras (não inventar dado fiscal):
// - A ligação variação ↔ item da nota é feita SOMENTE por vínculo já feito na importação, código de barras
//   (GTIN) ou código do fornecedor — nunca pelo nome do produto. A escolha manual de um item da nota é
//   feita pela pessoa, na tela.
// - CFOP e CST/CSOSN da nota são da operação do FORNECEDOR: ficam só como referência. CFOP de venda e
//   CST/CSOSN da venda vêm dos padrões que a loja definir com o contador (Configurações → Fiscal), e só
//   preenchem campos vazios.
// - Tudo o que for puxado fica "pendente de revisão".
import { db } from '../data/db';
import type { FiscalData, PurchaseDoc, PurchaseLine, Sku, StoreSettings } from '../domain/types';
import type { ParsedPurchase } from '../domain/importers';
import { nowISO } from '../domain/dates';
import { audit, BusinessError } from './core';

export interface DocSource {
  key: string;
  label: string; // "NF-e 123/1 · Fornecedor · 05/11/2026"
  sourceRef: string; // "NF-e 123/1 chave ..."
  supplierId: string;
  supplierName: string;
  date: string;
  saved: boolean; // true = importada no sistema; false = carregada só para consulta
  lines: PurchaseLine[];
}

export type MatchReason = 'vinculo' | 'codigo_barras' | 'codigo_fornecedor' | 'escolha';
export const MATCH_LABEL: Record<MatchReason, string> = {
  vinculo: 'vinculado na importação',
  codigo_barras: 'mesmo código de barras',
  codigo_fornecedor: 'mesmo código do fornecedor',
  escolha: 'escolhido por você',
};

export interface FiscalCandidate {
  key: string; // docKey#lineNo
  docKey: string;
  docLabel: string;
  sourceRef: string;
  date: string;
  lineNo: number;
  description: string;
  ncm: string;
  cest: string;
  origem: string;
  cfopCompra: string;
  cstCsosnFornecedor: string;
  reason: MatchReason;
}

export interface FiscalDefaults {
  cfopVenda: string;
  cstCsosn: string;
}

export function defaultsFrom(settings: StoreSettings): FiscalDefaults {
  return { cfopVenda: settings.fiscal.cfopVendaPadrao ?? '', cstCsosn: settings.fiscal.cstCsosnPadrao ?? '' };
}

const fmtDate = (iso: string) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '');
const onlyDigits = (s: string) => (s || '').replace(/\D/g, '');

function describe(number: string, series: string, accessKey: string, supplierName: string, date: string) {
  const nf = number ? `NF-e ${number}${series ? '/' + series : ''}` : 'NF-e';
  return {
    label: [nf, supplierName, fmtDate(date)].filter(Boolean).join(' · '),
    sourceRef: `${nf}${accessKey ? ' chave ' + accessKey : ''}${supplierName ? ' – ' + supplierName : ''}`,
  };
}

/** Notas já importadas por XML ou PDF da consulta do Portal (CSV não traz origem/CST e não é documento fiscal). */
export async function savedDocSources(): Promise<DocSource[]> {
  const docs: PurchaseDoc[] = await db.purchases.toArray();
  return docs
    .filter((d) => d.source === 'xml_nfe' || d.source === 'pdf_portal')
    .map((d) => {
      const date = d.issueDate || d.importedAt;
      return { key: `doc:${d.id}`, ...describe(d.number, d.series, d.accessKey, d.supplierName, date), supplierId: d.supplierId, supplierName: d.supplierName, date, saved: true, lines: d.lines };
    });
}

/** Nota carregada agora só para leitura (não dá entrada no estoque nem é gravada). */
export async function sourceFromParsed(p: ParsedPurchase, fileName: string): Promise<DocSource> {
  const sup = p.supplierCnpj ? await db.suppliers.where('cnpj').equals(p.supplierCnpj).first() : undefined;
  const date = p.issueDate;
  return {
    key: `file:${p.accessKey || fileName}`,
    ...describe(p.number, p.series, p.accessKey, p.supplierName, date),
    supplierId: sup?.id ?? '',
    supplierName: p.supplierName,
    date,
    saved: false,
    lines: p.lines.map((l) => ({ ...l, skuId: '' })),
  };
}

export function candidateFrom(src: DocSource, l: PurchaseLine, reason: MatchReason): FiscalCandidate {
  return {
    key: `${src.key}#${l.lineNo}`,
    docKey: src.key,
    docLabel: src.label,
    sourceRef: src.sourceRef,
    date: src.date,
    lineNo: l.lineNo,
    description: l.description,
    ncm: onlyDigits(l.ncm),
    cest: onlyDigits(l.cest),
    origem: (l.origem || '').trim(),
    cfopCompra: onlyDigits(l.cfop),
    cstCsosnFornecedor: (l.cstCsosn || '').trim(),
    reason,
  };
}

/**
 * Itens de nota que correspondem a esta variação (vínculo, código de barras ou código do fornecedor).
 * Mais recentes primeiro; itens sem NCM são ignorados.
 */
export function matchSku(sku: Pick<Sku, 'id' | 'barcodes' | 'internalCode'>, productSupplierId: string, sources: DocSource[]): FiscalCandidate[] {
  const codes = new Set(sku.barcodes.map(onlyDigits).filter(Boolean));
  const internal = (sku.internalCode || '').trim();
  const out: FiscalCandidate[] = [];
  for (const src of sources) {
    for (const l of src.lines) {
      if (!onlyDigits(l.ncm)) continue;
      let reason: MatchReason | null = null;
      if (l.skuId && l.skuId === sku.id) reason = 'vinculo';
      else if ((l.barcode && codes.has(onlyDigits(l.barcode))) || (l.barcodeUnit && codes.has(onlyDigits(l.barcodeUnit)))) reason = 'codigo_barras';
      else if (l.supplierCode && internal && (internal === `F-${l.supplierCode}` || internal === l.supplierCode)) {
        // Código do fornecedor só vale para o mesmo fornecedor (códigos se repetem entre fornecedores).
        const sameSupplier = !productSupplierId || !src.supplierId || productSupplierId === src.supplierId;
        if (sameSupplier) reason = 'codigo_fornecedor';
      }
      if (reason) out.push(candidateFrom(src, l, reason));
    }
  }
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

/** Os candidatos discordam entre si em NCM, CEST ou origem? */
export function hasDisagreement(cands: FiscalCandidate[]): boolean {
  return new Set(cands.map((c) => `${c.ncm}|${c.cest}|${c.origem}`)).size > 1;
}

/** Dados fiscais resultantes de aplicar um item de nota a uma variação. */
export function fiscalFromCandidate(cur: FiscalData, c: FiscalCandidate, defaults: FiscalDefaults, conflictNote = ''): FiscalData {
  const notes = [
    c.cstCsosnFornecedor && `CST/CSOSN na nota do fornecedor: ${c.cstCsosnFornecedor} (operação do fornecedor; conferir para a venda).`,
    conflictNote,
  ].filter(Boolean) as string[];
  const keep = (cur.observacoes || '').split('\n').filter((l) => l && !l.startsWith('CST/CSOSN na nota do fornecedor:') && !l.startsWith('Notas divergentes:'));
  const now = nowISO();
  return {
    ...cur,
    ncm: c.ncm,
    cest: c.cest,
    origem: c.origem,
    cfopCompraRef: c.cfopCompra,
    cfopVenda: cur.cfopVenda || onlyDigits(defaults.cfopVenda),
    cstCsosn: cur.cstCsosn || defaults.cstCsosn.trim(),
    observacoes: [...keep, ...notes].join('\n'),
    source: 'nfe_compra',
    sourceRef: `${c.sourceRef} – item ${c.lineNo}: ${c.description}`,
    consultedAt: now,
    updatedAt: now,
    review: 'pendente',
    reviewedBy: '',
  };
}

export function conflictNoteFor(cands: FiscalCandidate[]): string {
  if (!hasDisagreement(cands)) return '';
  const uniq = new Map<string, FiscalCandidate>();
  for (const c of cands) uniq.set(`${c.ncm}|${c.cest}|${c.origem}`, c);
  return `Notas divergentes: ${[...uniq.values()].map((c) => `${c.docLabel} → NCM ${c.ncm}${c.cest ? ' CEST ' + c.cest : ''}${c.origem ? ' origem ' + c.origem : ''}`).join('; ')}`;
}

// ---------- Em lote (lista de produtos) ----------
export type PlanStatus = 'preencher' | 'divergente' | 'ja_tem' | 'sem_nota';
export interface PlanRow {
  skuId: string;
  productId: string;
  label: string;
  current: FiscalData;
  candidates: FiscalCandidate[];
  status: PlanStatus;
}

export async function planBulkPull(extra: DocSource[]): Promise<PlanRow[]> {
  const sources = [...(await savedDocSources()), ...extra];
  const products = new Map((await db.products.toArray()).map((p) => [p.id, p]));
  const skus = await db.skus.toArray();
  const rows: PlanRow[] = [];
  for (const s of skus) {
    const p = products.get(s.productId);
    if (!p) continue;
    const candidates = matchSku(s, p.supplierId, sources);
    const status: PlanStatus = !candidates.length ? 'sem_nota' : s.fiscal.ncm ? 'ja_tem' : hasDisagreement(candidates) ? 'divergente' : 'preencher';
    rows.push({ skuId: s.id, productId: p.id, label: p.name + (s.variantName ? ` – ${s.variantName}` : ''), current: s.fiscal, candidates, status });
  }
  const order: Record<PlanStatus, number> = { divergente: 0, preencher: 1, ja_tem: 2, sem_nota: 3 };
  return rows.sort((a, b) => order[a.status] - order[b.status] || a.label.localeCompare(b.label));
}

export async function applyBulkPull(operatorId: string, picks: { skuId: string; candidate: FiscalCandidate; all: FiscalCandidate[] }[], defaults: FiscalDefaults): Promise<number> {
  if (!picks.length) throw new BusinessError('Nenhuma variação selecionada.');
  return db.transaction('rw', db.skus, db.audit, async () => {
    let n = 0;
    for (const { skuId, candidate, all } of picks) {
      const s = await db.skus.get(skuId);
      if (!s) continue;
      await db.skus.update(skuId, { fiscal: fiscalFromCandidate(s.fiscal, candidate, defaults, conflictNoteFor(all)), updatedAt: nowISO() });
      n++;
    }
    await audit(operatorId, 'fiscal.puxar', 'sku', '', `Dados fiscais puxados de NF-e de compra para ${n} variação(ões) — pendentes de revisão`);
    return n;
  });
}
