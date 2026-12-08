// Leitura de documentos de compra.
// 1) XML de NF-e (modelo 55) – leitura estruturada dos campos padrão do leiaute.
// 2) CSV – colunas: codigo;ean;descricao;unidade;quantidade;custo_unitario[;ncm;cest;cfop]
// 3) PDF da "consulta completa" do Portal da NF-e (texto digital, sem OCR) – ver nfePortalPdf.ts.
// PDF escaneado/DANFE de fornecedor não é lido (OCR erraria valores/códigos).
import type { PurchaseLine, PurchaseLineExtras } from './types';
import { parseBRL, roundCents } from './money';

export interface ParsedPurchase {
  source: 'xml_nfe' | 'pdf_portal' | 'csv';
  accessKey: string;
  number: string;
  series: string;
  issueDate: string;
  supplierName: string;
  supplierCnpj: string;
  totalCents: number;
  lines: PurchaseLine[];
  warnings: string[];
}

const txt = (el: Element | null | undefined, tag: string): string => {
  if (!el) return '';
  const found = el.getElementsByTagName(tag)[0] ?? el.getElementsByTagNameNS('*', tag)[0];
  return found?.textContent?.trim() ?? '';
};

const decToCents = (s: string): number => (s ? roundCents(Number(s) * 100) : 0);

const cleanEan = (s: string): string => {
  const v = (s || '').trim();
  return !v || /^SEM GTIN$/i.test(v) ? '' : v.replace(/\D/g, '');
};

/**
 * Quantas unidades de estoque vêm em cada unidade comercial da nota, quando a própria nota informa
 * (ex.: 1 CX comercial = 9 GR tributáveis → 9). Só sugere se a unidade tributável for diferente e a
 * divisão der um número inteiro maior que 1.
 */
export function conversionFromDoc(unit: string, qty: number, unitTrib: string, qtyTrib: number): number {
  if (!(qty > 0 && qtyTrib > 0) || !unitTrib || unitTrib.toUpperCase() === (unit || '').toUpperCase()) return 1;
  const r = qtyTrib / qty;
  return r > 1 && Math.abs(r - Math.round(r)) < 0.001 ? Math.round(r) : 1;
}

/** Completa a linha com a conversão da nota e escolhe o código de barras da UNIDADE quando houver caixa. */
export function withPackInfo(l: PurchaseLine, eanCom: string, eanTrib: string, unitTrib: string, qtyTrib: number): PurchaseLine {
  const conv = conversionFromDoc(l.unit, l.qty, unitTrib, qtyTrib);
  return {
    ...l,
    unitTrib: unitTrib.toUpperCase(),
    qtyTrib,
    conversion: conv,
    conversionFromDoc: conv > 1 ? conv : undefined,
    barcodeUnit: conv > 1 && eanTrib && eanTrib !== eanCom ? eanTrib : undefined,
  };
}

export const EXTRA_LABELS: Record<keyof PurchaseLineExtras, string> = { icmsSt: 'ICMS-ST', fcpSt: 'FCP-ST', ipi: 'IPI', frete: 'Frete', seguro: 'Seguro', outras: 'Outras despesas', desconto: 'Desconto' };

/** Soma o que é pago além do valor do produto (o desconto reduz). */
export function extrasTotal(e: PurchaseLineExtras): number {
  return e.icmsSt + e.fcpSt + e.ipi + e.frete + e.seguro + e.outras - e.desconto;
}

export function withExtras(l: PurchaseLine, e: PurchaseLineExtras): PurchaseLine {
  return { ...l, extras: e, extraCents: extrasTotal(e) };
}

/**
 * Custo por unidade de estoque: (valor do produto + impostos e despesas da linha) ÷ (quantidade × conversão).
 * Ex.: 2 CX × R$ 31,955 + ST R$ 21,24 + IPI R$ 1,25 = R$ 86,40 ÷ 24 un = R$ 3,60.
 */
export function stockUnitCostCents(l: Pick<PurchaseLine, 'qty' | 'conversion' | 'unitCostCents' | 'extraCents'> & { totalCents?: number }): number {
  const conv = l.conversion || 1;
  if (l.qty > 0) return roundCents((lineProductCents(l) + (l.extraCents ?? 0)) / (l.qty * conv));
  return roundCents(l.unitCostCents / conv);
}

