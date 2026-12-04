// Camada de armazenamento.
// Hoje os dados ficam no próprio navegador (IndexedDB).
// Para trocar por Supabase depois, basta criar outro objeto que siga a interface
// StorageAdapter (ex.: supabaseAdapter) e trocá-lo em `adapter` no final deste arquivo.
// O resto do sistema não precisa mudar.

export interface StorageAdapter {
  /** Carrega todas as coleções (listas de registros) e configurações. */
  loadAll(): Promise<Record<string, unknown>>;
  /** Salva uma coleção inteira (ou a configuração) pelo nome. */
  save(name: string, value: unknown): Promise<void>;
  /** Guarda um arquivo (imagem, PDF, etc.). */
  putFile(id: string, blob: Blob): Promise<void>;
  /** Busca um arquivo pelo id. */
  getFile(id: string): Promise<Blob | undefined>;
  /** Apaga um arquivo. */
  deleteFile(id: string): Promise<void>;
  /** Lista ids de todos os arquivos (usado no backup). */
  listFileIds(): Promise<string[]>;
  /** Apaga tudo. */
  clearAll(): Promise<void>;
}

const DB_VERSION = 1;

function openDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('dados')) db.createObjectStore('dados');
      if (!db.objectStoreNames.contains('arquivos')) db.createObjectStore('arquivos');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Cria um adaptador IndexedDB para um banco com o nome informado. */
export function createIndexedDbAdapter(dbName: string): StorageAdapter {
let dbPromise: Promise<IDBDatabase> | null = null;
const db = () => (dbPromise ??= openDb(dbName));

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const t = d.transaction(store, mode);
        const req = fn(t.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

return {
  async loadAll() {
    const d = await db();
    return new Promise((resolve, reject) => {
      const out: Record<string, unknown> = {};
      const t = d.transaction('dados', 'readonly');
      const cursor = t.objectStore('dados').openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (c) {
          out[String(c.key)] = c.value;
          c.continue();
        } else resolve(out);
      };
      cursor.onerror = () => reject(cursor.error);
    });
  },
  async save(name, value) {
    await tx('dados', 'readwrite', (s) => s.put(value, name));
  },
  async putFile(id, blob) {
    await tx('arquivos', 'readwrite', (s) => s.put(blob, id));
  },
  async getFile(id) {
    return tx<Blob | undefined>('arquivos', 'readonly', (s) => s.get(id));
  },
  async deleteFile(id) {
    await tx('arquivos', 'readwrite', (s) => s.delete(id));
  },
  async listFileIds() {
    const keys = await tx<IDBValidKey[]>('arquivos', 'readonly', (s) => s.getAllKeys());
    return keys.map(String);
  },
  async clearAll() {
    await tx('dados', 'readwrite', (s) => s.clear());
    await tx('arquivos', 'readwrite', (s) => s.clear());
  },
};
}

export const indexedDbAdapter: StorageAdapter = createIndexedDbAdapter('painel360');

export const adapter: StorageAdapter = indexedDbAdapter;
