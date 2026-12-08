// Leitura do PDF da "consulta completa" do Portal Nacional da NF-e (www.nfe.fazenda.gov.br), salvo pelo
// navegador. Usa o TEXTO DIGITAL do PDF (sem OCR): cada valor é o que está logo abaixo do seu rótulo
// no layout oficial da consulta. Outros PDFs (DANFE de fornecedor, nota escaneada) não são aceitos.
import type { PurchaseLine } from './types';
import { withExtras, withPackInfo, type ParsedPurchase } from './importers';
import { extractPdfText, type PdfTextItem, type PdfTextPage } from './pdfText';
import { roundCents } from './money';

const NOISE = [/^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}$/, /^Portal da Nota Fiscal Eletrônica$/, /^https?:\/\//, /^\d+\/\d+$/];

interface Item extends PdfTextItem {
  idx: number;
  gy: number; // posição vertical contínua entre páginas
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
/** "1.234,5600" → 1234.56 */
export const brNum = (s: string): number => {
  const v = (s || '').replace(/[^\d,.-]/g, '');
  if (!v) return NaN;
  return Number(v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v);
};
const digits = (s: string) => (s || '').replace(/\D/g, '');

/** Dígito verificador (módulo 11) da chave de acesso de 44 dígitos. */
export function validAccessKey(key: string): boolean {
  if (!/^\d{44}$/.test(key)) return false;
  let sum = 0;
  let w = 2;
  for (let i = 42; i >= 0; i--) {
    sum += Number(key[i]) * w;
    w = w === 9 ? 2 : w + 1;
  }
  const r = sum % 11;
  const dv = r < 2 ? 0 : 11 - r;
  return dv === Number(key[43]);
}

/** Converte "28/10/2026 21:21:12-03:00" em ISO. */
const brDateTime = (s: string): string => {
  const m = /(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?\s*([+-]\d{2}:\d{2})?/.exec(s || '');
  if (!m) return '';
  const iso = `${m[3]}-${m[2]}-${m[1]}T${m[4] ?? '00'}:${m[5] ?? '00'}:${m[6] ?? '00'}${m[7] ?? '-03:00'}`;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toISOString();
};

export function parsePortalPages(pages: PdfTextPage[]): ParsedPurchase {
  const all = pages.flatMap((p) => p.items).map((i) => ({ ...i, text: norm(i.text) }));
  const text = all.map((i) => i.text).join('\n');
  if (!/Dados dos Produtos e Serviços/.test(text) || !/Chave de Acesso/.test(text)) {
    throw new Error('Este PDF não é a "consulta completa" do Portal da NF-e. Para PDF, use a consulta completa em www.nfe.fazenda.gov.br salva como PDF; ou importe o XML da nota.');
  }
  // Posição contínua: páginas empilhadas, sem cabeçalho/rodapé do navegador.
  let offset = 0;
  const items: Item[] = [];
  pages.forEach((p, pi) => {
    for (const it of p.items) {
      const t = norm(it.text);
      if (!t || NOISE.some((r) => r.test(t))) continue;
      items.push({ ...it, text: t, idx: 0, gy: offset + it.top });
    }
    offset += p.height;
    void pi;
  });
  items.sort((a, b) => a.gy - b.gy || a.x - b.x);
  items.forEach((it, i) => (it.idx = i));

  const findLabel = (label: string | RegExp, from = 0, to = items.length) => {
    for (let i = from; i < to; i++) {
      const t = items[i].text;
      if (typeof label === 'string' ? t === label : label.test(t)) return items[i];
    }
    return undefined;
  };
  // Valor = trecho logo abaixo do rótulo, levemente recuado (caixa do campo). Linha seguinte do próprio
  // rótulo (quebra de texto) fica na mesma coluna, sem recuo, e é ignorada.
  const valueBelow = (lab: Item | undefined, maxGap = 30): string => {
    if (!lab) return '';
    let best: Item | undefined;
    for (let i = lab.idx + 1; i < items.length; i++) {
      const it = items[i];
      const dy = it.gy - lab.gy;
      if (dy > maxGap + 90) break; // margem para quebra de página
      if (dy < 2) continue;
      const dx = it.x - lab.x;
      if (dx < 1.5 || dx > 8) continue;
      // Entre páginas há margem do navegador; aceita salto se o rótulo estava no fim da página.
      const crossesPage = it.page !== lab.page;
      if (!crossesPage && dy > maxGap) continue;
      if (crossesPage && pages[it.page] && it.top > 140) continue;
      best = it;
      break;
    }
    return best?.text ?? '';
  };
  const field = (label: string | RegExp, from = 0, to = items.length) => valueBelow(findLabel(label, from, to));

  const warnings: string[] = ['Lido do PDF da consulta do Portal da NF-e (texto digital do arquivo, sem OCR). Confira itens, quantidades e valores com a nota antes de confirmar.'];
  const situ = /Situação Atual:\s*([A-ZÇÃÕÁÉÍÓÚ ]+)/.exec(text);
  if (situ && !/AUTORIZADA/.test(situ[1])) warnings.unshift(`ATENÇÃO: a situação da NF-e no Portal é "${norm(situ[1])}". Não dê entrada de nota cancelada/denegada.`);
  if (!situ) warnings.push('Situação da NF-e (autorizada) não encontrada no PDF.');

  const accessKey = digits(field('Chave de Acesso'));
  if (!validAccessKey(accessKey)) warnings.push('Chave de acesso não encontrada ou com dígito verificador inválido.');
  const dadosNfe = findLabel('Dados da NF-e');
  const from = dadosNfe?.idx ?? 0;
  const number = digits(field('Número', from)) || digits(field('Número NF-e'));
  const series = digits(field('Série', from));
  const issueDate = brDateTime(field('Data de Emissão', from));
  const emit = findLabel('Emitente', from);
  const supplierCnpj = digits(field('CNPJ', emit?.idx ?? from)) || digits(field('CPF', emit?.idx ?? from));
  const supplierName = field('Nome / Razão Social', emit?.idx ?? from);
  const totalNf = brNum(field('Valor Total da Nota Fiscal'));

  // Itens
  const prodStart = findLabel('Dados dos Produtos e Serviços');
  const totStart = findLabel('Totais', prodStart?.idx ?? 0);
  const end = totStart?.idx ?? items.length;
  const hdrFrom = prodStart?.idx ?? 0;
  const colDesc = findLabel('Descrição', hdrFrom, end);
  const colQtd = findLabel('Qtd.', hdrFrom, end);
  const colUn = findLabel('Unidade', hdrFrom, end);
  const colVal = findLabel('Valor(R$)', hdrFrom, end);
  if (!colDesc || !colQtd || !colUn || !colVal) throw new Error('Não encontrei a tabela de produtos no PDF da consulta.');

  const starts: Item[] = [];
  for (let i = hdrFrom; i < end; i++) if (items[i].text === 'Código do Produto') starts.push(items[i]);
  if (!starts.length) throw new Error('Nenhum item encontrado no PDF da consulta.');

  const lines: PurchaseLine[] = [];
  starts.forEach((st, k) => {
    const blockEnd = k + 1 < starts.length ? starts[k + 1].idx : end;
    // Linha-resumo do item (Num, Descrição, Qtd, Unidade, Valor): a última linha antes do bloco.
    let rowIdx = -1;
    for (let i = st.idx - 1; i > hdrFrom; i--) {
      if (/^\d+$/.test(items[i].text) && items[i].x < colDesc.x && Number(items[i].text) === k + 1) {
        rowIdx = i;
        break;
      }
    }
    const row = rowIdx >= 0 ? items.filter((it) => Math.abs(it.gy - items[rowIdx].gy) < 2) : [];
    const cell = (minX: number, maxX: number) => row.filter((it) => it.x >= minX && it.x < maxX).map((it) => it.text).join(' ');
    const description = cell(colDesc.x - 4, colQtd.x - 25);
    const qty = brNum(cell(colQtd.x - 25, colUn.x - 4));
    const unit = cell(colUn.x - 4, colVal.x - 10).toUpperCase();
    const total = brNum(cell(colVal.x - 10, 10000));
    const f = (label: string | RegExp) => field(label, st.idx, blockEnd);
    const unitCostTxt = f('Valor unitário de comercialização');
    const unitCost = brNum(unitCostTxt);
    const icmsTrib = f('Tributação do ICMS');
    const csosn = f(/^Código de Situação da Operação/);
    const ean = digits(f('Código EAN Comercial'));
    const eanTrib = digits(f('Código EAN Tributável'));
    const lineNo = k + 1;
    if (rowIdx < 0 || !description) warnings.push(`Item ${lineNo}: não consegui ler a linha-resumo (descrição/quantidade). Confira.`);
    const qtyOk = qty > 0 ? qty : brNum(f('Quantidade Comercial'));
    const totalCents = roundCents((isNaN(total) ? 0 : total) * 100);
    const unitCostCents = !isNaN(unitCost) ? roundCents(unitCost * 100) : qtyOk > 0 ? roundCents(totalCents / qtyOk) : 0;
    if (qtyOk > 0 && unitCost > 0 && Math.abs(qtyOk * unitCost - total) > 0.05) warnings.push(`Item ${lineNo}: quantidade × valor unitário não bate com o total do item. Confira.`);
    const unitCom = unit || f('Unidade Comercial').toUpperCase();
    const cents = (label: string | RegExp) => {
      const v = brNum(f(label));
      return isNaN(v) ? 0 : roundCents(v * 100);
    };
    const extras = {
      icmsSt: cents('Valor do ICMS ST'),
      fcpSt: cents(/^Valor do FCP retido por Substituição/),
      ipi: cents('Valor IPI'),
      frete: cents('Valor Total do Frete'),
      seguro: cents('Valor do Seguro'),
      outras: cents('Outras Despesas Acessórias'),
      desconto: cents('Valor do Desconto'),
    };
    lines.push(withExtras(withPackInfo({
      lineNo,
      supplierCode: f('Código do Produto'),
      barcode: (ean && ean.length >= 8 ? ean : '') || (eanTrib && eanTrib.length >= 8 ? eanTrib : ''),
      description: description || `Item ${lineNo}`,
      ncm: digits(f('Código NCM')),
      cest: digits(f('Código CEST')),
      cfop: digits(f('CFOP')),
      origem: (/^(\d)/.exec(f('Origem da Mercadoria')) ?? [])[1] ?? '',
      cstCsosn: (/^(\d{2,3})\b/.exec(csosn || icmsTrib) ?? [])[1] ?? '',
      unit: unitCom,
      qty: qtyOk > 0 ? qtyOk : 0,
      unitCostCents,
      totalCents,
      conversion: 1,
      action: 'criar',
      skuId: '',
    }, ean, eanTrib, f('Unidade Tributável'), brNum(f('Quantidade Tributável')) || 0), extras));
  });

  const totProd = brNum(field('Valor Total dos Produtos', totStart?.idx ?? 0));
  const sum = lines.reduce((a, l) => a + l.totalCents, 0);
  if (!isNaN(totProd)) {
    if (Math.abs(roundCents(totProd * 100) - sum) > 1) warnings.unshift(`ATENÇÃO: a soma dos itens lidos (${(sum / 100).toFixed(2)}) não bate com o "Valor Total dos Produtos" da nota (${totProd.toFixed(2)}). Não confirme sem conferir.`);
  } else warnings.push('"Valor Total dos Produtos" não encontrado para conferência.');
  const landed = lines.reduce((a, l) => a + l.totalCents + (l.extraCents ?? 0), 0);
  if (!isNaN(totalNf) && Math.abs(roundCents(totalNf * 100) - landed) > 1) {
    warnings.push(`Produtos + impostos e despesas lidos dos itens (${(landed / 100).toFixed(2)}) não fecham com o total da nota (${totalNf.toFixed(2)}). Confira o custo de cada item.`);
  }

  return {
    source: 'pdf_portal',
    accessKey,
    number,
    series,
    issueDate,
    supplierName,
    supplierCnpj,
    totalCents: isNaN(totalNf) ? sum : roundCents(totalNf * 100),
    lines,
    warnings,
  };
}

export async function parsePortalPdf(data: ArrayBuffer | Uint8Array): Promise<ParsedPurchase> {
  const pages = await extractPdfText(data);
  if (!pages.length) {
    throw new Error('Este PDF não tem texto digital (parece imagem escaneada ou está protegido). O sistema não usa OCR porque pode errar valores e códigos. Use o XML da NF-e ou a consulta completa do Portal da NF-e salva como PDF.');
  }
  return parsePortalPages(pages);
}
