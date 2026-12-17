// Motor de sincronização: o app continua 100% local (funciona sem internet) e, quando há
// conexão, envia a fila de alterações e baixa o que mudou nos outros aparelhos.
// Regra de conflito: vence a alteração mais recente (por registro).
// Estoque: o saldo de cada variação é recalculado a partir das movimentações, para dois
// caixas vendendo ao mesmo tempo não sobrescreverem o saldo um do outro.
import Dexie from 'dexie';
import { db, TABLE_NAMES, type TableName } from '../data/db';
import { SESSION_KEY } from '../services/operators';
import { DEVICE_SETTINGS_FIELDS, isSyncedRow, isSyncedTable, markRemote, setTracking, syncDbFor, type OutboxEntry } from './tracking';

export interface PushRow {
  tbl: string;
  id: string;
  data: unknown;
  deleted: boolean;
  ts: number;
}
export interface RemoteRow {
  tbl: string;
  id: string;
  data: unknown;
  deleted: boolean;
  client_ts: number;
  updated_at: string;
}
export interface RemoteStore {
  id: string;
  name: string;
  role: string;
  records: number;
}
export interface Remote {
  push(storeId: string, device: string, rows: PushRow[]): Promise<void>;
  clear(storeId: string, tables: string[], ts: number, device: string): Promise<void>;
  pull(storeId: string, sinceISO: string | null, offset: number, limit: number): Promise<RemoteRow[]>;
}

export interface SyncStatus {
  connected: boolean;
  storeId: string;
  storeName: string;
  syncing: boolean;
  lastSyncAt: string;
  pending: number;
  error: string;
  /** true depois que o estado da nuvem deste aparelho foi lido (evita piscar a tela de entrada). */
  loaded: boolean;
}

const SYNCED_TABLES = TABLE_NAMES.filter(isSyncedTable) as TableName[];
const PULL_PAGE = 500;
const PUSH_CHUNK_BYTES = 400_000;
const PULL_OVERLAP_MS = 120_000; // revisita os últimos 2 min (transações que terminaram fora de ordem)

const sdb = () => syncDbFor(db.name);
async function getState<T>(key: string, def: T): Promise<T> {
  return ((await sdb().state.get(key))?.value as T) ?? def;
}
const setState = (key: string, value: unknown) => sdb().state.put({ key, value });

// ---------- Estado / avisos para a interface ----------
let status: SyncStatus = { connected: false, storeId: '', storeName: '', syncing: false, lastSyncAt: '', pending: 0, error: '', loaded: false };
const subs = new Set<() => void>();
export function getSyncStatus() {
  return status;
}
export function subscribeSync(fn: () => void) {
  subs.add(fn);
  return () => void subs.delete(fn);
}
function emit(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  subs.forEach((f) => f());
}
export async function refreshStatus() {
  const storeId = await getState('storeId', '');
  emit({
    connected: !!storeId,
    storeId,
    storeName: await getState('storeName', ''),
    lastSyncAt: await getState('lastSyncAt', ''),
    pending: await sdb().outbox.count(),
    error: await getState('lastError', ''),
    loaded: true,
  });
  setTracking(db.name, !!storeId);
  return status;
}

export function deviceId(): string {
  try {
    let d = localStorage.getItem('pdv.device');
    if (!d) localStorage.setItem('pdv.device', (d = crypto.randomUUID()));
    return d;
  } catch {
    return 'sem-id';
  }
}

