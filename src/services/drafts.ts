// Carrinho em andamento e vendas suspensas — salvos no IndexedDB a cada alteração,
// para que uma atualização de página ou queda de energia não perca a venda.
import { db, uid } from '../data/db';
import type { SaleDraft } from '../domain/types';
import { nowISO } from '../domain/dates';
import { audit, BusinessError } from './core';

export const CURRENT = 'current';

export function emptyDraft(operatorId = ''): SaleDraft {
  const t = nowISO();
  return { id: CURRENT, status: 'ativo', label: '', customerId: '', items: [], shares: [], payments: [], fiado: null, createdAt: t, updatedAt: t, operatorId };
}

export async function saveDraft(d: SaleDraft) {
  await db.drafts.put({ ...d, updatedAt: nowISO() });
}

export async function suspendDraft(operatorId: string, d: SaleDraft, label: string) {
  if (!d.items.length) throw new BusinessError('Carrinho vazio.');
  if (d.payments.length || d.fiado) throw new BusinessError('Esta venda já tem pagamentos registrados. Conclua ou remova os pagamentos antes de suspender.');
  const id = uid();
  await db.transaction('rw', db.drafts, db.audit, async () => {
    await db.drafts.put({ ...d, id, status: 'suspensa', label: label.trim() || `Venda suspensa ${new Date().toLocaleTimeString('pt-BR')}`, updatedAt: nowISO() });
    await db.drafts.put(emptyDraft(operatorId));
    await audit(operatorId, 'venda.suspender', 'draft', id, `Venda suspensa (${d.items.length} itens)`);
  });
}

export async function resumeDraft(operatorId: string, id: string) {
  await db.transaction('rw', db.drafts, db.audit, async () => {
    const cur = await db.drafts.get(CURRENT);
    if (cur && cur.items.length) throw new BusinessError('Finalize ou suspenda a venda atual antes de recuperar outra.');
    const d = await db.drafts.get(id);
    if (!d) throw new BusinessError('Venda suspensa não encontrada.');
    await db.drafts.delete(id);
    await db.drafts.put({ ...d, id: CURRENT, status: 'ativo', updatedAt: nowISO() });
    await audit(operatorId, 'venda.recuperar', 'draft', id, `Venda suspensa recuperada: ${d.label}`);
  });
}

export async function discardDraft(operatorId: string, id: string, reason: string) {
  await db.transaction('rw', db.drafts, db.audit, async () => {
    const d = await db.drafts.get(id);
    if (!d) return;
    if (id === CURRENT) await db.drafts.put(emptyDraft(operatorId));
    else await db.drafts.delete(id);
    if (d.items.length) await audit(operatorId, 'venda.descartar', 'draft', id, `Carrinho descartado (${d.items.length} itens). ${reason}`, d);
  });
}
