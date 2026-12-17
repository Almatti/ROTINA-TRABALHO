// Exclusões definitivas (somente administrador, com motivo registrado na auditoria).
// Cada exclusão remove também o que depende do registro, para caixa, estoque e contas
// continuarem batendo. O saldo de estoque é recalculado a partir das movimentações.
import { db } from '../data/db';
import type { Receivable } from '../domain/types';
import { formatBRL } from '../domain/money';
import { audit, BusinessError } from './core';
import { nowISO } from '../domain/dates';
import { applyStock } from './stock';

const MANUAL_STOCK_TYPES = new Set(['entrada', 'ajuste', 'perda', 'avaria', 'consumo', 'correcao', 'inventario']);

function need(reason: string) {
  if (!reason.trim()) throw new BusinessError('Informe o motivo da exclusão.');
}

/** Recalcula o saldo das variações a partir das movimentações (dentro da transação). */
async function recomputeStock(skuIds: Iterable<string>) {
  for (const id of new Set(skuIds)) {
    if (!id) continue;
    const sku = await db.skus.get(id);
    if (!sku) continue;
    const mvs = await db.stockMovements.where('skuId').equals(id).toArray();
    const qty = +mvs.reduce((a, m) => a + m.qty, 0).toFixed(6);
    if (qty !== sku.stockQty) await db.skus.update(id, { stockQty: qty, updatedAt: nowISO() });
  }
}

/** Apaga movimentações de estoque ligadas a um registro e devolve as variações afetadas. */
async function dropStockMovements(refType: string, refId: string): Promise<string[]> {
  const mvs = await db.stockMovements.filter((m) => m.refType === refType && m.refId === refId).toArray();
  await db.stockMovements.bulkDelete(mvs.map((m) => m.id));
  return mvs.map((m) => m.skuId);
}

/** Remove uma pendência e tudo ligado a ela (eventos, recebimentos, caixa, haver usado, estoque do lançamento). */
async function dropReceivable(r: Receivable): Promise<string[]> {
  const pays = await db.payments.where('receivableId').equals(r.id).toArray();
  await db.payments.bulkDelete(pays.map((p) => p.id));
  await db.cashMovements.filter((m) => m.refType === 'fiado' && m.refId === r.id).delete();
  await db.credits.filter((c) => c.refType === 'fiado' && c.refId === r.id).delete();
  await db.receivableEvents.where('receivableId').equals(r.id).delete();
  const skus = await dropStockMovements('fiado', r.id);
  await db.receivables.delete(r.id);
  return skus;
}

// ---------- Vendas ----------
export async function deleteSale(operatorId: string, saleId: string, reason: string) {
  need(reason);
  return db.transaction('rw', db.tables, async () => {
    const sale = await db.sales.get(saleId);
    if (!sale) throw new BusinessError('Venda não encontrada.');
    const skus: string[] = await dropStockMovements('venda', sale.id);

    // Lançamentos da conta que viraram esta venda voltam a ficar pendentes na conta.
    const converted = await db.receivables.filter((r) => r.convertedSaleId === sale.id).toArray();
    for (const r of converted) {
      const conv = await db.receivableEvents.filter((e) => e.receivableId === r.id && e.type === 'conversao').toArray();
      const balance = conv.reduce((a, e) => a + e.amountCents, 0);
      await db.receivableEvents.bulkDelete(conv.map((e) => e.id));
      await db.receivables.update(r.id, { status: balance > 0 ? 'aberto' : 'quitado', balanceCents: balance, convertedSaleId: '', saleId: '', saleNumber: 0, updatedAt: nowISO() });
      await db.payments.where('receivableId').equals(r.id).modify({ saleId: '' });
    }
    // Fiado desta venda (pendência criada por ela).
    const own = await db.receivables.filter((r) => r.saleId === sale.id && r.convertedSaleId !== sale.id && !converted.some((c) => c.id === r.id)).toArray();
    for (const r of own) skus.push(...(await dropReceivable(r)));

    const pays = await db.payments.where('saleId').equals(sale.id).toArray();
    await db.payments.bulkDelete(pays.filter((p) => !p.receivableId).map((p) => p.id));
    await db.cashMovements.filter((m) => m.refId === sale.id && ['venda', 'cancelamento', 'devolucao'].includes(m.refType)).delete();
    await db.credits.filter((c) => c.refType === 'venda' && c.refId === sale.id).delete();
    await db.sales.delete(sale.id);
    await recomputeStock(skus);
    await audit(operatorId, 'venda.excluir', 'sale', sale.id, `Venda nº ${sale.number} (${formatBRL(sale.totalCents)}) excluída: ${reason.trim()}`, { number: sale.number, totalCents: sale.totalCents, items: sale.items.map((i) => `${i.qty}× ${i.name}`) });
  });
}

