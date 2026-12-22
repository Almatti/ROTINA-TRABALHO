import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol } from '../data/store';
import type { Evento, Tarefa } from '../data/types';
import { FORMATOS, TIPOS_SERVICO } from '../lib/constants';
import { addDays, brl, fmtDateLong, fmtMonth, isoDate, parseDate, today } from '../lib/format';
import { go } from '../lib/nav';
import { Badge, Field, Modal, PageHeader, Select, confirmar } from '../components/ui';
import { TaskModal } from './Tarefas';

export const TIPOS_EVENTO: Record<Evento['tipo'], { label: string; cor: string }> = {
  reuniao: { label: 'Reunião', cor: '#3b6fb6' },
  evento: { label: 'Evento / entrega de chopp', cor: '#c77d22' },
  entrega: { label: 'Entrega / prazo', cor: '#6b5bc4' },
  pessoal: { label: 'Pessoal', cor: '#8a8a8a' },
  outro: { label: 'Outro', cor: '#2f7d6d' },
};

type Item = { id: string; data: string; hora?: string; titulo: string; cor: string; tipo: 'evento' | 'tarefa' | 'post' | 'conta' | 'etapa' | 'servico'; ref?: unknown };

export function useAgendaItens() {
  const eventos = useCol('eventos');
  const tarefas = useCol('tarefas');
  const posts = useCol('postagens');
  const lanc = useCol('lancamentos');
  const projetos = useCol('projetos');
  const servicos = useCol('servicos');
  return useMemo(() => {
    const out: Item[] = [];
    eventos.forEach((e) => out.push({ id: e.id, data: e.data, hora: e.hora, titulo: e.titulo, cor: TIPOS_EVENTO[e.tipo].cor, tipo: 'evento', ref: e }));
    tarefas.filter((t) => t.prazo && t.status !== 'feito').forEach((t) => out.push({ id: t.id, data: t.prazo!, hora: t.hora, titulo: '☐ ' + t.titulo, cor: '#6c4fd8', tipo: 'tarefa', ref: t }));
    posts.filter((p) => p.data).forEach((p) => out.push({ id: p.id, data: p.data!, hora: p.hora, titulo: `📱 ${FORMATOS[p.formato]}: ${p.titulo}`, cor: '#c2557a', tipo: 'post', ref: p }));
    lanc.filter((l) => !l.pago && l.vencimento).forEach((l) =>
      out.push({ id: l.id, data: l.vencimento!, titulo: `${l.tipo === 'despesa' ? '💸 Pagar' : '💰 Receber'}: ${l.descricao} (${brl(l.valor)})`, cor: l.tipo === 'despesa' ? '#c23b3b' : '#3f8a35', tipo: 'conta', ref: l }),
    );
    projetos.forEach((p) =>
      p.etapas.filter((e) => e.prazo && !e.feito).forEach((e) => out.push({ id: e.id, data: e.prazo!, titulo: `◆ ${p.nome}: ${e.titulo}`, cor: p.cor, tipo: 'etapa', ref: p })),
    );
    servicos.filter((s) => s.status === 'agendado' || s.status === 'confirmado').forEach((s) =>
      out.push({ id: s.id, data: s.data, hora: s.hora, titulo: `🚚 ${TIPOS_SERVICO[s.tipo]}: ${s.clienteNome || 'sem cliente'}`, cor: '#c77d22', tipo: 'servico', ref: s }),
    );
    return out.sort((a, b) => (a.hora ?? '99').localeCompare(b.hora ?? '99'));
  }, [eventos, tarefas, posts, lanc, projetos, servicos]);
}

const novoEvento = (data: string): Omit<Evento, 'id' | 'createdAt' | 'updatedAt'> => ({ titulo: '', data, local: '', tipo: 'reuniao', notas: '' });

