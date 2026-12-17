import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Cloud, CloudOff, PanelLeftClose, PanelLeftOpen, Users } from 'lucide-react';
import { getSyncStatus, subscribeSync } from '../sync/engine';
import { getSessionEmail, signOut, subscribeSession } from '../sync/supabase';
import {
  BarChart3,
  Boxes,
  Calculator,
  FileInput,
  HandCoins,
  History,
  Keyboard,
  LogOut,
  Moon,
  Package,
  Settings,
  ShoppingCart,
  Sun,
  Wallet,
  BadgePercent,
} from 'lucide-react';
import { useApp, type Route } from './context';
import { fmtLongDate } from '../domain/dates';
import { Button, Initials, cx } from '../ui/kit';
import { setSessionOperator } from '../services/operators';

export const NAV: { route: Route; label: string; short: string; icon: ReactNode; group: string; key?: keyof ReturnType<typeof useApp>['settings']['shortcuts'] }[] = [
  { route: 'pdv', label: 'Vender', short: 'Vender', icon: <ShoppingCart size={19} />, group: 'Operação' },
  { route: 'caixa', label: 'Caixa', short: 'Caixa', icon: <Wallet size={19} />, group: 'Operação', key: 'cash' },
  { route: 'fiado', label: 'Contas de clientes', short: 'Contas', icon: <HandCoins size={19} />, group: 'Operação', key: 'customer' },
  { route: 'historico', label: 'Histórico', short: 'Histórico', icon: <History size={19} />, group: 'Operação', key: 'history' },
  { route: 'produtos', label: 'Produtos', short: 'Produtos', icon: <Package size={19} />, group: 'Catálogo' },
  { route: 'estoque', label: 'Estoque', short: 'Estoque', icon: <Boxes size={19} />, group: 'Catálogo' },
  { route: 'promocoes', label: 'Promoções', short: 'Promo', icon: <BadgePercent size={19} />, group: 'Catálogo' },
  { route: 'precificacao', label: 'Precificação', short: 'Preços', icon: <Calculator size={19} />, group: 'Catálogo' },
  { route: 'importar', label: 'Importar notas', short: 'Notas', icon: <FileInput size={19} />, group: 'Catálogo' },
  { route: 'relatorios', label: 'Relatórios', short: 'Relatórios', icon: <BarChart3 size={19} />, group: 'Gestão' },
  { route: 'config', label: 'Configurações', short: 'Config.', icon: <Settings size={19} />, group: 'Gestão' },
  { route: 'ajuda', label: 'Atalhos e ajuda', short: 'Ajuda', icon: <Keyboard size={19} />, group: 'Gestão', key: 'help' },
];

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="clock" aria-label="Data e hora atual">
      <span className="time">{now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
      <span className="date">{fmtLongDate(now)}</span>
    </div>
  );
}

