// Estado central do sistema. Mantém tudo em memória e grava no armazenamento (adapter)
// a cada mudança. As telas usam os hooks useCol / useConfig.
import { useSyncExternalStore } from 'react';
import { adapter } from './adapter';
import type { Base, CollectionName, Collections, Config, FileRef, ItemOf } from './types';
import { defaultConfig } from './seed';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const nowIso = () => new Date().toISOString();

const COLS: CollectionName[] = [
  'projetos', 'tarefas', 'eventos', 'postagens', 'rotinas', 'focos', 'contatos', 'orcamentos',
  'ferramentas', 'metricas', 'metasMetricas', 'prompts', 'favoritos', 'referencias', 'notas',
  'lancamentos', 'produtos', 'leads', 'briefings',
  'estoque', 'barris', 'servicos', 'documentos', 'decisoesEquipe',
];

type State = Collections & { config: Config };

let state: State = Object.fromEntries(COLS.map((c) => [c, []])) as unknown as State;
state.config = defaultConfig();
const listeners = new Set<() => void>();
let ready = false;

function emit() {
  listeners.forEach((l) => l());
}

export async function initStore(): Promise<boolean> {
  const all = await adapter.loadAll();
  const isNew = Object.keys(all).length === 0;
  const next = { ...state } as State;
  for (const c of COLS) if (Array.isArray(all[c])) (next as any)[c] = all[c];
  if (all.config) next.config = { ...defaultConfig(), ...(all.config as Config) };
  state = next;
  ready = true;
  emit();
  return isNew;
}

export const isReady = () => ready;

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useCol<K extends CollectionName>(name: K): Collections[K] {
  return useSyncExternalStore(subscribe, () => state[name]);
}

export function useConfig(): Config {
  return useSyncExternalStore(subscribe, () => state.config);
}

export function getCol<K extends CollectionName>(name: K): Collections[K] {
  return state[name];
}
export const getConfig = () => state.config;

function setCol<K extends CollectionName>(name: K, items: Collections[K]) {
  state = { ...state, [name]: items };
  emit();
  adapter.save(name, items).catch((e) => console.error('Erro ao salvar', name, e));
}

type NewItem<K extends CollectionName> = Omit<ItemOf<K>, keyof Base> & Partial<Base>;

export function addItem<K extends CollectionName>(name: K, data: NewItem<K>): ItemOf<K> {
  const item = { id: uid(), createdAt: nowIso(), updatedAt: nowIso(), ...data } as ItemOf<K>;
  setCol(name, [...(state[name] as any[]), item] as Collections[K]);
  return item;
}

export function updateItem<K extends CollectionName>(name: K, id: string, patch: Partial<ItemOf<K>>) {
  setCol(
    name,
    (state[name] as any[]).map((it) => (it.id === id ? { ...it, ...patch, updatedAt: nowIso() } : it)) as Collections[K],
  );
}

export function removeItem<K extends CollectionName>(name: K, id: string) {
  setCol(name, (state[name] as any[]).filter((it) => it.id !== id) as Collections[K]);
}

export function setConfig(patch: Partial<Config>) {
  state = { ...state, config: { ...state.config, ...patch } };
  emit();
  adapter.save('config', state.config).catch(console.error);
}

// ---------- Arquivos ----------

export async function saveFile(file: File | Blob, name?: string): Promise<FileRef> {
  const id = uid();
  await adapter.putFile(id, file);
  return { id, name: name ?? (file as File).name ?? 'arquivo', type: file.type, size: file.size };
}

const urlCache = new Map<string, string>();
export async function fileUrl(id: string): Promise<string | undefined> {
  if (urlCache.has(id)) return urlCache.get(id);
  const blob = await adapter.getFile(id);
  if (!blob) return undefined;
  const url = URL.createObjectURL(blob);
  urlCache.set(id, url);
  return url;
}

export async function deleteFile(id: string) {
  urlCache.delete(id);
  await adapter.deleteFile(id);
}

// ---------- Backup ----------

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}

export async function exportBackup(incluirArquivos: boolean): Promise<Blob> {
  const arquivos: Record<string, string> = {};
  if (incluirArquivos) {
    for (const id of await adapter.listFileIds()) {
      const b = await adapter.getFile(id);
      if (b) arquivos[id] = await blobToDataUrl(b);
    }
  }
  const data = { versao: 1, exportadoEm: nowIso(), dados: state, arquivos };
  return new Blob([JSON.stringify(data)], { type: 'application/json' });
}

export async function importBackup(text: string) {
  const data = JSON.parse(text);
  if (!data?.dados) throw new Error('Arquivo de backup inválido');
  await adapter.clearAll();
  for (const [id, dataUrl] of Object.entries<string>(data.arquivos ?? {})) {
    const blob = await (await fetch(dataUrl)).blob();
    await adapter.putFile(id, blob);
  }
  for (const c of COLS) await adapter.save(c, data.dados[c] ?? []);
  await adapter.save('config', { ...defaultConfig(), ...data.dados.config });
  urlCache.clear();
  await initStore();
}

export async function resetAll() {
  await adapter.clearAll();
  urlCache.clear();
  state = Object.fromEntries(COLS.map((c) => [c, []])) as unknown as State;
  state.config = defaultConfig();
  await adapter.save('config', state.config);
  emit();
}

export async function loadSeed(seed: Partial<Collections>) {
  for (const c of COLS) if (seed[c]) setCol(c, seed[c] as any);
  await adapter.save('config', state.config);
}
