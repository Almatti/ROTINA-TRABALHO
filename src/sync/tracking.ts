// Registro das alterações locais que precisam ir para a nuvem (fila de saída).
// Funciona como um "middleware" do Dexie: toda gravação nas tabelas sincronizadas
// gera uma entrada na fila, guardada num banco local separado ("<banco>-sync").
// As gravações que vêm DA nuvem são marcadas e não voltam para a fila.
import Dexie, { type DBCore, type DBCoreMutateRequest, type Middleware, type Table } from 'dexie';

/** Tabelas que não sincronizam: carrinhos/vendas em espera são de cada aparelho. */
export const LOCAL_ONLY_TABLES = new Set(['drafts']);
/** Chaves de configuração (meta) compartilhadas entre aparelhos. As demais são do aparelho. */
// 'auth.owner' = senha de autorização da proprietária (hash), igual em todos os aparelhos.
export const SHARED_META_KEYS = new Set(['auth.owner', 'createdAt']);
/** Campos de configuração da loja que são de cada aparelho (não sobrescritos pela nuvem). */
export const DEVICE_SETTINGS_FIELDS = ['terminalName'] as const;

export function isSyncedTable(t: string) {
  return !LOCAL_ONLY_TABLES.has(t);
}
export function isSyncedRow(t: string, id: string) {
  if (!isSyncedTable(t)) return false;
  if (t === 'meta') return SHARED_META_KEYS.has(id);
  return true;
}

export interface OutboxEntry {
  seq?: number;
  tbl: string;
  id: string; // '*' = tabela inteira apagada
  op: 'put' | 'delete' | 'clear';
  ts: number;
}
export interface SyncStateRow {
  key: string;
  value: unknown;
}

export class SyncDB extends Dexie {
  outbox!: Table<OutboxEntry, number>;
  state!: Table<SyncStateRow, string>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({ outbox: '++seq, [tbl+id]', state: 'key' });
  }
}

const syncDbs = new Map<string, SyncDB>();
export function syncDbFor(mainName: string): SyncDB {
  let s = syncDbs.get(mainName);
  if (!s) syncDbs.set(mainName, (s = new SyncDB(mainName + '-sync')));
  return s;
}

/** Liga/desliga o registro (só registra com a nuvem conectada). */
const enabled = new Set<string>();
export function setTracking(mainName: string, on: boolean) {
  if (on) enabled.add(mainName);
  else enabled.delete(mainName);
}
export function isTracking(mainName: string) {
  return enabled.has(mainName);
}

/** Avisos para o motor de sincronização (agendar envio). */
type Listener = (mainName: string) => void;
const listeners = new Set<Listener>();
export function onLocalChange(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Marca uma transação como "vinda da nuvem" para não reenviar. */
export const REMOTE_MARK = '__pdvRemote';
export function markRemote(tx: unknown) {
  const idb = (tx as { idbtrans?: object } | null)?.idbtrans;
  if (idb) (idb as Record<string, unknown>)[REMOTE_MARK] = true;
}

function keyOf(value: Record<string, unknown>, keyPath: string | string[] | null): string | null {
  if (typeof keyPath !== 'string') return null;
  const k = value?.[keyPath];
  return typeof k === 'string' ? k : k == null ? null : String(k);
}

export function syncMiddleware(mainName: string): Middleware<DBCore> {
  return {
    stack: 'dbcore',
    name: 'pdvSync',
    create(down) {
      return {
        ...down,
        table(tableName) {
          const table = down.table(tableName);
          if (!isSyncedTable(tableName)) return table;
          const pk = table.schema.primaryKey.keyPath;
          return {
            ...table,
            async mutate(req: DBCoreMutateRequest) {
              const remote = !!(req.trans as unknown as Record<string, unknown>)[REMOTE_MARK];
              const track = !remote && isTracking(mainName);
              let preKeys: string[] | null = null;
              if (track && req.type === 'deleteRange' && req.range.type !== 3 /* Any */) {
                // Apagar por intervalo: descobre as chaves antes, para registrar uma a uma.
                const res = await table.query({ trans: req.trans, values: false, query: { index: table.schema.primaryKey, range: req.range } });
                preKeys = (res.result as unknown[]).map(String);
              }
              const out = await table.mutate(req);
              if (!track) return out;
              const ts = Date.now();
              const entries: OutboxEntry[] = [];
              if (req.type === 'add' || req.type === 'put') {
                const keys: unknown[] = req.type === 'put' && req.updates ? req.updates.keys : req.keys ?? req.values.map((v) => keyOf(v, pk));
                for (const k of keys) if (k != null) entries.push({ tbl: tableName, id: String(k), op: 'put', ts });
              } else if (req.type === 'delete') {
                for (const k of req.keys) entries.push({ tbl: tableName, id: String(k), op: 'delete', ts });
              } else if (req.type === 'deleteRange') {
                if (preKeys) for (const k of preKeys) entries.push({ tbl: tableName, id: k, op: 'delete', ts });
                else entries.push({ tbl: tableName, id: '*', op: 'clear', ts });
              }
              const filtered = entries.filter((e) => e.op === 'clear' || isSyncedRow(e.tbl, e.id));
              if (filtered.length) {
                // Fora da transação principal (outro banco). Se a transação falhar,
                // o envio confere o registro antes de mandar.
                void Promise.resolve().then(() => syncDbFor(mainName).outbox.bulkAdd(filtered)).then(() => listeners.forEach((l) => l(mainName))).catch(() => undefined);
              }
              return out;
            },
          };
        },
      };
    },
  };
}
