import { useState } from 'react';
import { FolderKanban, Plus } from 'lucide-react';
import { addItem, useCol } from '../data/store';
import type { Projeto } from '../data/types';
import { AREAS } from '../lib/constants';
import { fmtDate, relDay } from '../lib/format';
import { go } from '../lib/nav';
import { Badge, Empty, PageHeader, Progress } from '../components/ui';

export const STATUS_PROJ: Record<Projeto['status'], string> = {
  planejamento: 'Planejamento',
  andamento: 'Em andamento',
  pausado: 'Pausado',
  concluido: 'Concluído',
};

export function novoProjeto(): Omit<Projeto, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    nome: 'Novo projeto', area: 'marketing', status: 'planejamento', cliente: '', descricao: '', cor: '#2f7d6d',
    metas: [], etapas: [], checklist: [], aprovacoes: [], links: [], anexos: [], comentarios: [],
    branding: { paleta: [], fontes: [], elementos: [], fotos: [], tomDeVoz: '', regras: '' },
  };
}

export function progressoProjeto(p: Projeto, tarefasFeitas: number, tarefasTotal: number) {
  const partes = p.etapas.length + tarefasTotal;
  if (!partes) return 0;
  return ((p.etapas.filter((e) => e.feito).length + tarefasFeitas) / partes) * 100;
}

export default function Projetos() {
  const projetos = useCol('projetos');
  const tarefas = useCol('tarefas');
  const [filtro, setFiltro] = useState<'ativos' | 'concluido' | 'todos'>('ativos');
  const lista = projetos
    .filter((p) => (filtro === 'todos' ? true : filtro === 'concluido' ? p.status === 'concluido' : p.status !== 'concluido'))
    .sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999'));

  return (
    <>
      <PageHeader
        title="Projetos"
        subtitle="Campanhas, branding, trade, eventos: cada projeto com metas, etapas, tarefas, aprovações e arquivos."
        actions={
          <button className="btn primary" onClick={() => go('projetos/' + addItem('projetos', novoProjeto()).id)}>
            <Plus size={16} /> Novo projeto
          </button>
        }
      />
      <div className="toolbar">
        {(['ativos', 'concluido', 'todos'] as const).map((f) => (
          <button key={f} className={`chip ${filtro === f ? 'active' : ''}`} onClick={() => setFiltro(f)}>
            {f === 'ativos' ? 'Ativos' : f === 'concluido' ? 'Concluídos' : 'Todos'}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <Empty icon={<FolderKanban size={32} />} title="Nenhum projeto aqui" text="Crie um projeto para organizar uma campanha, um branding ou uma ação de trade." />
      ) : (
        <div className="cards">
          {lista.map((p) => {
            const ts = tarefas.filter((t) => t.projetoId === p.id);
            const feitas = ts.filter((t) => t.status === 'feito').length;
            const prog = progressoProjeto(p, feitas, ts.length);
            const pend = p.aprovacoes.filter((a) => a.status === 'pendente').length;
            return (
              <a key={p.id} href={`#/projetos/${p.id}`} className="card" style={{ textDecoration: 'none', color: 'inherit', borderTop: `4px solid ${p.cor}` }}>
                <div className="row between gap-s">
                  <h2 className="ellipsis">{p.nome}</h2>
                  <Badge>{STATUS_PROJ[p.status]}</Badge>
                </div>
                <div className="kcard-meta mt">
                  <Badge cor={AREAS[p.area].cor}>{AREAS[p.area].label}</Badge>
                  {p.cliente && <span>{p.cliente}</span>}
                  {p.prazo && <span>Prazo: {fmtDate(p.prazo)}{relDay(p.prazo) !== fmtDate(p.prazo) ? ` (${relDay(p.prazo)})` : ''}</span>}
                </div>
                <div className="row gap-s mt small muted">
                  <Progress value={prog} cor={p.cor} />
                  <span>{Math.round(prog)}%</span>
                </div>
                <div className="kcard-meta mt">
                  <span>
                    {feitas}/{ts.length} tarefas
                  </span>
                  <span>
                    {p.etapas.filter((e) => e.feito).length}/{p.etapas.length} etapas
                  </span>
                  {pend > 0 && <Badge cor="#c77d22">{pend} aprovação(ões) pendente(s)</Badge>}
                </div>
              </a>
            );
          })}
        </div>
      )}
    </>
  );
}
