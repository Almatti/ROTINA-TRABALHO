// Utilidades compartilhadas pelos serviços: auditoria, configurações, contadores e erros.
import { db, uid } from '../data/db';
import type { AuditLog, StoreSettings } from '../domain/types';
import { nowISO } from '../domain/dates';

export class BusinessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BusinessError';
  }
}

export function audit(operatorId: string, action: string, entity: string, entityId: string, summary: string, data: unknown = null) {
  const row: AuditLog = { id: uid(), at: nowISO(), operatorId, action, entity, entityId, summary, data };
  return db.audit.add(row);
}

export const DEFAULT_SHORTCUTS = {
  help: 'F1',
  search: 'F2',
  pay: 'F3',
  newSale: 'F4',
  history: 'F5',
  cash: 'F6',
  customer: 'F7',
};

export function defaultSettings(): StoreSettings {
  return {
    id: 'store',
    storeName: 'Minha Loja',
    legalName: '',
    cnpj: '',
    ie: '',
    uf: '',
    city: '',
    address: '',
    phone: '',
    regime: '',
    terminalName: 'CAIXA-01',
    minMarginBp: 3000,
    targetMarginBp: 4000,
    allowNegativeStock: true,
    fiadoRequiresAdmin: true,
    maxDiscountBpWithoutAdmin: 1000,
    allowPromoStacking: false,
    shortcutsEnabled: true,
    shortcuts: { ...DEFAULT_SHORTCUTS },
    fiscal: {
      nfceEnabled: false,
      ambiente: 'nao_configurado',
      credenciamentoStatus: 'desconhecido',
      certificadoStatus: 'desconhecido',
      cscStatus: 'desconhecido',
      contadorNome: '',
      contadorContato: '',
      observacoes: '',
      cfopVendaPadrao: '',
      cstCsosnPadrao: '',
    },
    updatedAt: nowISO(),
  };
}

export async function getSettings(): Promise<StoreSettings> {
  const s = await db.settings.get('store');
  if (!s) return defaultSettings();
  const d = defaultSettings();
  return { ...d, ...s, shortcuts: { ...d.shortcuts, ...s.shortcuts }, fiscal: { ...d.fiscal, ...s.fiscal } };
}

export async function saveSettings(operatorId: string, patch: Partial<StoreSettings>) {
  const cur = await getSettings();
  const next: StoreSettings = { ...cur, ...patch, id: 'store', updatedAt: nowISO() };
  next.fiscal.nfceEnabled = false;
  await db.transaction('rw', db.settings, db.audit, async () => {
    await db.settings.put(next);
    await audit(operatorId, 'config.alterar', 'settings', 'store', 'Configurações da loja alteradas', patch);
  });
  return next;
}

/** Próximo número sequencial (dentro de uma transação que inclua db.meta). */
export async function nextCounter(key: string): Promise<number> {
  const row = await db.meta.get(key);
  const n = (typeof row?.value === 'number' ? row.value : 0) + 1;
  await db.meta.put({ key, value: n });
  return n;
}

export async function sha256(text: string): Promise<string> {
  if (!text) return '';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pdv:' + text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Mensagem amigável para falhas de armazenamento (cota, modo privado, etc.). */
export function storageErrorMessage(e: unknown): string {
  if (e instanceof BusinessError) return e.message;
  const name = (e as { name?: string })?.name ?? '';
  const inner = (e as { inner?: { name?: string } })?.inner?.name ?? '';
  if (name === 'QuotaExceededError' || inner === 'QuotaExceededError')
    return 'Sem espaço de armazenamento no navegador. Exporte um backup e remova imagens grandes.';
  if (name === 'InvalidStateError' || name === 'DatabaseClosedError' || name === 'OpenFailedError')
    return 'O armazenamento local está indisponível (modo anônimo ou bloqueado pelo navegador). Os dados não puderam ser gravados.';
  if (name === 'ConstraintError') return 'Registro duplicado: já existe um item com esse identificador.';
  return (e as Error)?.message || 'Erro inesperado ao gravar os dados.';
}
