import { useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DatabaseZap, Lock, Sparkles } from 'lucide-react';
import { db } from '../data/db';
import { initialize } from '../data/seed';
import { requestPersistence } from '../data/backup';
import { AppProvider, useApp } from './context';
import { Shell } from './Shell';
import { useShortcuts } from './hooks';
import { setSessionOperator, verifyPin } from '../services/operators';
import { storageErrorMessage } from '../services/core';
import { ensureSystemData } from '../services/system';
import { Alert, Button, Field, Initials, Input, Switch } from '../ui/kit';
import { PdvPage } from '../pages/pdv/PdvPage';
import { CloudPanel } from '../pages/CloudPanel';
import { CaixaPage } from '../pages/CaixaPage';
import { ProdutosPage } from '../pages/ProdutosPage';
import { EstoquePage } from '../pages/EstoquePage';
import { PrecificacaoPage } from '../pages/PrecificacaoPage';
import { ImportarPage } from '../pages/ImportarPage';
import { FiadoPage } from '../pages/FiadoPage';
import { PromocoesPage } from '../pages/PromocoesPage';
import { HistoricoPage } from '../pages/HistoricoPage';
import { RelatoriosPage } from '../pages/RelatoriosPage';
import { ConfigPage } from '../pages/ConfigPage';
import { AjudaPage } from '../pages/AjudaPage';

export function App() {
  const [dbError, setDbError] = useState('');
  useEffect(() => {
    db.open()
      .then(() => ensureSystemData())
      .catch((e) => setDbError(storageErrorMessage(e)));
    requestPersistence().catch(() => undefined);
  }, []);
  const operatorsCount = useLiveQuery(() => db.operators.count(), []);
  if (dbError)
    return (
      <div className="welcome">
        <div className="card stack">
          <h2>Armazenamento indisponível</h2>
          <Alert tone="danger">{dbError}</Alert>
          <p className="muted small">O PDV guarda os dados no IndexedDB do navegador. Saia do modo anônimo, libere o armazenamento do site e recarregue.</p>
        </div>
      </div>
    );
  if (operatorsCount === undefined) return <div className="loading-screen"><div className="spinner" /></div>;
  if (operatorsCount === 0) return <Welcome />;
  return (
    <AppProvider>
      <Gate />
    </AppProvider>
  );
}

function Welcome() {
  const [storeName, setStoreName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [pin, setPin] = useState('');
  const [demo, setDemo] = useState(false);
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [cloud, setCloud] = useState(false);
  if (cloud)
    return (
      <div className="welcome">
        <div className="stack lg" style={{ maxWidth: 720, width: '100%' }}>
          <CloudPanel mode="welcome" canManage ask={async (title, message) => window.confirm(`${title}\n\n${message}`)} notify={() => undefined} onJoined={() => location.reload()} />
          <Button variant="ghost" onClick={() => setCloud(false)}>Voltar e configurar este aparelho do zero</Button>
        </div>
      </div>
    );
  return (
    <div className="welcome">
      <div className="card stack lg">
        <div className="card hero" style={{ padding: 24 }}>
          <div className="row nowrap">
            <div className="brand-logo">P</div>
            <div>
              <h1 style={{ fontSize: 26 }}>Bem-vinda ao PDV</h1>
              <p className="muted">Configuração inicial – tudo fica salvo neste navegador.</p>
            </div>
          </div>
        </div>
        <Alert tone="info" icon={<DatabaseZap size={18} />}>
          O PDV grava neste aparelho e funciona sem internet. Para ter os mesmos dados em vários aparelhos, ligue a nuvem depois em Configurações → Integrações; se a loja já está na nuvem, use o botão "Já uso o PDV em outro aparelho" abaixo.</Alert>
        <div className="grid cols-2">
          <Field label="Nome da loja">
            <Input value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Minha Loja" autoFocus />
          </Field>
          <Field label="Seu nome (administrador)">
            <Input value={adminName} onChange={(e) => setAdminName(e.target.value)} placeholder="Administrador" />
          </Field>
        </div>
        <Field label="PIN do administrador (opcional, 4 a 8 dígitos)" hint="Usado para autorizar fiado, descontos altos e cancelamentos. Não é uma senha de segurança forte.">
          <Input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} />
        </Field>
        <Switch checked={demo} onChange={setDemo} label="Carregar produtos de demonstração (só para treinar; deixe desligado para uso real)" />
        {demo && <Switch checked={history} onChange={setHistory} label="Gerar 30 dias de vendas fictícias para testar relatórios" />}
        {err && <Alert tone="danger">{err}</Alert>}
        <Button
          variant="primary"
          size="lg"
          loading={busy}
          onClick={async () => {
            if (pin && pin.length < 4) return setErr('O PIN deve ter pelo menos 4 dígitos.');
            setBusy(true);
            try {
              await initialize({ storeName, adminName, pin, demo, demoHistory: demo && history });
            } catch (e) {
              setErr(storageErrorMessage(e));
              setBusy(false);
            }
          }}
        >
          <Sparkles size={18} /> Começar
        </Button>
        <Button variant="ghost" onClick={() => setCloud(true)}>Já uso o PDV em outro aparelho (baixar da nuvem)</Button>
      </div>
    </div>
  );
}