function CloudPill({ onClick }: { onClick: () => void }) {
  const st = useSyncExternalStore(subscribeSync, getSyncStatus);
  const bad = !!st.error;
  const label = bad ? 'Nuvem: atenção' : st.pending ? `Nuvem: enviando ${st.pending}` : 'Nuvem: salvo';
  return (
    <button className={cx('pill-status', bad ? 'closed' : 'open')} onClick={onClick} title={st.error || `Loja na nuvem: ${st.storeName}`}>
      {bad ? <CloudOff size={16} /> : <Cloud size={16} />}
      <span className="hide-mobile">{label}</span>
    </button>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { route, go, settings, operator, session, theme, setTheme, confirm } = useApp();
  const current = NAV.find((n) => n.route === route);
  let lastGroup = '';
  const cloudEmail = useSyncExternalStore(subscribeSession, getSessionEmail);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('pdv.sidebar') === 'recolhido');
  const toggleSidebar = () => {
    const v = !collapsed;
    setCollapsed(v);
    try {
      localStorage.setItem('pdv.sidebar', v ? 'recolhido' : 'aberto');
    } catch {
      /* ignora */
    }
  };
  const [menu, setMenu] = useState<'' | 'side' | 'top'>('');
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.profile-menu, .profile-trigger')) setMenu('');
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu('');
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [menu]);
  const profileMenu = (where: 'side' | 'top') =>
    menu === where && (
      <div className={cx('profile-menu', where)} role="menu">
        <div className="pm-head">
          <div className="strong ellipsis">{operator?.name}</div>
          <div className="tiny muted ellipsis">{operator?.role === 'admin' ? 'Administrador' : 'Operador'} · {settings.terminalName}</div>
          {cloudEmail && <div className="tiny muted ellipsis" title={cloudEmail}>Conta: {cloudEmail}</div>}
        </div>
        <button role="menuitem" onClick={() => { setMenu(''); void logout(); }}><Users size={16} /> Trocar operador</button>
        <button role="menuitem" className="danger" onClick={() => { setMenu(''); void cloudLogout(); }}><CloudOff size={16} /> Sair da conta</button>
      </div>
    );
  const cloudLogout = async () => {
    const pending = getSyncStatus().pending;
    const ok = await confirm({
      title: 'Sair da conta da nuvem',
      message: `Sair da conta ${cloudEmail ?? ''} neste aparelho? Para usar o sistema de novo, será preciso entrar com e-mail e senha.${pending ? ` Ainda há ${pending} alteração(ões) aguardando envio: elas são enviadas quando você entrar de novo.` : ''}`,
    });
    if (ok) await signOut();
  };
  const logout = async () => {
    const ok = await confirm({ title: 'Trocar operador', message: 'Encerrar a identificação do operador neste terminal? O caixa continua aberto.' });
    if (ok) await setSessionOperator('');
  };
  return (
    <div className={cx('shell', collapsed && 'collapsed')}>
      <aside className="sidebar" aria-label="Menu principal">
        <div className="brand">
          <div className="brand-logo">P</div>
          <div>
            <div className="brand-name">
              PDV<span>.</span>
            </div>
            <div className="brand-sub ellipsis" style={{ maxWidth: 150 }}>
              {settings.storeName}
            </div>
          </div>
        </div>
        {NAV.map((n) => {
          const header = n.group !== lastGroup ? <div className="nav-group">{n.group}</div> : null;
          lastGroup = n.group;
          return (
            <div key={n.route} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'inherit' }}>
              {header}
              <button className={cx('nav-item', route === n.route && 'active')} onClick={() => go(n.route)} title={n.label} aria-current={route === n.route ? 'page' : undefined}>
                {n.icon}
                <span className="label">{n.label}</span>
                {n.key && settings.shortcutsEnabled && <span className="kbd">{settings.shortcuts[n.key]}</span>}
              </button>
            </div>
          );
        })}
        <div className="sidebar-foot">
          {menu === 'side' && createPortal(profileMenu('side'), document.body)}
          <div className="who">
            <button className="profile-trigger" onClick={() => setMenu(menu === 'side' ? '' : 'side')} title="Perfil: trocar operador ou sair da conta" aria-label="Abrir menu do perfil" aria-expanded={menu === 'side'}>
              <Initials name={operator?.name ?? '?'} sm />
            </button>
            <div className="detail grow" style={{ minWidth: 0 }}>
              <div className="strong ellipsis" style={{ color: '#fff' }}>
                {operator?.name}
              </div>
              <div className="tiny" style={{ color: '#8fb3d1' }}>
                {operator?.role === 'admin' ? 'Administrador' : 'Operador'} · {settings.terminalName}
              </div>
            </div>
            <button className="btn ghost icon sm detail profile-trigger" style={{ color: '#bdd8e9' }} onClick={() => setMenu(menu === 'side' ? '' : 'side')} title="Trocar operador ou sair da conta" aria-label="Abrir menu do perfil">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <Button variant="ghost" icon className="sidebar-toggle" onClick={toggleSidebar} aria-label={collapsed ? 'Abrir menu lateral' : 'Recolher menu lateral'} title={collapsed ? 'Abrir menu lateral' : 'Recolher menu lateral'} aria-pressed={collapsed}>
            {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          </Button>
          <h1 className="ellipsis">{current?.label}</h1>
          <div className="spacer" />
          <button className={cx('pill-status', session ? 'open' : 'closed')} onClick={() => go('caixa')} title="Situação do caixa">
            <span className={cx('dot', session && 'pulse')} />
            <span className="hide-mobile">{session ? `Caixa aberto` : 'Caixa fechado'}</span>
            <span className="only-mobile">{session ? 'Aberto' : 'Fechado'}</span>
          </button>
          <CloudPill onClick={() => go('config')} />
          <Clock />
          <Button variant="ghost" icon onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Alternar tema claro/escuro" title="Alternar tema">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </Button>
          <span className="only-mobile" style={{ position: 'relative' }}>
            <button className="profile-trigger" onClick={() => setMenu(menu === 'top' ? '' : 'top')} aria-label="Abrir menu do perfil" aria-expanded={menu === 'top'}>
              <Initials name={operator?.name ?? '?'} sm />
            </button>
            {profileMenu('top')}
          </span>
        </header>
        <main className="content">{children}</main>
      </div>
      <nav className="mobile-nav" aria-label="Menu">
        {NAV.map((n) => (
          <button key={n.route} className={cx(route === n.route && 'active')} onClick={() => go(n.route)}>
            {n.icon}
            {n.short}
          </button>
        ))}
      </nav>
    </div>
  );
}
