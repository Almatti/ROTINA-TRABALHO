import { useEffect, useState, type ReactNode } from 'react';
import {
  LayoutDashboard, Wallet, Store, Landmark, ArrowUpFromLine, ArrowDownToLine, Truck, UserRound, Package, FileText,
  Megaphone, TrendingUp, Target, BarChart3, FileCog, Settings, ChevronsLeft, ChevronsRight, Menu, X, Sun, Moon, Lock, ArrowLeft, Building2,
} from 'lucide-react';
import { ToastHost } from '../components/ui';
import { initFin, setFinConfig, trocarEmpresa, useEmpresas, useFinConfig, useEmpresaAtiva, sha256 } from './db';
import { completarRecorrencias } from './ops';
import { DialogHost } from './ui';
import Painel from './pages/Painel';
import Financeiro from './pages/Financeiro';
import CaixaPage from './pages/Caixa';
import ContasPage from './pages/Contas';
import Titulos from './pages/Titulos';
import { Fornecedores, Freelancers, Produtos } from './pages/Cadastros';
import Fiscal from './pages/Fiscal';
import Marketing from './pages/Marketing';
import Investimentos from './pages/Investimentos';
import Estrategia from './pages/Estrategia';
import Relatorios from './pages/Relatorios';
import Conversor from './pages/Conversor';
import ConfigFin, { PrimeiraEmpresa } from './pages/ConfigFin';
import './fin.css';

type Item = { path: string; label: string; icon: ReactNode };
export const FIN_NAV: Item[] = [
  { path: 'painel', label: 'Painel inicial', icon: <LayoutDashboard size={18} /> },
  { path: 'financeiro', label: 'Financeiro', icon: <Wallet size={18} /> },
  { path: 'caixa', label: 'Caixa diário', icon: <Store size={18} /> },
  { path: 'contas', label: 'Contas e carteiras', icon: <Landmark size={18} /> },
  { path: 'pagar', label: 'Contas a pagar', icon: <ArrowUpFromLine size={18} /> },
  { path: 'receber', label: 'Contas a receber', icon: <ArrowDownToLine size={18} /> },
  { path: 'fornecedores', label: 'Fornecedores', icon: <Truck size={18} /> },
  { path: 'freelancers', label: 'Freelancers', icon: <UserRound size={18} /> },
  { path: 'produtos', label: 'Produtos e catálogo', icon: <Package size={18} /> },
  { path: 'fiscal', label: 'Fiscal', icon: <FileText size={18} /> },
  { path: 'marketing', label: 'Marketing', icon: <Megaphone size={18} /> },
  { path: 'investimentos', label: 'Investimentos', icon: <TrendingUp size={18} /> },
  { path: 'estrategia', label: 'Estratégia e planejamento', icon: <Target size={18} /> },
  { path: 'relatorios', label: 'Relatórios', icon: <BarChart3 size={18} /> },
  { path: 'conversor', label: 'Conversor PDF → OFX', icon: <FileCog size={18} /> },
  { path: 'config', label: 'Configurações', icon: <Settings size={18} /> },
];
const BOTTOM = ['painel', 'financeiro', 'caixa', 'pagar'];

export const finGo = (p: string) => (window.location.hash = '/fin/' + p);

function useFinReady() {
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    initFin().then(() => setOk(true)).catch((e) => setErr(String(e)));
  }, []);
  return { ok, err };
}

function Bloqueio({ onOk }: { onOk: () => void }) {
  const cfg = useFinConfig();
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState('');
  return (
    <div className="lock">
      <form
        className="lock-card"
        onSubmit={async (e) => {
          e.preventDefault();
          if ((await sha256(pin)) === cfg.pinHash) {
            sessionStorage.setItem('fin-ok', cfg.pinHash);
            onOk();
          } else setErro('PIN incorreto.');
        }}
      >
        <div className="lock-icon"><Lock size={26} /></div>
        <h1>Gestão Financeira</h1>
        <p className="muted">Digite o PIN de acesso.</p>
        <input type="password" inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} aria-label="PIN" />
        {erro && <p className="bad small">{erro}</p>}
        <button className="btn primary block">Entrar</button>
        <a className="small muted" href="#/inicio">Voltar ao Painel 360</a>
      </form>
    </div>
  );
}