function OperatorLogin() {
  const { operators, settings } = useApp();
  const [sel, setSel] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const active = operators.filter((o) => o.active);
  const op = active.find((o) => o.id === sel);
  const enter = async () => {
    if (!op) return;
    if (!(await verifyPin(op, pin))) return setErr('PIN incorreto.');
    await setSessionOperator(op.id);
  };
  return (
    <div className="welcome">
      <div className="card stack lg">
        <div>
          <h2>{settings.storeName}</h2>
          <p className="muted">Quem vai operar o {settings.terminalName}?</p>
        </div>
        <div className="stack">
          {active.map((o) => (
            <button key={o.id} className="list-item" style={{ cursor: 'pointer', borderColor: sel === o.id ? 'var(--sky-300)' : undefined }} onClick={() => { setSel(o.id); setPin(''); setErr(''); }}>
              <Initials name={o.name} />
              <div className="grow" style={{ textAlign: 'left' }}>
                <div className="strong">{o.name}</div>
                <div className="tiny muted">{o.role === 'admin' ? 'Administrador' : 'Operador'}{o.code ? ` · ${o.code}` : ''}</div>
              </div>
              {o.pinHash && <Lock size={16} className="muted" />}
            </button>
          ))}
        </div>
        {op?.pinHash && (
          <Field label="PIN" error={err}>
            <Input type="password" inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && enter()} />
          </Field>
        )}
        <Button variant="primary" size="lg" disabled={!op} onClick={enter}>
          Entrar
        </Button>
        <p className="tiny muted">Identificação local simples. A autenticação com login e permissões por usuário será ativada na etapa de integração.</p>
      </div>
    </div>
  );
}

function Gate() {
  const { operator, route, go } = useApp();
  useShortcuts({
    help: () => go('ajuda'),
    history: () => go('historico'),
    cash: () => go('caixa'),
    customer: () => go('fiado'),
    ...(route !== 'pdv' ? { search: () => go('pdv'), pay: () => go('pdv'), newSale: () => go('pdv') } : {}),
  });
  if (!operator) return <OperatorLogin />;
  const pages: Record<string, ReactNode> = {
    pdv: <PdvPage />,
    caixa: <CaixaPage />,
    produtos: <ProdutosPage />,
    estoque: <EstoquePage />,
    precificacao: <PrecificacaoPage />,
    importar: <ImportarPage />,
    fiado: <FiadoPage />,
    promocoes: <PromocoesPage />,
    historico: <HistoricoPage />,
    relatorios: <RelatoriosPage />,
    config: <ConfigPage />,
    ajuda: <AjudaPage />,
  };
  return <Shell>{pages[route]}</Shell>;
}
