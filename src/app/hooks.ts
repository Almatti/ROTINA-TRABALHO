// Leituras reativas do banco local (equivalente às "queries" que, no futuro, irão ao Supabase).
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef } from 'react';
import { db } from '../data/db';
import { linkedUnits } from '../services/stock';
import type { Product, Sku } from '../domain/types';
import { useApp } from './context';

export interface CatalogEntry {
  sku: Sku;
  product: Product;
  label: string;
  search: string;
  /** Variação vendida por unidade: o estoque exibido é derivado do maço (sku.stockQty já vem convertido em unidades). */
  linked?: { parentSkuId: string; parentLabel: string; perPack: number };
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function useCatalog(): { list: CatalogEntry[]; bySku: Map<string, CatalogEntry>; loaded: boolean } {
  const data = useLiveQuery(async () => {
    const [products, skus] = await Promise.all([db.products.toArray(), db.skus.toArray()]);
    return { products, skus };
  }, []);
  const products = new Map((data?.products ?? []).map((p) => [p.id, p]));
  const list: CatalogEntry[] = [];
  const skuById = new Map((data?.skus ?? []).map((s) => [s.id, s]));
  for (const raw of data?.skus ?? []) {
    const p = products.get(raw.productId);
    if (!p) continue;
    let s = raw;
    let linked: CatalogEntry['linked'];
    const parent = raw.stockLink ? skuById.get(raw.stockLink.skuId) : undefined;
    if (raw.stockLink && parent) {
      const pp = products.get(parent.productId);
      linked = { parentSkuId: parent.id, parentLabel: (pp?.name ?? '') + (parent.variantName ? ` – ${parent.variantName}` : ''), perPack: raw.stockLink.perPack };
      s = { ...raw, stockQty: linkedUnits(parent.stockQty, raw.stockLink.perPack), minStock: 0 };
    }
    const label = p.name + (s.variantName ? ` – ${s.variantName}` : '');
    list.push({ sku: s, product: p, label, search: norm(`${label} ${p.brand} ${s.internalCode} ${s.barcodes.join(' ')}`), linked });
  }
  list.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  return { list, bySku: new Map(list.map((e) => [e.sku.id, e])), loaded: !!data };
}

export function searchCatalog(list: CatalogEntry[], q: string): CatalogEntry[] {
  const t = norm(q.trim());
  if (!t) return list;
  const words = t.split(/\s+/);
  return list.filter((e) => words.every((w) => e.search.includes(w)));
}

export function useLookups() {
  return (
    useLiveQuery(async () => {
      const [categories, suppliers, methods, acquirers, customers] = await Promise.all([
        db.categories.toArray(),
        db.suppliers.toArray(),
        db.paymentMethods.orderBy('order').toArray(),
        db.acquirers.toArray(),
        db.customers.toArray(),
      ]);
      categories.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      customers.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      // `methods`: formas escolhíveis (sem as internas, como "Haver do cliente"). `allMethods`: todas.
      return { categories, suppliers, methods: methods.filter((m) => !m.system), allMethods: methods, acquirers, customers };
    }, []) ?? { categories: [], suppliers: [], methods: [], allMethods: [], acquirers: [], customers: [] }
  );
}

export type ShortcutAction = 'help' | 'search' | 'pay' | 'newSale' | 'history' | 'cash' | 'customer';

/** Atalhos de teclado configuráveis. Não interceptam digitação, exceto teclas de função (F1–F12). */
export function useShortcuts(handlers: Partial<Record<ShortcutAction, () => void>>) {
  const { settings } = useApp();
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    if (!settings.shortcutsEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[data-modal]') && e.key !== 'Escape') {
        // Com diálogo aberto, somente o próprio diálogo trata teclas.
        if (/^F\d+$/.test(e.key)) e.preventDefault();
        return;
      }
      const target = e.target as HTMLElement;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      const isFn = /^F\d{1,2}$/.test(e.key);
      if (typing && !isFn) return;
      const entry = (Object.entries(settings.shortcuts) as [ShortcutAction, string][]).find(([, k]) => k.toLowerCase() === e.key.toLowerCase());
      if (!entry) return;
      const fn = ref.current[entry[0]];
      if (fn) {
        e.preventDefault();
        fn();
      } else if (isFn) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settings.shortcutsEnabled, settings.shortcuts]);
}

/** Campanhas com status "ativa" (a vigência por data é conferida no cálculo de cada linha). */
export function useActivePromos() {
  return useLiveQuery(() => db.promotions.where('status').equals('ativa').toArray(), []) ?? [];
}

/** Saldos separados de um cliente: quanto deve e quanto tem em haver. */
export function useCustomerBalances(customerId: string) {
  return (
    useLiveQuery(async () => {
      if (!customerId) return { deveCents: 0, haverCents: 0 };
      const [recs, credits] = await Promise.all([
        db.receivables.where('customerId').equals(customerId).filter((r) => r.status === 'aberto').toArray(),
        db.credits.where('customerId').equals(customerId).toArray(),
      ]);
      return { deveCents: recs.reduce((a, r) => a + r.balanceCents, 0), haverCents: credits.reduce((a, c) => a + c.amountCents, 0) };
    }, [customerId]) ?? { deveCents: 0, haverCents: 0 }
  );
}