/**
 * Valor dos produtos da linha. Usa o total exato da nota quando a diferença para quantidade × unitário
 * é só arredondamento (unitário da nota tem até 10 casas); se o usuário mudou unitário/quantidade, recalcula.
 */
export function lineProductCents(l: { qty: number; unitCostCents: number; totalCents?: number }): number {
  const calc = l.unitCostCents * l.qty;
  return l.totalCents != null && l.totalCents > 0 && Math.abs(calc - l.totalCents) <= Math.max(1, l.qty * 0.5) ? l.totalCents : roundCents(calc);
}

export function parseNFeXml(xml: string): ParsedPurchase {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Arquivo XML inválido ou corrompido.');
  const inf = doc.getElementsByTagName('infNFe')[0] ?? doc.getElementsByTagNameNS('*', 'infNFe')[0];
  if (!inf) throw new Error('Não é um XML de NF-e (tag infNFe não encontrada).');
  const warnings: string[] = [];
  const mod = txt(inf.getElementsByTagName('ide')[0], 'mod');
  if (mod && mod !== '55') warnings.push(`Modelo do documento é ${mod} (esperado 55 – NF-e).`);
  const accessKey = (inf.getAttribute('Id') || '').replace(/^NFe/, '') || txt(doc.documentElement, 'chNFe');
  if (!/^\d{44}$/.test(accessKey)) warnings.push('Chave de acesso não encontrada ou fora do padrão de 44 dígitos.');
  if (!doc.getElementsByTagName('protNFe').length) warnings.push('XML sem protocolo de autorização (protNFe). Confirme se a nota foi autorizada.');
  const ide = inf.getElementsByTagName('ide')[0];
  const emit = inf.getElementsByTagName('emit')[0];
  const total = inf.getElementsByTagName('ICMSTot')[0];
  const dets = Array.from(inf.getElementsByTagName('det'));
  const lines: PurchaseLine[] = dets.map((det, idx) => {
    const prod = det.getElementsByTagName('prod')[0];
    const imposto = det.getElementsByTagName('imposto')[0];
    const icms = imposto?.getElementsByTagName('ICMS')[0];
    const icmsGroup = icms?.firstElementChild ?? null;
    const qty = Number(txt(prod, 'qCom') || '0');
    const unitCost = decToCents(txt(prod, 'vUnCom'));
    const eanCom = cleanEan(txt(prod, 'cEAN'));
    const eanTrib = cleanEan(txt(prod, 'cEANTrib'));
    const ipi = imposto?.getElementsByTagName('IPITrib')[0];
    const extras: PurchaseLineExtras = {
      icmsSt: decToCents(txt(icmsGroup, 'vICMSST')),
      fcpSt: decToCents(txt(icmsGroup, 'vFCPST')),
      ipi: decToCents(txt(ipi, 'vIPI')),
      frete: decToCents(txt(prod, 'vFrete')),
      seguro: decToCents(txt(prod, 'vSeg')),
      outras: decToCents(txt(prod, 'vOutro')),
      desconto: decToCents(txt(prod, 'vDesc')),
    };
    return withExtras(withPackInfo({
      lineNo: Number(det.getAttribute('nItem') || idx + 1),
      supplierCode: txt(prod, 'cProd'),
      barcode: cleanEan(txt(prod, 'cEAN')) || cleanEan(txt(prod, 'cEANTrib')),
      description: txt(prod, 'xProd'),
      ncm: txt(prod, 'NCM'),
      cest: txt(prod, 'CEST'),
      cfop: txt(prod, 'CFOP'),
      origem: txt(icmsGroup, 'orig'),
      cstCsosn: txt(icmsGroup, 'CST') || txt(icmsGroup, 'CSOSN'),
      unit: txt(prod, 'uCom').toUpperCase(),
      qty,
      unitCostCents: unitCost,
      totalCents: decToCents(txt(prod, 'vProd')),
      conversion: 1,
      action: 'criar',
      skuId: '',
    }, eanCom, eanTrib, txt(prod, 'uTrib'), Number(txt(prod, 'qTrib') || '0')), extras);
  });
  if (!lines.length) throw new Error('Nenhum item (det) encontrado no XML.');
  const vNF = decToCents(txt(total, 'vNF'));
  const landed = lines.reduce((a, l) => a + l.totalCents + (l.extraCents ?? 0), 0);
  if (vNF && Math.abs(vNF - landed) > 1) warnings.push(`Produtos + impostos e despesas dos itens (${(landed / 100).toFixed(2)}) não fecham com o total da nota (${(vNF / 100).toFixed(2)}). Confira o custo.`);
  return {
    source: 'xml_nfe',
    accessKey,
    number: txt(ide, 'nNF'),
    series: txt(ide, 'serie'),
    issueDate: txt(ide, 'dhEmi') || txt(ide, 'dEmi'),
    supplierName: txt(emit, 'xNome'),
    supplierCnpj: txt(emit, 'CNPJ') || txt(emit, 'CPF'),
    totalCents: decToCents(txt(total, 'vNF')),
    lines,
    warnings,
  };
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === sep && !q) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '_');

export function parsePurchaseCsv(text: string): ParsedPurchase {
  const rows = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (rows.length < 2) throw new Error('CSV vazio ou sem linhas de itens.');
  const sep = rows[0].split(';').length >= rows[0].split(',').length ? ';' : ',';
  const head = splitCsvLine(rows[0], sep).map(norm);
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const iCode = col('codigo', 'cod', 'codigo_fornecedor', 'sku');
  const iEan = col('ean', 'gtin', 'codigo_barras', 'codigo_de_barras');
  const iDesc = col('descricao', 'produto', 'nome');
  const iUn = col('unidade', 'un', 'und');
  const iQty = col('quantidade', 'qtd', 'qtde');
  const iCost = col('custo_unitario', 'custo', 'valor_unitario', 'preco_custo');
  const iNcm = col('ncm');
  const iCest = col('cest');
  const iCfop = col('cfop');
  if (iDesc < 0 || iQty < 0 || iCost < 0) throw new Error('CSV precisa das colunas: descricao, quantidade e custo_unitario.');
  const warnings: string[] = [];
  const lines: PurchaseLine[] = rows.slice(1).map((r, idx) => {
    const c = splitCsvLine(r, sep);
    const qty = Number((c[iQty] || '0').replace(/\./g, '').replace(',', '.'));
    const cost = parseBRL(c[iCost] || '0') ?? 0;
    if (!Number.isFinite(qty) || qty <= 0) warnings.push(`Linha ${idx + 2}: quantidade inválida.`);
    return {
      lineNo: idx + 1,
      supplierCode: iCode >= 0 ? c[iCode] : '',
      barcode: iEan >= 0 ? cleanEan(c[iEan]) : '',
      description: c[iDesc] || '',
      ncm: iNcm >= 0 ? c[iNcm] : '',
      cest: iCest >= 0 ? c[iCest] : '',
      cfop: iCfop >= 0 ? c[iCfop] : '',
      origem: '',
      cstCsosn: '',
      unit: iUn >= 0 ? (c[iUn] || 'UN').toUpperCase() : 'UN',
      qty: Number.isFinite(qty) ? qty : 0,
      unitCostCents: cost,
      totalCents: roundCents(cost * (Number.isFinite(qty) ? qty : 0)),
      conversion: 1,
      action: 'criar',
      skuId: '',
    };
  });
  return { source: 'csv', accessKey: '', number: '', series: '', issueDate: '', supplierName: '', supplierCnpj: '', totalCents: lines.reduce((a, l) => a + l.totalCents, 0), lines, warnings };
}

export function validNcm(ncm: string): boolean {
  return /^\d{8}$/.test(ncm.replace(/\D/g, ''));
}
export function validCest(cest: string): boolean {
  return cest === '' || /^\d{7}$/.test(cest.replace(/\D/g, ''));
}
export function validGtin(code: string): boolean {
  const d = code.replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(d.length)) return false;
  const digits = d.split('').map(Number);
  const check = digits.pop()!;
  const s = digits.reverse().reduce((acc, n, i) => acc + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (s % 10)) % 10 === check;
}
