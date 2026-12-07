// Operadores locais. Identificação simples por PIN (hash). Autenticação robusta, sessões
// e permissões multiusuário serão providas pelo Supabase Auth na etapa de integração.
import { db, uid } from '../data/db';
import type { Operator } from '../domain/types';
import { nowISO } from '../domain/dates';
import { audit, BusinessError, sha256 } from './core';

export const SESSION_KEY = 'session.operatorId';

export async function saveOperator(actorId: string, op: Partial<Operator> & { name: string; role: Operator['role'] }, pin?: string) {
  if (!op.name.trim()) throw new BusinessError('Informe o nome do operador.');
  if (pin && !/^\d{4,8}$/.test(pin)) throw new BusinessError('O PIN deve ter de 4 a 8 dígitos.');
  const pinHash = pin ? await sha256(pin) : op.pinHash ?? '';
  const row: Operator = { id: op.id ?? uid(), name: op.name.trim(), code: op.code ?? '', role: op.role, pinHash, active: op.active ?? true, createdAt: op.createdAt ?? nowISO() };
  await db.transaction('rw', db.operators, db.audit, async () => {
    if (row.role !== 'admin' || !row.active) {
      const admins = await db.operators.filter((o) => o.role === 'admin' && o.active && o.id !== row.id).count();
      if (admins === 0) throw new BusinessError('É preciso manter pelo menos um administrador ativo.');
    }
    await db.operators.put(row);
    await audit(actorId || row.id, 'operador.salvar', 'operator', row.id, `Operador: ${row.name} (${row.role})`);
  });
  return row;
}

export async function verifyPin(op: Operator, pin: string): Promise<boolean> {
  if (!op.pinHash) return true;
  return (await sha256(pin)) === op.pinHash;
}

export async function setSessionOperator(id: string) {
  await db.meta.put({ key: SESSION_KEY, value: id });
  if (id) await audit(id, 'operador.entrar', 'operator', id, 'Operador identificado no terminal');
}
