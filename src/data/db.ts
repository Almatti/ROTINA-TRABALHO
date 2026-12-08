// Banco local no navegador (IndexedDB via Dexie).
// Cada tabela corresponde a uma futura tabela no Supabase. As telas não usam o Dexie
// diretamente para gravar: toda escrita passa pelos serviços em src/services.
import Dexie, { type Table } from 'dexie';
import { syncMiddleware } from '../sync/tracking';
import type {
  Acquirer,
  AuditLog,
  CashMovement,
  CashSession,
  CreditEntry,
  Category,
  Customer,
  FeeSchedule,
  ImageAsset,
  InventoryCount,
  MetaRow,
  Operator,
  Payment,
  PaymentMethod,
  PriceHistory,
  Promotion,
  Product,
  PurchaseDoc,
  Receivable,
  ReceivableEvent,
  Sale,
  SaleDraft,
  Sku,
  StockMovement,
  StoreSettings,
  Supplier,
} from '../domain/types';

export const DB_NAME = 'pdv-varejo';
export const SCHEMA_VERSION = 2;

export class PdvDB extends Dexie {
  settings!: Table<StoreSettings, string>;
  meta!: Table<MetaRow, string>;
  operators!: Table<Operator, string>;
  customers!: Table<Customer, string>;
  suppliers!: Table<Supplier, string>;
  categories!: Table<Category, string>;
  products!: Table<Product, string>;
  skus!: Table<Sku, string>;
  images!: Table<ImageAsset, string>;
  priceHistory!: Table<PriceHistory, string>;
  paymentMethods!: Table<PaymentMethod, string>;
  acquirers!: Table<Acquirer, string>;
  feeSchedules!: Table<FeeSchedule, string>;
  sales!: Table<Sale, string>;
  payments!: Table<Payment, string>;
  receivables!: Table<Receivable, string>;
  receivableEvents!: Table<ReceivableEvent, string>;
  cashSessions!: Table<CashSession, string>;
  cashMovements!: Table<CashMovement, string>;
  stockMovements!: Table<StockMovement, string>;
  inventories!: Table<InventoryCount, string>;
  purchases!: Table<PurchaseDoc, string>;
  drafts!: Table<SaleDraft, string>;
  audit!: Table<AuditLog, string>;
  promotions!: Table<Promotion, string>;
  credits!: Table<CreditEntry, string>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      settings: 'id',
      meta: 'key',
      operators: 'id, name, active',
      customers: 'id, name, phone',
      suppliers: 'id, name, cnpj',
      categories: 'id, name',
      products: 'id, name, categoryId, active, updatedAt',
      skus: 'id, productId, internalCode, *barcodes, active, updatedAt',
      images: 'id',
      priceHistory: 'id, skuId, at',
      paymentMethods: 'id, order',
      acquirers: 'id',
      feeSchedules: 'id, acquirerId, validFrom',
      sales: 'id, number, sessionId, operatorId, customerId, status, completedAt',
      payments: 'id, saleId, receivableId, sessionId, methodId, acquirerId, createdAt, status',
      receivables: 'id, customerId, saleId, status, createdAt',
      receivableEvents: 'id, receivableId, at',
      cashSessions: 'id, terminal, status, openedAt',
      cashMovements: 'id, sessionId, kind, at',
      stockMovements: 'id, skuId, type, at',
      inventories: 'id, status, createdAt',
      purchases: 'id, accessKey, supplierId, importedAt',
      drafts: 'id, status, updatedAt',
      audit: 'id, at, entity, entityId, action',
    });
    // v2: campanhas promocionais e haver (crédito) do cliente.
    this.version(2).stores({
      promotions: 'id, status, startsAt, endsAt, updatedAt',
      credits: 'id, customerId, kind, at',
    });
    // Registro de alterações para a sincronização com a nuvem (só ativo quando conectada).
    this.use(syncMiddleware(name));
  }
}

export const TABLE_NAMES = [
  'settings',
  'meta',
  'operators',
  'customers',
  'suppliers',
  'categories',
  'products',
  'skus',
  'images',
  'priceHistory',
  'paymentMethods',
  'acquirers',
  'feeSchedules',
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
  'audit',
  'promotions',
  'credits',
] as const;
export type TableName = (typeof TABLE_NAMES)[number];

export let db = new PdvDB();

/** Usado nos testes automatizados para isolar o banco. */
export function useTestDb(name: string) {
  db = new PdvDB(name);
  return db;
}

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });
