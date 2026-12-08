import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { conversionFromDoc, extrasTotal, stockUnitCostCents, withExtras, withPackInfo, type ParsedPurchase } from './importers';
import { brNum, parsePortalPages, validAccessKey } from './nfePortalPdf';
import type { PdfTextItem, PdfTextPage } from './pdfText';
import { db, useTestDb } from '../data/db';
import { initialize } from '../data/seed';
import { confirmPurchase } from '../services/purchases';

// Chave fictícia com dígito verificador válido.
const KEY = (() => {
  const base = '3526101111111100019955001000000123100000001';
  let sum = 0;
  let w = 2;
  for (let i = base.length - 1; i >= 0; i--) {
    sum += Number(base[i]) * w;
    w = w === 9 ? 2 : w + 1;
  }
  const r = sum % 11;
  return base + (r < 2 ? 0 : 11 - r);
})();

describe('embalagem: conversão pela nota', () => {
  it('sugere unidades por caixa só quando a nota informa', () => {
    expect(conversionFromDoc('CX', 2, 'GR', 18)).toBe(9);
    expect(conversionFromDoc('CX', 1, 'CX', 1)).toBe(1);
    expect(conversionFromDoc('CX', 2, 'UN', 5)).toBe(1); // não inteiro
    expect(conversionFromDoc('UN', 3, '', 0)).toBe(1);
  });

  it('nota em caixa: conversão e GTIN da unidade; ao criar, custo por unidade e código da unidade', async () => {
    const base = { lineNo: 1, supplierCode: 'A1', barcode: '17894900704218', description: 'REFRI 2L CX 9', ncm: '22021000', cest: '', cfop: '5401', origem: '0', cstCsosn: '10', unit: 'CX', qty: 1, unitCostCents: 5050, totalCents: 5050, conversion: 1, action: 'criar' as const, skuId: '' };
    const line = withPackInfo(base, '17894900704218', '7894900704211', 'GR', 9);
    expect(line).toMatchObject({ conversion: 9, conversionFromDoc: 9, barcodeUnit: '7894900704211', unitTrib: 'GR' });
    const parsed: ParsedPurchase = { source: 'xml_nfe', accessKey: KEY, number: '9', series: '1', issueDate: '', supplierName: 'Forn', supplierCnpj: '11111111000191', totalCents: 5050, lines: [line], warnings: [] };
    useTestDb('pdv-pack-' + Date.now());
    const op = await initialize({ storeName: 'T', adminName: 'A', pin: '', demo: false, demoHistory: false });
    await confirmPurchase(op, parsed, parsed.lines, 'n.xml', 4000);
    const sku = (await db.skus.toArray())[0];
    expect(sku.costCents).toBe(561); // 50,50 ÷ 9
    expect(sku.barcodes).toEqual(['7894900704211']); // bipar a garrafa, não a caixa
    expect(sku.stockQty).toBe(9);
    expect(sku.unit).toBe('UN');
  });
});

describe('impostos e despesas no custo', () => {
  it('soma ST, FCP-ST, IPI, frete, seguro e outras; desconto reduz', () => {
    expect(extrasTotal({ icmsSt: 2124, fcpSt: 10, ipi: 125, frete: 50, seguro: 5, outras: 6, desconto: 20 })).toBe(2300);
    // Nota real de exemplo: 2 CX de 12 a R$ 31,955 + ST 21,24 + IPI 1,25 → R$ 3,60 por unidade
    const l = { qty: 2, conversion: 12, unitCostCents: 3196, extraCents: 2249 };
    expect(stockUnitCostCents(l)).toBe(360);
    expect(stockUnitCostCents({ ...l, extraCents: 0 })).toBe(266);
  });

  it('confirmar a compra grava o custo com impostos', async () => {
    const base = { lineNo: 1, supplierCode: 'B1', barcode: '', description: 'REFRI', ncm: '22021000', cest: '', cfop: '5401', origem: '0', cstCsosn: '10', unit: 'CX', qty: 1, unitCostCents: 5050, totalCents: 5050, conversion: 9, action: 'criar' as const, skuId: '' };
    const line = withExtras(base, { icmsSt: 468, fcpSt: 0, ipi: 98, frete: 0, seguro: 0, outras: 0, desconto: 0 });
    const parsed: ParsedPurchase = { source: 'pdf_portal', accessKey: '', number: '1', series: '1', issueDate: '', supplierName: 'F', supplierCnpj: '', totalCents: 5616, lines: [line], warnings: [] };
    useTestDb('pdv-tax-' + Date.now());
    const op = await initialize({ storeName: 'T', adminName: 'A', pin: '', demo: false, demoHistory: false });
    await confirmPurchase(op, parsed, parsed.lines, 'n.pdf', 4000);
    const sku = (await db.skus.toArray())[0];
    expect(sku.costCents).toBe(624); // (50,50 + 4,68 + 0,98) ÷ 9
    const mov = (await db.stockMovements.toArray())[0];
    expect(mov.unitCostCents).toBe(624);
  });
});

