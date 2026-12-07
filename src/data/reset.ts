// "Começar a usar": remove os dados de teste/demonstração e deixa o sistema pronto
// para o uso real, SEM apagar a configuração da loja, operadores, formas de pagamento
// e a senha de autorização da proprietária.
import { db } from './db';
import { audit, BusinessError } from '../services/core';

export interface StartFreshOptions {
  /** true = apaga também produtos, clientes, fornecedores, maquininhas e promoções cadastrados à mão durante o teste. */
  removeAllCatalog: boolean;
}

export interface StartFreshResult {
  removedProducts: number;
  keptProducts: number;
  removedSales: number;
  removedCustomers: number;
}

// Marcas gravadas por src/data/seed.ts nos registros de demonstração.
const DEMO_PRODUCT_NOTE = 'Produto de demonstração';
const DEMO_SUPPLIER_NOTE = 'Dado de demonstração';
const DEMO_CUSTOMER_NOTE = 'Demonstração';
const DEMO_ACQUIRER_NAME = 'Maquininha Exemplo';
const DEMO_CATEGORIES = new Set(['Bebidas', 'Mercearia', 'Limpeza', 'Padaria']);

/** Movimentos (vendas, caixa, estoque, contas, auditoria) sempre são zerados: são todos de teste. */
const MOVEMENT_TABLES = [
  'sales',
  'payments',
  'receivables',
  'receivableEvents',
  'cashSessions',
  'cashMovements',
  'stockMovements',
  'inventories',
  'purchases',
  'drafts',
  'credits',
  'audit',
] as const;

/** Chaves de meta que pertencem aos testes (o restante — senha, sessão, data de criação — é mantido). */
const META_TO_DROP = ['counter.sale'];

export async function startFresh(operatorId: string, opts: StartFreshOptions): Promise<StartFreshResult> {
  return db.transaction('rw', db.tables, async () => {
    const removedSales = await db.sales.count();
    const products = await db.products.toArray();
    const delProducts = products.filter((p) => opts.removeAllCatalog || p.notes === DEMO_PRODUCT_NOTE);
    const delProductIds = new Set(delProducts.map((p) => p.id));
    const skus = await db.skus.toArray();
    const delSkus = skus.filter((s) => delProductIds.has(s.productId));
    const keptSkus = skus.filter((s) => !delProductIds.has(s.productId));

    // Imagens dos produtos/variações removidos.
    const imageIds = [...delProducts.map((p) => p.imageId), ...delSkus.map((s) => s.imageId)].filter(Boolean) as string[];
    if (opts.removeAllCatalog) await db.images.clear();
    else if (imageIds.length) await db.images.bulkDelete(imageIds);

    await db.skus.bulkDelete(delSkus.map((s) => s.id));
    await db.products.bulkDelete([...delProductIds]);

    // Histórico de preço: só o dos itens removidos (os mantidos guardam o histórico de cadastro).
    const delSkuIds = new Set(delSkus.map((s) => s.id));
    if (opts.removeAllCatalog) await db.priceHistory.clear();
    else await db.priceHistory.filter((h) => delSkuIds.has(h.skuId)).delete();

    // Estoque dos produtos mantidos volta a zero: as movimentações de teste foram apagadas,
    // e o saldo precisa bater com o histórico. A entrada real é feita em Estoque.
    for (const s of keptSkus) if (s.stockQty !== 0) await db.skus.update(s.id, { stockQty: 0 });

    // Cadastros de apoio.
    const customers = await db.customers.toArray();
    const delCustomers = customers.filter((c) => opts.removeAllCatalog || c.notes === DEMO_CUSTOMER_NOTE);
    await db.customers.bulkDelete(delCustomers.map((c) => c.id));

    if (opts.removeAllCatalog) await db.suppliers.clear();
    else await db.suppliers.filter((s) => s.notes === DEMO_SUPPLIER_NOTE).delete();

    const acquirers = await db.acquirers.toArray();
    const delAcq = acquirers.filter((a) => opts.removeAllCatalog || a.name === DEMO_ACQUIRER_NAME);
    const delAcqIds = new Set(delAcq.map((a) => a.id));
    await db.acquirers.bulkDelete([...delAcqIds]);
    await db.feeSchedules.filter((f) => delAcqIds.has(f.acquirerId)).delete();

    if (opts.removeAllCatalog) await db.promotions.clear();
    else await db.promotions.filter((p) => p.skuIds.some((id) => delSkuIds.has(id))).delete();

    // Categorias: remove as vazias (todas, se apagar tudo; senão só as de demonstração).
    const usedCats = new Set((await db.products.toArray()).map((p) => p.categoryId));
    await db.categories.filter((c) => !usedCats.has(c.id) && (opts.removeAllCatalog || DEMO_CATEGORIES.has(c.name))).delete();

    for (const t of MOVEMENT_TABLES) await db[t].clear();
    await db.meta.bulkDelete(META_TO_DROP);

    await audit(
      operatorId,
      'sistema.comecar',
      'settings',
      'store',
      opts.removeAllCatalog
        ? 'Dados de teste apagados (movimentos e cadastros). Início do uso real.'
        : 'Dados de demonstração e movimentos de teste apagados. Início do uso real.',
    );
    return { removedProducts: delProducts.length, keptProducts: products.length - delProducts.length, removedSales, removedCustomers: delCustomers.length };
  });
}

/**
 * Exclui TODOS os produtos/variações (com imagens, histórico de preço, estoque, contagens,
 * notas de compra importadas, promoções e vendas em espera). Mantém categorias, clientes,
 * fornecedores, maquininhas e configurações.
 * Só é permitido sem vendas registradas, para o histórico de vendas não ficar sem produto.
 */
export async function deleteAllProducts(operatorId: string): Promise<number> {
  return db.transaction('rw', db.tables, async () => {
    if ((await db.sales.count()) > 0) throw new BusinessError('Há vendas registradas. Use primeiro "Apagar dados de teste" (as vendas de teste somem) ou mantenha os produtos para não perder o histórico.');
    const n = await db.products.count();
    for (const t of ['products', 'skus', 'images', 'priceHistory', 'stockMovements', 'inventories', 'purchases', 'promotions', 'drafts'] as const) await db[t].clear();
    await audit(operatorId, 'produto.excluir_todos', 'product', '*', `${n} produto(s) excluído(s) antes do início do uso real`);
    return n;
  });
}