// ---------- Conversão (imagens são Blob no aparelho e texto na nuvem) ----------
function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}
function dataUrlToBlob(url: string): Blob {
  const [head, data] = url.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const bin = atob(data ?? '');
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
async function toRemote(tbl: string, row: Record<string, unknown>) {
  if (tbl === 'images' && row.blob instanceof Blob) return { ...row, blob: await blobToDataUrl(row.blob) };
  return row;
}
function fromRemote(tbl: string, data: Record<string, unknown>) {
  if (tbl === 'images' && typeof data.blob === 'string') return { ...data, blob: dataUrlToBlob(data.blob) };
  return data;
}
const tableOf = (t: string) => (db as unknown as Record<string, Dexie.Table<Record<string, unknown>, string>>)[t];

async function pushChunks(remote: Remote, storeId: string, rows: PushRow[]) {
  let batch: PushRow[] = [];
  let size = 0;
  for (const r of rows) {
    const s = JSON.stringify(r.data ?? null).length + 100;
    if (batch.length && size + s > PUSH_CHUNK_BYTES) {
      await remote.push(storeId, deviceId(), batch);
      batch = [];
      size = 0;
    }
    batch.push(r);
    size += s;
  }
  if (batch.length) await remote.push(storeId, deviceId(), batch);
}

// ---------- Envio ----------
export async function pushPending(remote: Remote, storeId: string) {
  for (;;) {
    const entries = await sdb().outbox.orderBy('seq').limit(1000).toArray();
    if (!entries.length) return;
    let group: OutboxEntry[] = [];
    const flush = async () => {
      if (!group.length) return;
      const last = new Map<string, OutboxEntry>();
      for (const e of group) last.set(e.tbl + '\u0000' + e.id, e);
      const rows: PushRow[] = [];
      for (const e of last.values()) {
        if (!isSyncedRow(e.tbl, e.id)) continue;
        const cur = await tableOf(e.tbl)?.get(e.id);
        if (cur) rows.push({ tbl: e.tbl, id: e.id, data: await toRemote(e.tbl, cur), deleted: false, ts: e.ts });
        else if (e.op === 'delete') rows.push({ tbl: e.tbl, id: e.id, data: null, deleted: true, ts: e.ts });
        // 'put' sem registro local = transação desfeita: nada a enviar.
      }
      await pushChunks(remote, storeId, rows);
      group = [];
    };
    for (const e of entries) {
      if (e.op === 'clear') {
        await flush();
        await remote.clear(storeId, [e.tbl], e.ts, deviceId());
      } else group.push(e);
    }
    await flush();
    await sdb().outbox.where('seq').belowOrEqual(entries[entries.length - 1].seq!).delete();
  }
}

/** Envia TODOS os dados deste aparelho (primeira conexão de uma loja nova). */
export async function pushEverything(remote: Remote, storeId: string) {
  const ts = Date.now();
  for (const t of SYNCED_TABLES) {
    const rows: PushRow[] = [];
    for (const r of await tableOf(t).toArray()) {
      const id = String(r[t === 'meta' ? 'key' : 'id']);
      if (!isSyncedRow(t, id)) continue;
      rows.push({ tbl: t, id, data: await toRemote(t, r), deleted: false, ts });
    }
    await pushChunks(remote, storeId, rows);
  }
}

// ---------- Recebimento ----------
export async function pullChanges(remote: Remote, storeId: string, opts: { full?: boolean } = {}) {
  const cursor = opts.full ? null : await getState<string | null>('cursor', null);
  const since = cursor ? new Date(new Date(cursor).getTime() - PULL_OVERLAP_MS).toISOString() : null;
  let offset = 0;
  let maxSeen = cursor ?? '';
  const touchedSkus = new Set<string>();
  for (;;) {
    const page = await remote.pull(storeId, since, offset, PULL_PAGE);
    if (!page.length) break;
    const pending = new Set((await sdb().outbox.toArray()).map((e) => (e.op === 'clear' ? e.tbl + '\u0000*' : e.tbl + '\u0000' + e.id)));
    await db.transaction('rw', db.tables, async () => {
      markRemote(Dexie.currentTransaction);
      for (const r of page) {
        if (r.updated_at > maxSeen) maxSeen = r.updated_at;
        if (!isSyncedRow(r.tbl, r.id) || !(TABLE_NAMES as readonly string[]).includes(r.tbl)) continue;
        // Alteração local ainda não enviada vence até ser enviada (a nuvem decide depois).
        if (pending.has(r.tbl + '\u0000' + r.id) || pending.has(r.tbl + '\u0000*')) continue;
        const t = tableOf(r.tbl);
        if (r.deleted || r.data == null) {
          await t.delete(r.id);
        } else {
          let row = fromRemote(r.tbl, r.data as Record<string, unknown>);
          if (r.tbl === 'settings') {
            const local = await t.get(r.id);
            if (local) for (const f of DEVICE_SETTINGS_FIELDS) row = { ...row, [f]: local[f] };
          }
          await t.put(row);
        }
        if (r.tbl === 'skus') touchedSkus.add(r.id);
        if (r.tbl === 'stockMovements' && !r.deleted && r.data) touchedSkus.add(String((r.data as { skuId?: string }).skuId ?? ''));
      }
    });
    if (page.length < PULL_PAGE) break;
    offset += page.length;
  }
  await reconcile(touchedSkus);
  if (maxSeen) await setState('cursor', maxSeen);
}

/** Recalcula o estoque das variações tocadas e ajusta o contador de vendas. */
async function reconcile(skuIds: Set<string>) {
  await db.transaction('rw', db.tables, async () => {
    markRemote(Dexie.currentTransaction);
    for (const id of skuIds) {
      if (!id) continue;
      const sku = await db.skus.get(id);
      if (!sku) continue;
      const mvs = await db.stockMovements.where('skuId').equals(id).toArray();
      if (!mvs.length) continue;
      const qty = +mvs.reduce((a, m) => a + m.qty, 0).toFixed(6);
      if (qty !== sku.stockQty) await db.skus.update(id, { stockQty: qty });
    }
    const lastSale = await db.sales.orderBy('number').last();
    const counter = Number((await db.meta.get('counter.sale'))?.value ?? 0);
    if (lastSale && lastSale.number > counter) await db.meta.put({ key: 'counter.sale', value: lastSale.number });
  });
}

// ---------- Ciclo ----------
let running: Promise<void> | null = null;
export function syncNow(remote: Remote): Promise<void> {
  if (running) return running;
  running = (async () => {
    const storeId = await getState('storeId', '');
    if (!storeId) return;
    emit({ syncing: true });
    try {
      await pushPending(remote, storeId);
      await pullChanges(remote, storeId);
      const at = new Date().toISOString();
      await setState('lastSyncAt', at);
      await setState('lastError', '');
    } catch (e) {
      await setState('lastError', e instanceof Error ? e.message : String(e));
    } finally {
      emit({ syncing: false });
      await refreshStatus();
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Cria a loja na nuvem com os dados deste aparelho. */
export async function connectAsNewStore(remote: Remote, storeId: string, storeName: string) {
  await sdb().outbox.clear();
  await setState('storeId', storeId);
  await setState('storeName', storeName);
  await setState('cursor', null);
  setTracking(db.name, true);
  await pushEverything(remote, storeId);
  await pullChanges(remote, storeId, { full: true });
  await setState('lastSyncAt', new Date().toISOString());
  await refreshStatus();
}

/** Liga este aparelho a uma loja que já está na nuvem: os dados locais são SUBSTITUÍDOS pelos da nuvem. */
export async function joinStore(remote: Remote, storeId: string, storeName: string) {
  setTracking(db.name, false);
  await sdb().outbox.clear();
  await db.transaction('rw', db.tables, async () => {
    markRemote(Dexie.currentTransaction);
    for (const t of SYNCED_TABLES) {
      if (t === 'meta') {
        for (const k of await db.meta.toCollection().primaryKeys()) if (isSyncedRow('meta', String(k)) || k === 'counter.sale') await db.meta.delete(k);
      } else await tableOf(t).clear();
    }
    await db.drafts.clear();
    await db.meta.delete(SESSION_KEY);
  });
  // Grava a loja antes de baixar: se a internet cair no meio, a próxima sincronização completa.
  await setState('storeId', storeId);
  await setState('storeName', storeName);
  await setState('cursor', null);
  setTracking(db.name, true);
  await pullChanges(remote, storeId, { full: true });
  await setState('lastSyncAt', new Date().toISOString());
  await refreshStatus();
}

/** Desliga a sincronização deste aparelho (os dados locais ficam). */
export async function disconnectSync() {
  setTracking(db.name, false);
  await sdb().outbox.clear();
  await sdb().state.clear();
  await refreshStatus();
}
