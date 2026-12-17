// Conexão com o Supabase (projeto "Almatti's Project", espaço SEPARADO "pdv").
// O app só enxerga o schema pdv: não lê nem grava nenhuma tabela do ERP (schema public).
// A chave abaixo é a chave PÚBLICA (publishable) do projeto, feita para ficar no navegador;
// quem protege os dados são as regras de acesso (RLS) por loja no banco.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PushRow, Remote, RemoteRow, RemoteStore } from './engine';

export const SUPABASE_URL = 'https://vqklluhzbxngsjpopzxw.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_gG5EAcSXOWk9aPHX1fxxcg_Sm_TCwMa';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, 'pdv', 'pdv'>;
let client: Client | null = null;
export function sb(): Client {
  if (!client)
    client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      db: { schema: 'pdv' },
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'pdv-varejo-auth' },
    }) as Client;
  return client;
}

/** Traduz erros técnicos para mensagens em português. */
export function friendly(e: unknown): Error {
  const err = e as { message?: string; code?: string } | null;
  const msg = err?.message ?? String(e);
  if (err?.code === 'PGRST106' || /schema must be one of|Invalid schema/i.test(msg))
    return new Error('A área "pdv" ainda não está liberada na API do Supabase. No painel do Supabase: Project Settings → Data API → Exposed schemas → adicione "pdv" e salve.');
  if (/Invalid login credentials/i.test(msg)) return new Error('E-mail ou senha incorretos.');
  if (/Email not confirmed/i.test(msg)) return new Error('Este e-mail ainda não foi confirmado no Supabase.');
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return new Error('Sem conexão com a internet (ou o Supabase está fora do ar). O PDV continua funcionando neste aparelho.');
  if (/JWT expired|not authenticated|Entre com sua conta/i.test(msg)) return new Error('Sessão expirada. Entre novamente com sua conta.');
  return new Error(msg);
}

async function call<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T | null> {
  let res: { data: T | null; error: unknown };
  try {
    res = await p;
  } catch (e) {
    throw friendly(e);
  }
  if (res.error) throw friendly(res.error);
  return res.data;
}

export const supabaseRemote: Remote = {
  async push(storeId: string, device: string, rows: PushRow[]) {
    await call(sb().rpc('push', { p_store: storeId, p_device: device, p_rows: rows }));
  },
  async clear(storeId: string, tables: string[], ts: number, device: string) {
    await call(sb().rpc('clear_tables', { p_store: storeId, p_tables: tables, p_ts: ts, p_device: device }));
  },
  async pull(storeId: string, sinceISO: string | null, offset: number, limit: number) {
    let q = sb().from('records').select('tbl,id,data,deleted,client_ts,updated_at').eq('store_id', storeId);
    if (sinceISO) q = q.gte('updated_at', sinceISO);
    const rows = await call(q.order('updated_at').order('tbl').order('id').range(offset, offset + limit - 1));
    return (rows ?? []) as RemoteRow[];
  },
};

// ---------- Conta (somente contas JÁ existentes; o PDV não cria contas) ----------
export async function signIn(email: string, password: string) {
  let res;
  try {
    res = await sb().auth.signInWithPassword({ email: email.trim(), password });
  } catch (e) {
    throw friendly(e);
  }
  if (res.error) throw friendly(res.error);
}
export async function signOut() {
  // Tenta encerrar a sessão também no servidor; sem internet, sai pelo menos neste aparelho.
  try {
    const { error } = await sb().auth.signOut();
    if (!error) return;
  } catch {
    /* sem conexão */
  }
  await sb().auth.signOut({ scope: 'local' });
}
export async function currentEmail(): Promise<string> {
  const { data } = await sb().auth.getSession();
  return data.session?.user.email ?? '';
}
export async function myStores(): Promise<RemoteStore[]> {
  return ((await call(sb().rpc('my_stores'))) ?? []) as RemoteStore[];
}
export async function createStore(name: string): Promise<string> {
  const id = await call<string>(sb().rpc('create_store', { p_name: name }));
  if (!id) throw new Error('A nuvem não devolveu o código da loja.');
  return id;
}

// ---------- Sessão da conta (para a tela de entrada) ----------
// undefined = ainda lendo; '' = sem conta; texto = e-mail da conta.
let sessionEmail: string | undefined;
const sessionSubs = new Set<() => void>();
let watching = false;
function setSessionEmail(e: string) {
  if (e === sessionEmail) return;
  sessionEmail = e;
  sessionSubs.forEach((f) => f());
}
export function getSessionEmail() {
  return sessionEmail;
}
export function subscribeSession(fn: () => void) {
  sessionSubs.add(fn);
  if (!watching) {
    watching = true;
    // A sessão fica guardada no aparelho: funciona também sem internet.
    sb().auth.getSession().then(({ data }) => setSessionEmail(data.session?.user.email ?? ''), () => setSessionEmail(''));
    sb().auth.onAuthStateChange((_ev, session) => setSessionEmail(session?.user.email ?? ''));
  }
  return () => void sessionSubs.delete(fn);
}
