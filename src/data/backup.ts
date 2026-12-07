// Backup local em JSON aberto. Imagens vão em base64 (data URL).
// A importação é validada (formato, versão, contagens e referências) ANTES de gravar.
import { db, DB_NAME, SCHEMA_VERSION, TABLE_NAMES, type TableName } from './db';
import { audit } from '../services/core';

export const BACKUP_FORMAT = 'pdv-varejo-backup';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  app: string;
  counts: Record<string, number>;
  tables: Record<string, unknown[]>;
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}

async function dataUrlToBlob(url: string): Promise<Blob> {
  const [head, data] = url.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const bin = atob(data);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export async function exportBackup(): Promise<BackupFile> {
  const tables: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const name of TABLE_NAMES) {
    const rows = await (db[name] as unknown as { toArray(): Promise<unknown[]> }).toArray();
    if (name === 'images') {
      tables[name] = await Promise.all((rows as { blob: Blob }[]).map(async (r) => ({ ...r, blob: await blobToDataUrl(r.blob) })));
    } else tables[name] = rows;
    counts[name] = rows.length;
  }
  await db.meta.put({ key: 'lastBackupAt', value: new Date().toISOString() });
  return { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), app: DB_NAME, counts, tables };
}

export interface BackupValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  counts: Record<string, number>;
  exportedAt: string;
}

export function validateBackup(raw: unknown): BackupValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const counts: Record<string, number> = {};
  const b = raw as Partial<BackupFile>;
  if (!b || typeof b !== 'object') return { ok: false, errors: ['Arquivo não é um JSON válido.'], warnings, counts, exportedAt: '' };
  if (b.format !== BACKUP_FORMAT) errors.push('Arquivo não é um backup deste PDV.');
  if (typeof b.schemaVersion !== 'number') errors.push('Versão do esquema ausente.');
  else if (b.schemaVersion > SCHEMA_VERSION) errors.push(`Backup de versão mais nova (${b.schemaVersion}) que este aplicativo (${SCHEMA_VERSION}).`);
  if (!b.tables || typeof b.tables !== 'object') errors.push('Tabelas ausentes no arquivo.');
  else {
    for (const name of TABLE_NAMES) {
      const rows = (b.tables as Record<string, unknown>)[name];
      if (rows === undefined) {
        warnings.push(`Tabela "${name}" ausente (será importada vazia).`);
        counts[name] = 0;
        continue;
      }
      if (!Array.isArray(rows)) {
        errors.push(`Tabela "${name}" com formato inválido.`);
        continue;
      }
      counts[name] = rows.length;
      const pk = name === 'meta' ? 'key' : 'id';
      const ids = new Set<string>();
      for (const r of rows) {
        const k = (r as Record<string, unknown>)?.[pk];
        if (typeof k !== 'string' || !k) {
          errors.push(`Registro sem identificador em "${name}".`);
          break;
        }
        if (ids.has(k)) {
          errors.push(`Identificador duplicado em "${name}": ${k}`);
          break;
        }
        ids.add(k);
      }
      if (b.counts && typeof b.counts[name] === 'number' && b.counts[name] !== rows.length) errors.push(`Contagem divergente em "${name}" (arquivo pode estar incompleto).`);
    }
    const t = b.tables as Record<string, { id: string; productId?: string; skuId?: string }[]>;
    const skuIds = new Set((t.skus ?? []).map((s) => s.id));
    const prodIds = new Set((t.products ?? []).map((p) => p.id));
    const orphanSku = (t.skus ?? []).filter((s) => s.productId && !prodIds.has(s.productId)).length;
    if (orphanSku) errors.push(`${orphanSku} variação(ões) sem produto principal.`);
    const orphanMv = (t.stockMovements ?? []).filter((m) => m.skuId && !skuIds.has(m.skuId)).length;
    if (orphanMv) warnings.push(`${orphanMv} movimentação(ões) de estoque referenciam SKU inexistente.`);
    if (!(t.operators ?? []).length) errors.push('Backup sem operadores.');
  }
  return { ok: errors.length === 0, errors, warnings, counts, exportedAt: String(b.exportedAt ?? '') };
}

/** Substitui TODOS os dados locais pelo conteúdo do backup (após validação). */
export async function restoreBackup(raw: BackupFile, operatorId: string) {
  const v = validateBackup(raw);
  if (!v.ok) throw new Error('Backup inválido: ' + v.errors.join(' '));
  const images = await Promise.all(
    ((raw.tables.images ?? []) as { blob: string }[]).map(async (r) => ({ ...r, blob: await dataUrlToBlob(r.blob) })),
  );
  await db.transaction('rw', db.tables, async () => {
    for (const name of TABLE_NAMES) await db[name as TableName].clear();
    for (const name of TABLE_NAMES) {
      const rows = name === 'images' ? images : ((raw.tables[name] ?? []) as unknown[]);
      if (rows.length) await (db[name] as unknown as { bulkAdd(r: unknown[]): Promise<unknown> }).bulkAdd(rows);
    }
    await audit(operatorId, 'backup.restaurar', 'settings', 'store', `Backup de ${raw.exportedAt} restaurado`, v.counts);
  });
}

export async function storageInfo(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  if (!navigator.storage?.estimate) return null;
  const e = await navigator.storage.estimate();
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
  return { usage: e.usage ?? 0, quota: e.quota ?? 0, persisted };
}

export async function requestPersistence(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  return navigator.storage.persist();
}
