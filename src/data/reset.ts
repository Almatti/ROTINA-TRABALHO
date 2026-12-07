// "Começar a usar": apaga TODOS os dados do sistema (testes, demonstração e cadastros)
// e mantém somente o necessário para operar:
// - a empresa (dados da loja e regras);
// - as maquininhas e suas taxas;
// - os operadores (para conseguir entrar) e as formas de pagamento;
// - a senha de autorização da proprietária.
import { db, TABLE_NAMES, type TableName } from './db';
import { audit } from '../services/core';

/** Tabelas mantidas. Todo o resto é apagado. */
export const KEPT_TABLES: readonly TableName[] = ['settings', 'operators', 'paymentMethods', 'acquirers', 'feeSchedules', 'meta'];

/** Chaves de meta que pertencem ao uso de teste (senha, sessão e data de criação são mantidas). */
const META_TO_DROP = ['counter.sale'];

export interface StartFreshResult {
  removedProducts: number;
  removedSales: number;
  removedCustomers: number;
}

export async function startFresh(operatorId: string): Promise<StartFreshResult> {
  return db.transaction('rw', db.tables, async () => {
    const result = { removedProducts: await db.products.count(), removedSales: await db.sales.count(), removedCustomers: await db.customers.count() };
    for (const t of TABLE_NAMES) if (!KEPT_TABLES.includes(t)) await db[t].clear();
    await db.meta.bulkDelete(META_TO_DROP);
    await audit(operatorId, 'sistema.comecar', 'settings', 'store', 'Todos os dados de teste apagados (mantidos: empresa, maquininhas e taxas, operadores, formas de pagamento e senha). Início do uso real.');
    return result;
  });
}