describe('PDF da consulta completa do Portal da NF-e', () => {
  // Monta "páginas" como o extrator devolve: rótulo e, logo abaixo e um pouco à direita, o valor.
  const page = (rows: [number, number, string][]): PdfTextPage => ({ width: 595, height: 842, items: rows.map(([x, top, text]): PdfTextItem => ({ page: 0, x, top, size: 8, text })) });
  const field = (x: number, top: number, label: string, value: string): [number, number, string][] => [[x, top, label], [x + 3.7, top + 15, value]];
  const build = (totalProd: string) =>
    page([
      ...field(57, 40, 'Chave de Acesso', KEY.replace(/(\d{4})/g, '$1 ')),
      [250, 70, 'Dados da NF-e'],
      ...field(57, 90, 'Série', '1'),
      ...field(100, 90, 'Número', '123'),
      ...field(160, 90, 'Data de Emissão', '28/10/2026 21:21:12-03:00'),
      ...field(400, 90, 'Valor Total da Nota Fiscal', '67,000'),
      [57, 120, 'Emitente'],
      ...field(57, 135, 'CNPJ', '11.111.111/0001-91'),
      ...field(180, 135, 'Nome / Razão Social', 'FORNECEDOR FICTICIO LTDA'),
      [250, 170, 'Situação Atual: AUTORIZADA (Ambiente de autorização: produção)'],
      [224, 200, 'Dados dos Produtos e Serviços'],
      [58, 220, 'Num.'], [84, 220, 'Descrição'], [355, 220, 'Qtd.'], [408, 220, 'Unidade'], [481, 220, 'Valor(R$)'],
      [77, 245, '1'], [96, 245, 'AGUA 500ML CX 12'], [363, 245, '2,0000'], [415, 245, 'CX'], [487, 245, '48,000'],
      ...field(60, 270, 'Código do Produto', 'X10'),
      ...field(180, 270, 'Código NCM', '22011000'),
      ...field(301, 270, 'Código CEST', ''),
      [421, 300, 'Código de Benefício Fiscal na'], [421, 309, 'UF'],
      ...field(180, 330, 'CFOP', '5102'),
      ...field(60, 360, 'Código EAN Comercial', '17890000000010'),
      ...field(60, 390, 'Código EAN Tributável', '7890000000013'),
      ...field(300, 390, 'Unidade Tributável', 'UN'),
      ...field(520, 390, 'Quantidade Tributável', '24,0000'),
      ...field(60, 420, 'Valor unitário de comercialização', '24,0000000000'),
      ...field(60, 450, 'Origem da Mercadoria', '0 - Nacional'),
      ...field(300, 450, 'Tributação do ICMS', '10 - Tributada e com cobrança do ICMS por ST'),
      ...field(380, 470, 'Valor do ICMS ST', '6,000'),
      ...field(380, 488, 'Valor IPI', '1,000'),
      [77, 500, '2'], [96, 500, 'COPO 200ML'], [363, 500, '1,0000'], [415, 500, 'PCT'], [487, 500, '12,000'],
      ...field(60, 525, 'Código do Produto', 'X20'),
      ...field(180, 525, 'Código NCM', '39241000'),
      ...field(60, 555, 'Valor unitário de comercialização', '12,0000000000'),
      ...field(60, 585, 'Origem da Mercadoria', '0 - Nacional'),
      [250, 640, 'Totais'],
      ...field(57, 660, 'Valor Total dos Produtos', totalProd),
    ]);

  it('lê cabeçalho, itens, fiscal e embalagem', () => {
    const p = parsePortalPages([build('60,000')]);
    expect(p).toMatchObject({ source: 'pdf_portal', accessKey: KEY, number: '123', series: '1', supplierCnpj: '11111111000191', supplierName: 'FORNECEDOR FICTICIO LTDA', totalCents: 6700 });
    expect(p.lines).toHaveLength(2);
    expect(p.lines[0]).toMatchObject({ description: 'AGUA 500ML CX 12', supplierCode: 'X10', ncm: '22011000', cest: '', cfop: '5102', origem: '0', cstCsosn: '10', extraCents: 700, qty: 2, unit: 'CX', unitCostCents: 2400, totalCents: 4800, conversion: 12, barcodeUnit: '7890000000013' });
    expect(p.lines[1]).toMatchObject({ description: 'COPO 200ML', ncm: '39241000', qty: 1, unit: 'PCT', totalCents: 1200, conversion: 1, extraCents: 0 });
    expect(p.warnings.some((w) => w.startsWith('ATENÇÃO') || /não fecham/.test(w))).toBe(false);
    // custo por unidade com impostos: (48,00 + ST 6,00 + IPI 1,00) ÷ 24 = 2,29
    expect(stockUnitCostCents(p.lines[0])).toBe(229);
  });

  it('avisa quando a soma dos itens não bate com o total de produtos', () => {
    const p = parsePortalPages([build('70,000')]);
    expect(p.warnings[0]).toMatch(/não bate/);
  });

  it('recusa PDF que não é a consulta do Portal', () => {
    expect(() => parsePortalPages([page([[50, 50, 'DANFE'], [50, 70, 'Documento auxiliar']])])).toThrow(/consulta completa/);
  });

  it('auxiliares', () => {
    expect(brNum('1.234,5600')).toBeCloseTo(1234.56);
    expect(validAccessKey(KEY)).toBe(true);
    expect(validAccessKey(KEY.slice(0, 43) + ((Number(KEY[43]) + 1) % 10))).toBe(false);
  });
});