export default function FinApp({ sub }: { sub: string }) {
  const { ok, err } = useFinReady();
  const cfg = useFinConfig();
  const empresas = useEmpresas();
  const ativa = useEmpresaAtiva();
  const [menu, setMenu] = useState(false);
  const [liberado, setLiberado] = useState(false);
  const page = sub || 'painel';

  useEffect(() => {
    document.body.classList.add('fx-body');
    document.body.dataset.fxTheme = cfg.tema;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', cfg.tema === 'claro' ? '#F9F9F9' : '#000000');
    return () => {
      document.body.classList.remove('fx-body');
      delete document.body.dataset.fxTheme;
    };
  }, [cfg.tema]);
  useEffect(() => setMenu(false), [sub]);
  useEffect(() => {
    if (ok && ativa) completarRecorrencias();
  }, [ok, ativa?.id]);

  if (err) return <div className="fx"><p style={{ padding: 24 }}>Não foi possível abrir o banco de dados: {err}</p></div>;
  if (!ok) return <div className="fx fx-loading">Carregando…</div>;
  if (cfg.pinHash && !liberado && sessionStorage.getItem('fin-ok') !== cfg.pinHash)
    return <div className={`fx theme-${cfg.tema}`}><Bloqueio onOk={() => setLiberado(true)} /></div>;
  if (!empresas.length || !ativa)
    return (
      <div className={`fx theme-${cfg.tema}`}>
        <PrimeiraEmpresa />
        <DialogHost />
        <ToastHost />
      </div>
    );

  let content: ReactNode;
  switch (page) {
    case 'financeiro': content = <Financeiro />; break;
    case 'caixa': content = <CaixaPage />; break;
    case 'contas': content = <ContasPage />; break;
    case 'pagar': content = <Titulos tipo="despesa" />; break;
    case 'receber': content = <Titulos tipo="receita" />; break;
    case 'fornecedores': content = <Fornecedores />; break;
    case 'freelancers': content = <Freelancers />; break;
    case 'produtos': content = <Produtos />; break;
    case 'fiscal': content = <Fiscal />; break;
    case 'marketing': content = <Marketing />; break;
    case 'investimentos': content = <Investimentos />; break;
    case 'estrategia': content = <Estrategia />; break;
    case 'relatorios': content = <Relatorios />; break;
    case 'conversor': content = <Conversor />; break;
    case 'config': content = <ConfigFin />; break;
    default: content = <Painel />;
  }

  const recolhido = cfg.menuRecolhido;
  const usuario = cfg.usuarios.find((u) => u.id === cfg.usuarioAtivoId);

  return (
    <div className={`fx theme-${cfg.tema} ${recolhido ? 'collapsed' : ''}`}>
      <aside className={`fx-side ${menu ? 'open' : ''}`} aria-label="Menu principal">
        <div className="fx-side-top">
          <div className="fx-logo" title="Gestão Financeira">
            <span>G</span>
          </div>
          {!recolhido && (
            <div className="fx-brand">
              <strong>Gestão Financeira</strong>
              <small>multiempresa</small>
            </div>
          )}
          <button className="fx-round only-desk" onClick={() => setFinConfig({ menuRecolhido: !recolhido })} aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'} title={recolhido ? 'Expandir menu' : 'Recolher menu'}>
            {recolhido ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
          </button>
          <button className="fx-round only-mob" onClick={() => setMenu(false)} aria-label="Fechar menu"><X size={16} /></button>
        </div>

        <div className="fx-emp" title="Empresa ativa">
          <Building2 size={16} />
          {recolhido ? (
            <i className="dot" style={{ background: ativa.cor }} />
          ) : (
            <select value={ativa.id} onChange={(e) => trocarEmpresa(e.target.value)} aria-label="Trocar empresa">
              {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
          )}
        </div>

        <nav className="fx-nav">
          {FIN_NAV.map((it) => (
            <a key={it.path} href={`#/fin/${it.path}`} className={page === it.path ? 'on' : ''} title={recolhido ? it.label : undefined} aria-current={page === it.path ? 'page' : undefined}>
              <span className="ic">{it.icon}</span>
              <span className="lb">{it.label}</span>
            </a>
          ))}
        </nav>

        <div className="fx-side-foot">
          {!recolhido && usuario && (
            <select value={cfg.usuarioAtivoId} onChange={(e) => setFinConfig({ usuarioAtivoId: e.target.value })} aria-label="Usuário atual" title="Quem está usando (registrado no histórico)">
              {cfg.usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}{u.papel === 'admin' ? ' (admin)' : ''}</option>)}
            </select>
          )}
          <div className="row gap-s">
            <button className="fx-round" onClick={() => setFinConfig({ tema: cfg.tema === 'claro' ? 'escuro' : 'claro' })} aria-label="Alternar tema" title="Alternar claro/escuro">
              {cfg.tema === 'claro' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            {cfg.pinHash && (
              <button className="fx-round" title="Bloquear" aria-label="Bloquear" onClick={() => { sessionStorage.removeItem('fin-ok'); setLiberado(false); window.location.reload(); }}>
                <Lock size={16} />
              </button>
            )}
            <a className="fx-round" href="#/inicio" title="Voltar ao Painel 360" aria-label="Voltar ao Painel 360"><ArrowLeft size={16} /></a>
          </div>
        </div>
      </aside>
      {menu && <div className="fx-scrim" onClick={() => setMenu(false)} />}

      <header className="fx-topbar">
        <button className="fx-round" onClick={() => setMenu(true)} aria-label="Abrir menu"><Menu size={18} /></button>
        <select value={ativa.id} onChange={(e) => trocarEmpresa(e.target.value)} aria-label="Trocar empresa">
          {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
        </select>
        <button className="fx-round" onClick={() => setFinConfig({ tema: cfg.tema === 'claro' ? 'escuro' : 'claro' })} aria-label="Alternar tema">
          {cfg.tema === 'claro' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </header>

      <main className="fx-main" key={ativa.id}>{content}</main>

      <nav className="fx-bottom" aria-label="Atalhos">
        {BOTTOM.map((p) => {
          const it = FIN_NAV.find((x) => x.path === p)!;
          return (
            <a key={p} href={`#/fin/${p}`} className={page === p ? 'on' : ''} aria-label={it.label} title={it.label}>
              {it.icon}
            </a>
          );
        })}
        <button onClick={() => setMenu(true)} aria-label="Mais"><Menu size={18} /></button>
      </nav>

      <DialogHost />
      <ToastHost />
    </div>
  );
}
