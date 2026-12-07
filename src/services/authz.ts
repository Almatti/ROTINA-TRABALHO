// Senha de autorização da proprietária (alteração de preço no PDV, promoções abaixo da margem mínima).
//
// Proteção:
//  - A senha NUNCA é gravada em texto: guardamos apenas PBKDF2-SHA256 (210.000 iterações) + sal.
//  - A senha inicial vem como hash pré-calculado (o texto da senha não aparece no código nem na interface).
//    Ao trocar, um sal aleatório novo é gerado.
//  - Após 5 tentativas erradas, a autorização fica bloqueada por 5 minutos.
//
// LIMITE HONESTO: no navegador, quem tem acesso ao dispositivo e às ferramentas de desenvolvedor
// pode ler o hash e testar senhas curtas offline. Isto é um controle operacional, não segurança forte.
// Antes do uso online, esta senha DEVE ser substituída por credencial segura no servidor
// (ver src/integrations/remote.ts e a flag `mustReplaceBeforeOnline`).
import { db } from '../data/db';
import { nowISO } from '../domain/dates';
import { audit, BusinessError } from './core';

export const OWNER_SECRET_KEY = 'auth.owner';
const FAILS_KEY = 'auth.owner.fails';
const ITERATIONS = 210_000;
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;

export interface OwnerSecret {
  algo: 'PBKDF2-SHA256';
  iterations: number;
  salt: string; // base64
  hash: string; // base64
  isDefault: boolean; // ainda é a senha inicial
  mustReplaceBeforeOnline: true;
  updatedAt: string;
}

/** Hash da senha inicial definida pela proprietária (texto não armazenado). */
const INITIAL_SECRET: Omit<OwnerSecret, 'updatedAt'> = {
  algo: 'PBKDF2-SHA256',
  iterations: ITERATIONS,
  salt: 'BhvLF5rmSzFl5G4Zo6CKtg==',
  hash: 'AGuHC9IVYuRYh/kE6TUxjTwznQ9KrUe2WrTW8w9vqQ4=',
  isDefault: true,
  mustReplaceBeforeOnline: true,
};

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

function equal(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

/** Garante que existe a senha (inicial) gravada. Chamado na abertura do app. */
export async function ensureOwnerSecret() {
  const cur = await db.meta.get(OWNER_SECRET_KEY);
  if (!cur) await db.meta.put({ key: OWNER_SECRET_KEY, value: { ...INITIAL_SECRET, updatedAt: nowISO() } });
}

export async function ownerSecretStatus(): Promise<{ isDefault: boolean; updatedAt: string; lockedUntil: number }> {
  const s = (await db.meta.get(OWNER_SECRET_KEY))?.value as OwnerSecret | undefined;
  const f = (await db.meta.get(FAILS_KEY))?.value as { count: number; until: number } | undefined;
  return { isDefault: s?.isDefault ?? true, updatedAt: s?.updatedAt ?? '', lockedUntil: f && f.until > Date.now() ? f.until : 0 };
}

/** Verifica a senha. Registra falhas e bloqueia após tentativas seguidas. */
export async function verifyOwnerPassword(password: string, context: { operatorId: string; why: string }): Promise<boolean> {
  await ensureOwnerSecret();
  const f = ((await db.meta.get(FAILS_KEY))?.value as { count: number; until: number } | undefined) ?? { count: 0, until: 0 };
  if (f.until > Date.now()) {
    const min = Math.ceil((f.until - Date.now()) / 60000);
    throw new BusinessError(`Autorização bloqueada por excesso de tentativas. Tente novamente em ${min} min.`);
  }
  const s = (await db.meta.get(OWNER_SECRET_KEY))!.value as OwnerSecret;
  const ok = password.length > 0 && equal(await derive(password, unb64(s.salt), s.iterations), unb64(s.hash));
  if (ok) {
    await db.meta.put({ key: FAILS_KEY, value: { count: 0, until: 0 } });
    return true;
  }
  const count = f.count + 1;
  const until = count >= MAX_FAILS ? Date.now() + LOCK_MS : 0;
  await db.meta.put({ key: FAILS_KEY, value: { count: until ? 0 : count, until } });
  await audit(context.operatorId, 'autorizacao.falha', 'auth', 'owner', `Senha de autorização incorreta (${context.why})${until ? ' – bloqueada por 5 min' : ''}`);
  return false;
}

export async function changeOwnerPassword(operatorId: string, current: string, next: string) {
  if (!/^\S{4,32}$/.test(next)) throw new BusinessError('A nova senha deve ter de 4 a 32 caracteres, sem espaços.');
  if (!(await verifyOwnerPassword(current, { operatorId, why: 'troca de senha' }))) throw new BusinessError('Senha atual incorreta.');
  if (current === next) throw new BusinessError('A nova senha deve ser diferente da atual.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(next, salt, ITERATIONS);
  const row: OwnerSecret = { algo: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: b64(salt), hash: b64(hash), isDefault: false, mustReplaceBeforeOnline: true, updatedAt: nowISO() };
  await db.transaction('rw', db.meta, db.audit, async () => {
    await db.meta.put({ key: OWNER_SECRET_KEY, value: row });
    await audit(operatorId, 'autorizacao.senha_alterada', 'auth', 'owner', 'Senha de autorização da proprietária alterada');
  });
}