// ---------- Contas de clientes ----------
export async function deleteReceivable(operatorId: string, receivableId: string, reason: string) {
  need(reason);
  return db.transaction('rw', db.tables, async () => {
    const r = await db.receivables.get(receivableId);
    if (!r) throw new BusinessError('Lançamento não encontrado.');
    if (r.status === 'convertido') throw new BusinessError(`Este lançamento já virou a venda nº ${r.saleNumber}. Para desfazer, exclua a venda no Histórico.`);
    if (r.origin !== 'lancamento' && r.saleId) throw new BusinessError(`Esta pendência é o fiado da venda nº ${r.saleNumber}. Exclua a venda no Histórico, receba o valor ou use "Zerar conta".`);
    const skus = await dropReceivable(r);
    await recomputeStock(skus);
    await audit(operatorId, 'conta.excluir_lancamento', 'customer', r.customerId, `Lançamento "${r.description}" (${formatBRL(r.originalCents)}) excluído: ${reason.trim()}`);
  });
}

export async function deleteCredit(operatorId: string, creditId: string, reason: string) {
  need(reason);
  return db.transaction('rw', db.tables, async () => {
    const c = await db.credits.get(creditId);
    if (!c) throw new BusinessError('Lançamento de haver não encontrado.');
    if (c.refType === 'venda') throw new BusinessError('Este movimento faz parte de uma venda. Para desfazer, exclua a venda no Histórico.');
    if (c.refType === 'fiado') throw new BusinessError('Este movimento é a compensação de um lançamento. Exclua o lançamento compensado.');
    const others = await db.credits.where('customerId').equals(c.customerId).filter((x) => x.id !== c.id).toArray();
    if (others.reduce((a, x) => a + x.amountCents, 0) < 0) throw new BusinessError('Parte deste haver já foi usada. Exclua antes a venda ou a compensação que usou o haver, ou use "Zerar conta".');
    if (c.paymentId) {
      await db.payments.delete(c.paymentId);
      await db.cashMovements.filter((m) => m.refType === 'credito' && m.refId === c.customerId && m.at === c.at).delete();
    }
    await db.credits.delete(c.id);
    await audit(operatorId, 'conta.excluir_haver', 'customer', c.customerId, `Haver de ${formatBRL(c.amountCents)} excluído: ${reason.trim()}`);
  });
}

/** Zera a conta: remove todas as pendências, lançamentos e haver do cliente (o cadastro fica). */
export async function clearCustomerAccount(operatorId: string, customerId: string, reason: string, auditIt = true) {
  need(reason);
  return db.transaction('rw', db.tables, async () => {
    const recs = await db.receivables.where('customerId').equals(customerId).toArray();
    const skus: string[] = [];
    for (const r of recs.filter((x) => x.status !== 'convertido')) skus.push(...(await dropReceivable(r)));
    const credits = await db.credits.where('customerId').equals(customerId).toArray();
    for (const c of credits) {
      if (c.paymentId && c.refType === 'pagamento') {
        await db.payments.delete(c.paymentId);
        await db.cashMovements.filter((m) => m.refType === 'credito' && m.refId === customerId && m.at === c.at).delete();
      }
    }
    await db.credits.bulkDelete(credits.map((c) => c.id));
    await recomputeStock(skus);
    if (auditIt) await audit(operatorId, 'conta.zerar', 'customer', customerId, `Conta zerada (${recs.length} lançamento(s), ${credits.length} movimento(s) de haver): ${reason.trim()}`);
  });
}