export function EventoModal({ ev, onClose }: { ev: Evento | null; onClose: () => void }) {
  const eventos = useCol('eventos');
  const e = ev ? eventos.find((x) => x.id === ev.id) ?? ev : null;
  if (!e) return null;
  const up = (patch: Partial<Evento>) => updateItem('eventos', e.id, patch);
  return (
    <Modal
      open
      title="Compromisso"
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" onClick={() => confirmar() && (removeItem('eventos', e.id), onClose())}>
            <Trash2 size={16} /> Apagar
          </button>
          <button className="btn primary" onClick={onClose}>
            Pronto
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Título" full>
          <input value={e.titulo} autoFocus onChange={(x) => up({ titulo: x.target.value })} />
        </Field>
        <Field label="Data">
          <input type="date" value={e.data} onChange={(x) => up({ data: x.target.value })} />
        </Field>
        <Field label="Tipo">
          <Select value={e.tipo} onChange={(v) => up({ tipo: v })} options={Object.fromEntries(Object.entries(TIPOS_EVENTO).map(([k, v]) => [k, v.label]))} />
        </Field>
        <Field label="Início">
          <input type="time" value={e.hora ?? ''} onChange={(x) => up({ hora: x.target.value || undefined })} />
        </Field>
        <Field label="Fim">
          <input type="time" value={e.horaFim ?? ''} onChange={(x) => up({ horaFim: x.target.value || undefined })} />
        </Field>
        <Field label="Local" full>
          <input value={e.local} onChange={(x) => up({ local: x.target.value })} />
        </Field>
        <Field label="Notas" full>
          <textarea rows={3} value={e.notas} onChange={(x) => up({ notas: x.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

const DOW = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export default function Agenda() {
  const itens = useAgendaItens();
  const [mes, setMes] = useState(() => today().slice(0, 7));
  const [sel, setSel] = useState(today());
  const [ev, setEv] = useState<Evento | null>(null);
  const [task, setTask] = useState<Tarefa | null>(null);

  const [y, m] = mes.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = addDays(isoDate(first), -((first.getDay() + 6) % 7));
  const dias = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const porDia = useMemo(() => {
    const map: Record<string, Item[]> = {};
    itens.forEach((it) => (map[it.data] ??= []).push(it));
    return map;
  }, [itens]);

  const mudarMes = (d: number) => {
    const nd = new Date(y, m - 1 + d, 1);
    setMes(isoDate(nd).slice(0, 7));
  };

  const abrir = (it: Item) => {
    if (it.tipo === 'evento') setEv(it.ref as Evento);
    else if (it.tipo === 'tarefa') setTask(it.ref as Tarefa);
    else if (it.tipo === 'post') go('postagens');
    else if (it.tipo === 'conta') go('contabil');
    else if (it.tipo === 'servico') go('equipe/rotas');
    else go('projetos/' + (it.ref as { id: string }).id);
  };

  const doDia = porDia[sel] ?? [];
  const titulo = fmtMonth(mes);

  return (
    <>
      <PageHeader
        title="Agenda"
        subtitle="Compromissos, prazos de tarefas, postagens e contas a pagar/receber num só calendário."
        actions={
          <button className="btn primary" onClick={() => setEv(addItem('eventos', novoEvento(sel)))}>
            <Plus size={16} /> Compromisso
          </button>
        }
      />
      <div className="row between mb">
        <div className="row gap-s">
          <button className="icon-btn" onClick={() => mudarMes(-1)} aria-label="Mês anterior">
            <ChevronLeft />
          </button>
          <h2 style={{ minWidth: 150, textAlign: 'center' }}>{titulo}</h2>
          <button className="icon-btn" onClick={() => mudarMes(1)} aria-label="Próximo mês">
            <ChevronRight />
          </button>
        </div>
        <button
          className="btn small"
          onClick={() => {
            setMes(today().slice(0, 7));
            setSel(today());
          }}
        >
          Hoje
        </button>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
        <div className="cal">
          {DOW.map((d) => (
            <div key={d} className="cal-dow">
              {d}
            </div>
          ))}
          {dias.map((d) => {
            const its = porDia[d] ?? [];
            const fora = d.slice(0, 7) !== mes;
            return (
              <div key={d} className={`cal-day ${fora ? 'out' : ''} ${d === today() ? 'today' : ''} ${d === sel ? 'sel' : ''}`} onClick={() => setSel(d)}>
                <span className="cal-num">{parseDate(d).getDate()}</span>
                {its.slice(0, 3).map((it) => (
                  <span key={it.tipo + it.id} className="cal-ev" style={{ background: it.cor + '22', color: it.cor }}>
                    {it.hora ? it.hora + ' ' : ''}
                    {it.titulo}
                  </span>
                ))}
                {its.length > 3 && <span className="cal-more">+{its.length - 3}</span>}
                <span className="cal-dots">
                  {its.slice(0, 6).map((it) => (
                    <i key={it.tipo + it.id} style={{ background: it.cor }} />
                  ))}
                </span>
              </div>
            );
          })}
        </div>
        <div className="card">
          <div className="card-head">
            <h2>{fmtDateLong(sel)}</h2>
            <button className="btn small" onClick={() => setEv(addItem('eventos', novoEvento(sel)))}>
              <Plus size={14} /> Adicionar
            </button>
          </div>
          {doDia.length === 0 && <p className="muted">Nada marcado neste dia.</p>}
          <div className="list">
            {doDia.map((it) => (
              <div key={it.tipo + it.id} className="list-item click" onClick={() => abrir(it)}>
                <span className="dot" style={{ background: it.cor }} />
                {it.hora && (
                  <span className="muted small" style={{ minWidth: 44 }}>
                    {it.hora}
                  </span>
                )}
                <span className="grow">{it.titulo}</span>
                <Badge>{{ evento: 'Compromisso', tarefa: 'Tarefa', post: 'Postagem', conta: 'Financeiro', etapa: 'Etapa', servico: 'Rota' }[it.tipo]}</Badge>
              </div>
            ))}
          </div>
        </div>
      </div>
      <EventoModal ev={ev} onClose={() => setEv(null)} />
      <TaskModal task={task} onClose={() => setTask(null)} />
    </>
  );
}

