import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { initialize } from '../data/seed';
import type { ParsedPurchase } from '../domain/importers';
import type { PurchaseLine } from '../domain/types';
import { confirmPurchase, importedState } from './purchases';

const line = (lineNo: number, desc: string): PurchaseLine => ({
  lineNo, supplierCode: 'S' + lineNo, barcode: '', description: desc, ncm: '', cest: '', cfop: '', origem: '', cstCsosn: '',
  unit: 'UN', qty: 2, unitCostCents: 100, totalCents: 200, conversion: 1, action: 'criar', skuId: '',
});
const parsed: ParsedPurchase = { source: 'xml_nfe', accessKey: '35000000000000000000550010000000011000000010', number: '1', series: '1', issueDate: '', supplierName: 'Forn Teste', supplierCnpj: '', totalCents: 600, lines: [line(1, 'Item A'), line(2, 'Item B'), line(3, 'Item C')], warnings: [] };

describe('nota importada em partes', () => {
  it('importa alguns itens, depois só os que faltam, sem duplicar estoque', async () => {
    useTestDb('pdv-partial-' + Date.now());
    const op = await initialize({ storeName: 'T', adminName: 'A', pin: '', demo: false, demoHistory: false });
    const first = parsed.lines.map((l) => (l.lineNo === 3 ? { ...l, action: 'ignorar' as const } : l));
    await confirmPurchase(op, parsed, first, 'n.xml', 4000);
    const st = await importedState(parsed.accessKey);
    expect([...st!.lineNos].sort()).toEqual([1, 2]);
    // Repetir um item já importado é recusado.
    await expect(confirmPurchase(op, parsed, parsed.lines, 'n.xml', 4000)).rejects.toThrow(/1, 2 desta NF-e já foram importados/);
    // Só o que falta: entra.
    const rest = parsed.lines.map((l) => (l.lineNo === 3 ? l : { ...l, action: 'ignorar' as const }));
    const doc = await confirmPurchase(op, parsed, rest, 'n.xml', 4000);
    expect(doc.complementOf).toBe(st!.docs[0].id);
    expect((await importedState(parsed.accessKey))!.lineNos.size).toBe(3);
    expect(await db.products.count()).toBe(3);
    expect((await db.skus.toArray()).map((s) => s.stockQty)).toEqual([2, 2, 2]);
    await expect(confirmPurchase(op, parsed, rest, 'n.xml', 4000)).rejects.toThrow(/item 3 desta NF-e já foi importado/);
  });
});