// ---------- Clientes ----------
export async function deleteCustomer(operatorId: string, customerId: string, reason: string) {
  need(reason);
  return db.transaction('rw', db.tables, async () => {
    const c = await db.customers.get(customerId);
    if (!c) throw new BusinessError('Cliente não encontrado.');
    await clearCustomerAccount(operatorId, customerId, reason, false);
    await db.customers.delete(customerId);
    await audit(operatorId, 'cliente.excluir', 'customer', customerId, `Cliente "${c.name}" excluído (com a conta): ${reason.trim()}`);
  });
}

// ---------- Produtos ----------
export async function deleteProduct(operatorId: string, productId: string, reason: string) {
  need(reason);
  return db.transaction('rw', db.tables, async () => {
    const p = await db.products.get(productId);
    if (!p) throw new BusinessError('Produto não encontrado.');
    const skus = await db.skus.where('productId').equals(productId).toArray();
    const ids = new Set(skus.map((s) => s.id));
    const images = [p.imageId, ...skus.map((s) => s.imageId)].filter(Boolean) as string[];
    if (images.length) await db.images.bulkDelete(images);
    await db.stockMovements.filter((m) => ids.has(m.skuId)).delete();
    await db.priceHistory.filter((h) => ids.has(h.skuId)).delete();
    for (const pr of await db.promotions.filter((x) => x.skuIds.some((id) => ids.has(id))).toArray()) {
      const left = pr.skuIds.filter((id) => !ids.has(id));
      if (left.length) await db.promotions.update(pr.id, { skuIds: left, updatedAt: nowISO() });
      else await db.promotions.delete(pr.id);
    }
    // Variações "por unidade" de outros produtos que baixavam deste maço passam a ter estoque próprio.
    for (const c of await db.skus.filter((s) => !!s.stockLink && ids.has(s.stockLink.skuId) && !ids.has(s.id)).toArray()) await db.skus.update(c.id, { stockLink: null, updatedAt: nowISO() });
    await db.skus.bulkDelete([...ids]);
    await db.products.delete(productId);
    await audit(operatorId, 'produto.excluir', 'product', productId, `Produto "${p.name}" excluído (${skus.length} variação(ões)). As vendas antigas mantêm o nome do item. Motivo: ${reason.trim()}`);
  });
}

// ---------- Estoque ----------
export async function deleteStockMovement(operatorId: string, movementId: string, reason: string) {
  need(reason);
  return db.transaction('rw', db.tables, async () => {
    const m = await db.stockMovements.get(movementId);
    if (!m) throw new BusinessError('Movimentação não encontrada.');
    if (!MANUAL_STOCK_TYPES.has(m.type) || m.refType === 'venda' || m.refType === 'fiado')
      throw new BusinessError('Movimentação de venda, cancelamento, devolução ou conta de cliente não pode ser excluída aqui: exclua a venda ou o lançamento de origem.');
    await db.stockMovements.delete(m.id);
    await recomputeStock([m.skuId]);
    const sku = await db.skus.get(m.skuId);
    await audit(operatorId, 'estoque.excluir_mov', 'sku', m.skuId, `Movimentação de ${m.qty} (${m.type}) excluída; saldo agora ${sku?.stockQty ?? 0}. Motivo: ${reason.trim()}`);
  });
}

/** Zera o saldo de uma variação com uma movimentação de correção (o histórico fica). */
export async function zeroStock(operatorId: string, skuId: string, reason: string) {
  need(reason);
  return db.transaction('rw', db.tables, async () => {
    const s = await db.skus.get(skuId);
    if (!s) throw new BusinessError('Variação não encontrada.');
    if (s.stockQty === 0) return;
    await applyStock({ skuId, type: 'correcao', qty: -s.stockQty, reason: `Zerar estoque: ${reason.trim()}`, operatorId });
    await audit(operatorId, 'estoque.zerar', 'sku', skuId, `Estoque zerado (era ${s.stockQty}): ${reason.trim()}`);
  });
}
