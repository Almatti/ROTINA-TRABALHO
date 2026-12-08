// Tela da nuvem (Supabase): entrar com a conta existente, criar/usar a loja na nuvem e ver a sincronização.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Cloud, CloudOff, LogIn, LogOut, RefreshCw, Store, UploadCloud, DownloadCloud } from 'lucide-react';
import { db } from '../data/db';
import { connectAsNewStore, disconnectSync, getSyncStatus, joinStore, subscribeSync, syncNow, type RemoteStore } from '../sync/engine';
import { createStore, currentEmail, myStores, signIn, signOut, supabaseRemote } from '../sync/supabase';
import { startAutoSync } from '../sync/auto';
import { fmtDateTime } from '../domain/dates';
import { Alert, Badge, Button, Card, Field, Input } from '../ui/kit';

export interface CloudPanelProps {
  /** 'config' = aparelho já configurado; 'welcome' = aparelho novo, só pode entrar numa loja existente. */
  mode: 'config' | 'welcome';
  ask: (title: string, message: string) => Promise<boolean>;
  notify: (tone: 'success' | 'warn' | 'info', msg: string) => void;
  canManage: boolean;
  onJoined?: () => void;
}

export function CloudPanel({ mode, ask, notify, canManage, onJoined }: CloudPanelProps) {
  const st = useSyncExternalStore(subscribeSync, getSyncStatus);
  const [email, setEmail] = useState<string | null>(null);
  const [form, setForm] = useState({ email: '', password: '' });
  const [stores, setStores] = useState<RemoteStore[] | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const loadStores = async () => {
    try {
      setStores(await myStores());
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  useEffect(() => {
    currentEmail().then((e) => {
      setEmail(e);
      if (e && !getSyncStatus().connected) void loadStores();
    });
  }, []);

  const doLogin = async () => {
    setBusy('login');
    setErr('');
    try {
      await signIn(form.email, form.password);
      setForm({ email: '', password: '' });
      const e = await currentEmail();
      setEmail(e);
      if (!getSyncStatus().connected) await loadStores();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const doCreate = async () => {
    const settings = (await db.settings.toArray())[0];
    const name = settings?.storeName || 'Minha Loja';
    if (!(await ask('Criar a loja na nuvem', `Os dados deste aparelho (${name}) serão enviados para a nuvem, numa área só do PDV, separada do sistema de pedidos. Depois disso, outros aparelhos poderão entrar nesta loja.`))) return;
    setBusy('create');
    setErr('');
    try {
      const id = await createStore(name);
      await connectAsNewStore(supabaseRemote, id, name);
      void startAutoSync();
      notify('success', 'Loja criada na nuvem e dados enviados.');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const doJoin = async (s: RemoteStore) => {
    const msg = mode === 'welcome'
      ? `Este aparelho vai baixar todos os dados da loja "${s.name}" (produtos, clientes, vendas, operadores e configurações).`
      : `Os dados ATUAIS deste aparelho serão SUBSTITUÍDOS pelos da loja "${s.name}" na nuvem. Exporte um backup antes se tiver algo só aqui.`;
    if (!(await ask('Usar esta loja neste aparelho', msg))) return;
    setBusy('join:' + s.id);
    setErr('');
    try {
      await joinStore(supabaseRemote, s.id, s.name);
      void startAutoSync();
      notify('success', `Aparelho ligado à loja "${s.name}".`);
      onJoined?.();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const doSync = async () => {
    setBusy('sync');
    await syncNow(supabaseRemote);
    setBusy('');
    const s = getSyncStatus();
    if (s.error) notify('warn', s.error);
    else notify('success', 'Sincronizado.');
  };

  const doDisconnect = async () => {
    if (!(await ask('Desligar da nuvem', 'Este aparelho para de sincronizar. Os dados continuam aqui e na nuvem. Alterações ainda não enviadas deste aparelho serão descartadas da fila.'))) return;
    await disconnectSync();
    notify('info', 'Aparelho desligado da nuvem.');
    void loadStores();
  };

  const doLogout = async () => {
    await signOut();
    setEmail('');
    setStores(null);
  };

  return (
    <Card title={<span className="row nowrap"><Cloud size={18} /> Nuvem (Supabase)</span>} sub="Área própria do PDV no projeto Almatti, separada do sistema de pedidos">
      <div className="stack">
        {err && <Alert tone="danger">{err}</Alert>}

        {st.connected ? (
          <>
            <div className="row">
              <Badge tone={st.error ? 'warn' : 'ok'}>{st.error ? 'Com aviso' : 'Sincronizando'}</Badge>
              <span className="small">Loja: <b>{st.storeName}</b></span>
              {email && <span className="small muted">Conta: {email}</span>}
            </div>
            <div className="small muted">
              Última sincronização: <b>{st.lastSyncAt ? fmtDateTime(st.lastSyncAt) : '—'}</b> · Alterações aguardando envio: <b>{st.pending}</b>
            </div>
            {st.error && <Alert tone="warn">{st.error}</Alert>}
            {!email && <Alert tone="warn">Sessão da nuvem encerrada neste aparelho. Entre novamente para continuar sincronizando (o PDV segue funcionando normalmente).</Alert>}
            <div className="row">
              <Button variant="primary" loading={busy === 'sync' || st.syncing} onClick={doSync}><RefreshCw size={16} /> Sincronizar agora</Button>
              {canManage && <Button variant="ghost" onClick={doDisconnect}><CloudOff size={16} /> Desligar este aparelho</Button>}
            </div>
          </>
        ) : (
          <p className="small muted">
            {mode === 'welcome'
              ? 'Entre com a sua conta para baixar a loja que já está na nuvem.'
              : 'Com a nuvem, os dados ficam guardados no Supabase e iguais em todos os aparelhos (computador, tablet e celular). Sem internet o PDV continua funcionando e envia depois.'}
          </p>
        )}

        {!email && (
          <div className="stack">
            <Alert tone="info">Use a sua conta que <b>já existe</b> no projeto Almatti (a mesma do sistema de pedidos). O PDV não cria contas novas, para não misturar com aquele sistema. Os operadores do caixa continuam entrando com o PIN.</Alert>
            <div className="grid cols-2">
              <Field label="E-mail"><Input type="email" autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field label="Senha"><Input type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && doLogin()} /></Field>
            </div>
            <div><Button variant="primary" loading={busy === 'login'} disabled={!form.email || !form.password} onClick={doLogin}><LogIn size={16} /> Entrar</Button></div>
          </div>
        )}

        {email && !st.connected && (
          <div className="stack">
            <div className="row between"><span className="small">Conta: <b>{email}</b></span><Button size="sm" variant="ghost" onClick={doLogout}><LogOut size={14} /> Sair da conta</Button></div>
            {stores === null ? (err ? <div><Button size="sm" onClick={loadStores}><RefreshCw size={14} /> Tentar de novo</Button></div> : <p className="small muted">Carregando lojas…</p>) : (
              <>
                {stores.map((s) => (
                  <div key={s.id} className="row between list-item" style={{ padding: 10 }}>
                    <span className="row nowrap"><Store size={16} /> <b>{s.name}</b> <span className="small muted">{s.records} registro(s) · {s.role === 'owner' ? 'dono(a)' : 'acesso'}</span></span>
                    {canManage && <Button size="sm" loading={busy === 'join:' + s.id} onClick={() => doJoin(s)}><DownloadCloud size={14} /> Usar neste aparelho</Button>}
                  </div>
                ))}
                {!stores.length && <p className="small muted">Nenhuma loja na nuvem ainda.</p>}
                {mode === 'config' && canManage && (
                  <div><Button variant="primary" loading={busy === 'create'} onClick={doCreate}><UploadCloud size={16} /> Criar a loja na nuvem com os dados deste aparelho</Button></div>
                )}
                {mode === 'welcome' && !stores.length && <Alert tone="info">Primeiro configure o PDV no aparelho principal e crie a loja na nuvem em Configurações → Integrações.</Alert>}
              </>
            )}
          </div>
        )}
        {email && st.connected && <div><Button size="sm" variant="ghost" onClick={doLogout}><LogOut size={14} /> Sair da conta da nuvem</Button></div>}
      </div>
    </Card>
  );
}
