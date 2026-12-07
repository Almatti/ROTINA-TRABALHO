// Estoque: toda alteração de saldo gera uma movimentação rastreável. Nada é apagado.
import { db, uid } from '../data/db';
import type { InventoryCount, StockMovement, StockMovementType } from '../domain/types';
import { nowISO } from '../domain/dates';
import { audit, BusinessError } from './core';

export const STOCK_TYPE_LABEL: Record<StockMovementType, string> = {
  entrada: 'Entrada',
  venda: 'Venda',
  devolucao: 'Devolução',
  cancelamento: 'Cancelamento de venda',
  ajuste: 'Ajuste',
  perda: 'Perda',
  avaria: 'Avaria',
  consumo: 'Consumo interno',
  correcao: 'Correção',
  inventario: 'Inventário',
  conta: 'Lançamento em conta de cliente',
};

/** Aplica uma movimentação. Deve ser chamada DENTRO de uma transação que inclua skus e stockMovements. */
export async function applyStock(params: {
  skuId: string;
  type: StockMovementType;
  qty: number; // com sinal
  reason: string;
  refType?: string;
  refId?: string;
  operatorId: string;
  unitCostCents?: number;
  at?: string;
}): Promise<StockMovement> {
  const sku = await db.skus.get(params.skuId);
  if (!sku) throw new BusinessError('SKU não encontrado para movimentar estoque.');
  const balance = +(sku.stockQty + params.qty).toFixed(3);
  const at = params.at ?? nowISO();
  await db.skus.update(sku.id, { stockQty: balance, updatedAt: at });
  const mv: StockMovement = {
    id: uid(),
    skuId: sku.id,
    type: params.type,
    qty: params.qty,
    balanceAfter: balance,
    unitCostCents: params.unitCostCents ?? sku.costCents,
    reason: params.reason,
    refType: params.refType ?? '',
    refId: params.refId ?? '',
    operatorId: params.operatorId,
    at,
  };
  await db.stockMovements.add(mv);
  return mv;
}

const MANUAL_TYPES: StockMovementType[] = ['entrada', 'ajuste', 'perda', 'avaria', 'consumo', 'correcao', 'devolucao'];

export async function manualStockMovement(operatorId: string, skuId: string, type: StockMovementType, qtyAbs: number, reason: string, direction: 1 | -1 = 1) {
  if (!MANUAL_TYPES.includes(type)) throw new BusinessError('Tipo de movimentação não permitido manualmente.');
  if (!reason.trim()) throw new BusinessError('Informe o motivo da movimentação.');
  if (!(qtyAbs > 0)) throw new BusinessError('Quantidade deve ser maior que zero.');
  const sign = type === 'entrada' || type === 'devolucao' ? 1 : type === 'ajuste' || type === 'correcao' ? direction : -1;
  await db.transaction('rw', db.skus, db.stockMovements, db.audit, async () => {
    const mv = await applyStock({ skuId, type, qty: sign * qtyAbs, reason: reason.trim(), refType: 'manual', operatorId });
    await audit(operatorId, 'estoque.' + type, 'sku', skuId, `${STOCK_TYPE_LABEL[type]}: ${sign > 0 ? '+' : '−'}${qtyAbs} (saldo ${mv.balanceAfter})`, { reason });
  });
}

// ----- Inventário -----
export async function startInventory(operatorId: string, name: string, skuIds: string[]) {
  const skus = await db.skus.bulkGet(skuIds);
  const inv: InventoryCount = {
    id: uid(),
    name: name.trim() || `Contagem ${new Date().toLocaleDateString('pt-BR')}`,
    status: 'aberto',
    lines: skus.filter(Boolean).map((s) => ({ skuId: s!.id, systemQty: s!.stockQty, countedQty: null })),
    operatorId,
    createdAt: nowISO(),
    closedAt: '',
    notes: '',
  };
  await db.transaction('rw', db.inventories, db.audit, async () => {
    await db.inventories.add(inv);
    await audit(operatorId, 'inventario.iniciar', 'inventory', inv.id, `Inventário iniciado (${inv.lines.length} itens)`);
  });
  return inv;
}

export async function saveInventoryCounts(id: string, lines: InventoryCount['lines'], notes: string) {
  await db.inventories.update(id, { lines, notes });
}

/** Aplica o inventário: gera um ajuste por diferença (contado − saldo ATUAL no momento da aplicação). */
export async function applyInventory(operatorId: string, id: string) {
  await db.transaction('rw', [db.inventories, db.skus, db.stockMovements, db.audit], async () => {
    const inv = await db.inventories.get(id);
    if (!inv || inv.status !== 'aberto') throw new BusinessError('Inventário não está aberto.');
    let adjusted = 0;
    for (const l of inv.lines) {
      if (l.countedQty == null) continue;
      const sku = await db.skus.get(l.skuId);
      if (!sku) continue;
      const diff = +(l.countedQty - sku.stockQty).toFixed(3);
      if (diff !== 0) {
        await applyStock({ skuId: sku.id, type: 'inventario', qty: diff, reason: `Inventário "${inv.name}": contado ${l.countedQty}, sistema ${sku.stockQty}`, refType: 'inventario', refId: inv.id, operatorId });
        adjusted++;
      }
    }
    await db.inventories.update(id, { status: 'aplicado', closedAt: nowISO() });
    await audit(operatorId, 'inventario.aplicar', 'inventory', id, `Inventário aplicado: ${adjusted} ajuste(s)`);
  });
}

export async function discardInventory(operatorId: string, id: string) {
  await db.transaction('rw', db.inventories, db.audit, async () => {
    await db.inventories.update(id, { status: 'descartado', closedAt: nowISO() });
    await audit(operatorId, 'inventario.descartar', 'inventory', id, 'Inventário descartado sem ajustes');
  });
}
