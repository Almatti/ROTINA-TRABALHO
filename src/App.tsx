import { useEffect, useState, type ReactNode } from 'react';
import {
  Home, CheckSquare, FolderKanban, CalendarDays, Repeat, Megaphone, Instagram, Users, BarChart3,
  BookMarked, StickyNote, Target, ClipboardList, Calculator, FileText, Wrench, Settings, Menu, Plus, X, UsersRound,
} from 'lucide-react';
import { useConfig } from './data/store';
import { ThemeToggle, ToastHost } from './components/ui';
import { QuickAdd } from './components/QuickAdd';
import Inicio from './pages/Inicio';
import Tarefas from './pages/Tarefas';
import Projetos from './pages/Projetos';
import ProjetoDetalhe from './pages/ProjetoDetalhe';
import Agenda from './pages/Agenda';
import RotinaPage from './pages/Rotina';
import Postagens from './pages/Postagens';
import Simulador from './pages/Simulador';
import CRM from './pages/CRM';
import Metricas from './pages/Metricas';
import Biblioteca from './pages/Biblioteca';
import Notas from './pages/Notas';
import Contabil from './pages/Contabil';
import Orcamentos from './pages/Orcamentos';
import Ferramentas from './pages/Ferramentas';
import Config from './pages/Config';
import Leads from './pages/Leads';
import BriefingPage from './pages/Briefing';
import Equipe from './pages/Equipe';
import Funcionario from './pages/Funcionario';

type NavItem = { path: string; label: string; icon: ReactNode };
const NAV: { grupo: string; itens: NavItem[] }[] = [
  { grupo: '', itens: [{ path: 'inicio', label: 'Início', icon: <Home size={18} /> }, { path: 'equipe', label: 'Equipe virtual', icon: <UsersRound size={18} /> }] },
  {
    grupo: 'Organizar',
    itens: [
      { path: 'tarefas', label: 'Tarefas', icon: <CheckSquare size={18} /> },
      { path: 'projetos', label: 'Projetos', icon: <FolderKanban size={18} /> },
      { path: 'agenda', label: 'Agenda', icon: <CalendarDays size={18} /> },
      { path: 'rotina', label: 'Rotina e semana', icon: <Repeat size={18} /> },
      { path: 'briefing', label: 'Briefing', icon: <ClipboardList size={18} /> },
    ],
  },
  {
    grupo: 'Marketing',
    itens: [
      { path: 'postagens', label: 'Postagens', icon: <Megaphone size={18} /> },
      { path: 'simulador', label: 'Simulador Instagram', icon: <Instagram size={18} /> },
      { path: 'leads', label: 'Leads', icon: <Target size={18} /> },
      { path: 'crm', label: 'Clientes (CRM)', icon: <Users size={18} /> },
      { path: 'metricas', label: 'Métricas', icon: <BarChart3 size={18} /> },
    ],
  },
  {
    grupo: 'Biblioteca',
    itens: [
      { path: 'biblioteca', label: 'Prompts e links', icon: <BookMarked size={18} /> },
      { path: 'notas', label: 'Bloco de notas', icon: <StickyNote size={18} /> },
    ],
  },
  {
    grupo: 'Dinheiro',
    itens: [
      { path: 'contabil', label: 'Contábil', icon: <Calculator size={18} /> },
      { path: 'orcamentos', label: 'Orçamentos', icon: <FileText size={18} /> },
      { path: 'ferramentas', label: 'Ferramentas', icon: <Wrench size={18} /> },
    ],
  },
  { grupo: '', itens: [{ path: 'config', label: 'Configurações', icon: <Settings size={18} /> }] },
];

const BOTTOM = ['inicio', 'tarefas', 'agenda', 'postagens'];

function useHashRoute() {
  const get = () => window.location.hash.replace(/^#\/?/, '') || 'inicio';
  const [route, setRoute] = useState(get);
  useEffect(() => {
    const on = () => {
      setRoute(get());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export default function App() {
  const route = useHashRoute();
  const cfg = useConfig();
  const [menu, setMenu] = useState(false);
  const [quick, setQuick] = useState(false);
  const [section, param, aba] = route.split('/');

  useEffect(() => {
    const root = document.documentElement;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', cfg.tema === 'escuro' ? '#110a22' : '#6c4fd8');
    if (cfg.tema === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', cfg.tema === 'escuro' ? 'dark' : 'light');
  }, [cfg.tema]);

  useEffect(() => setMenu(false), [route]);

  let page: ReactNode;
  switch (section) {
    case 'tarefas': page = <Tarefas />; break;
    case 'projetos': page = param ? <ProjetoDetalhe id={param} /> : <Projetos />; break;
    case 'agenda': page = <Agenda />; break;
    case 'rotina': page = <RotinaPage />; break;
    case 'postagens': page = <Postagens />; break;
    case 'simulador': page = <Simulador />; break;
    case 'crm': page = <CRM />; break;
    case 'metricas': page = <Metricas />; break;
    case 'biblioteca': page = <Biblioteca />; break;
    case 'notas': page = <Notas />; break;
    case 'contabil': page = <Contabil />; break;
    case 'orcamentos': page = <Orcamentos />; break;
    case 'ferramentas': page = <Ferramentas />; break;
    case 'config': page = <Config />; break;
    case 'leads': page = <Leads />; break;
    case 'briefing': page = <BriefingPage id={param} />; break;
    case 'equipe': page = param ? <Funcionario key={param} id={param} aba={aba} /> : <Equipe />; break;
    default: page = <Inicio />;
  }

  const all = NAV.flatMap((g) => g.itens);

  return (
    <div className="app">
      <aside className={`sidebar ${menu ? 'open' : ''}`}>
        <div className="brand">
          <img src="/icone.svg" alt="" width={30} height={30} />
          <div>
            <strong>Painel 360</strong>
            <small>{cfg.empresa}</small>
          </div>
          <span style={{ marginLeft: 'auto' }}>
            <ThemeToggle />
          </span>
          <button className="icon-btn only-mobile" onClick={() => setMenu(false)} aria-label="Fechar menu">
            <X size={20} />
          </button>
        </div>
        <nav>
          {NAV.map((g, i) => (
            <div key={i} className="nav-group">
              {g.grupo && <span className="nav-title">{g.grupo}</span>}
              {g.itens.map((it) => (
                <a key={it.path} href={`#/${it.path}`} className={section === it.path || (!section && it.path === 'inicio') ? 'nav-item active' : 'nav-item'}>
                  {it.icon}
                  <span>{it.label}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}

      <main className="main">{page}</main>

      <button className="fab" onClick={() => setQuick(true)} aria-label="Adicionar rápido">
        <Plus size={26} />
      </button>

      <nav className="bottom-nav">
        {BOTTOM.map((p) => {
          const it = all.find((x) => x.path === p)!;
          return (
            <a key={p} href={`#/${p}`} className={section === p || (!section && p === 'inicio') ? 'active' : ''}>
              {it.icon}
              <span>{it.label}</span>
            </a>
          );
        })}
        <button onClick={() => setMenu(true)}>
          <Menu size={18} />
          <span>Menu</span>
        </button>
      </nav>

      <QuickAdd open={quick} onClose={() => setQuick(false)} />
      <ToastHost />
    </div>
  );
}
