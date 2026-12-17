// Entrada obrigatória pela nuvem: o banco principal do PDV é o Supabase (área "pdv").
// Nenhum aparelho usa o sistema sem estar ligado a uma loja na nuvem. O navegador guarda
// apenas uma cópia para o caixa continuar vendendo se a internet cair; tudo é enviado depois.
import { useEffect, useState } from 'react';
import { Cloud, DownloadCloud, LogIn, LogOut, RefreshCw, Store, UploadCloud } from 'lucide-react';
import { db } from '../data/db';
import { connectAsNewStore, getSyncStatus, joinStore, type RemoteStore } from '../sync/engine';
import { createStore, currentEmail, myStores, signIn, signOut, supabaseRemote } from '../sync/supabase';
import { startAutoSync } from '../sync/auto';
import { Alert, Button, Field, Input } from '../ui/kit';

export interface CloudGateProps {
  /** Este aparelho já tem uma loja configurada (dados ainda não enviados para a nuvem). */
  hasLocal: boolean;
  /** Mostra o cadastro inicial da loja; deve chamar `done` quando terminar. */
  renderSetup: (done: () => Promise<void>) => React.ReactNode;
}

export function CloudGate({ hasLocal, renderSetup }: CloudGateProps) {
  const [email, setEmail] = useState<string | null>(null);
  const [form, setForm] = useState({ email: '', password: '' });
  const [stores, setStores] = useState<RemoteStore[] | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [setup, setSetup] = useState(false);

  const loadStores = async () => {
    setErr('');
    try {
      setStores(await myStores());
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  useEffect(() => {
    currentEmail()
      .then((e) => {
        setEmail(e);
        if (e) void loadStores();
      })
      .catch(() => setEmail(''));
  }, []);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const doLogin = () =>
    run('login', async () => {
      await signIn(form.email, form.password);
      setForm({ email: '', password: '' });
      setEmail(await currentEmail());
      await loadStores();
    });

  const uploadThisDevice = () =>
    run('create', async () => {
      const settings = (await db.settings.toArray())[0];
      const name = settings?.storeName || 'Minha Loja';
      const id = await createStore(name);
      await connectAsNewStore(supabaseRemote, id, name);
      void startAutoSync();
    });

  const join = (s: RemoteStore) => {
    if (hasLocal && !window.confirm(`Os dados deste aparelho serão SUBSTITUÍDOS pelos da loja "${s.name}" que está na nuvem. Continuar?`)) return;
    void run('join:' + s.id, async () => {
      await joinStore(supabaseRemote, s.id, s.name);
      void startAutoSync();
      location.reload();
    });
  };

  if (setup)
    return (
      <>
        {renderSetup(async () => {
          // Se o envio falhar, volta para esta tela com o erro e o botão de enviar de novo.
          await uploadThisDevice();
          setSetup(false);
        })}
      </>
    );

  return (
    <div className="welcome">
      <div className="card stack lg" style={{ maxWidth: 640, width: '100%' }}>
        <div className="card hero" style={{ padding: 24 }}>
          <div className="row nowrap">
            <div className="brand-logo"><Cloud size={22} /></div>
            <div>
              <h1 style={{ fontSize: 24 }}>Entrar no PDV</h1>
              <p className="muted">Os dados da loja ficam na nuvem e você acessa de qualquer aparelho.</p>
            </div>
          </div>
        </div>

        {getSyncStatus().connected && !email && (
          <Alert tone="info">Este aparelho já está ligado à loja <b>{getSyncStatus().storeName}</b> na nuvem. Entre com a sua conta para continuar; nada do que está aqui é perdido.</Alert>
        )}
        {err && <Alert tone="danger">{err}</Alert>}

        {email === null ? (
          <div className="loading-screen" style={{ minHeight: 80 }}><div className="spinner" /></div>
        ) : !email ? (
          <div className="stack">
            <Alert tone="info">Entre com a sua conta do projeto Almatti no Supabase (a mesma do sistema de pedidos). Depois, os operadores do caixa entram com o PIN, como sempre.</Alert>
            <div className="grid cols-2">
              <Field label="E-mail"><Input type="email" autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoFocus /></Field>
              <Field label="Senha"><Input type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && form.email && form.password && doLogin()} /></Field>
            </div>
            <Button variant="primary" size="lg" loading={busy === 'login'} disabled={!form.email || !form.password} onClick={doLogin}><LogIn size={18} /> Entrar</Button>
          </div>
        ) : (
          <div className="stack">
            <div className="row between">
              <span className="small">Conta: <b>{email}</b></span>
              <Button size="sm" variant="ghost" onClick={async () => { await signOut(); setEmail(''); setStores(null); }}><LogOut size={14} /> Sair</Button>
            </div>
            {stores === null ? (
              err ? <div><Button size="sm" onClick={loadStores}><RefreshCw size={14} /> Tentar de novo</Button></div> : <p className="small muted">Carregando lojas…</p>
            ) : (
              <>
                {stores.map((s) => (
                  <div key={s.id} className="row between list-item" style={{ padding: 10 }}>
                    <span className="row nowrap"><Store size={16} /> <b>{s.name}</b> <span className="small muted">{s.records} registro(s)</span></span>
                    <Button size="sm" variant="primary" loading={busy === 'join:' + s.id} onClick={() => join(s)}><DownloadCloud size={14} /> Abrir esta loja</Button>
                  </div>
                ))}
                {!stores.length && <p className="small muted">Nenhuma loja na nuvem nesta conta ainda.</p>}
                {hasLocal && (
                  <div className="stack">
                    <Alert tone="warn">Este navegador tem uma loja com dados que ainda não estão na nuvem. Envie-os para a nuvem para não perdê-los e para acessar de qualquer lugar.</Alert>
                    <Button variant={stores.length ? 'default' : 'primary'} loading={busy === 'create'} onClick={uploadThisDevice}><UploadCloud size={16} /> Enviar os dados deste aparelho para a nuvem (nova loja)</Button>
                  </div>
                )}
                {!hasLocal && !stores.length && (
                  <Button variant="primary" onClick={() => setSetup(true)}><Store size={16} /> Criar a loja</Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
