import { useMemo, useState } from 'react';
import { Check, CheckSquare, LayoutGrid, List, MessageSquare, Paperclip, Plus, Trash2, CalendarClock } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol } from '../data/store';
import type { Tarefa, TaskStatus } from '../data/types';
import { AREAS, PRIORIDADES, TASK_STATUS } from '../lib/constants';
import { diffDays, relDay, today } from '../lib/format';
import { nowIso as nowStamp } from '../data/store';
import { Attachments, Badge, CheckListEditor, Comments, Empty, Field, Modal, PageHeader, Select, Tabs, confirmar, toast } from '../components/ui';

export function novaTarefa(p: Partial<Tarefa> = {}): Omit<Tarefa, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    titulo: '', descricao: '', area: 'marketing', status: 'afazer', prioridade: 'media',
    subtarefas: [], comentarios: [], anexos: [], etiquetas: [], ...p,
  };
}

export function toggleFeita(t: Tarefa) {
  const feito = t.status !== 'feito';
  updateItem('tarefas', t.id, { status: feito ? 'feito' : 'afazer', concluidaEm: feito ? nowStamp() : undefined });
}

export function TaskRow({ t, onOpen }: { t: Tarefa; onOpen: (t: Tarefa) => void }) {
  const projetos = useCol('projetos');
  const proj = projetos.find((p) => p.id === t.projetoId);
  const atrasada = t.prazo && t.status !== 'feito' && diffDays(t.prazo, today()) < 0;
  const subs = t.subtarefas.length;
  return (
    <div className={`task ${t.status === 'feito' ? 'done' : ''}`}>
      <button className={`check round ${t.status === 'feito' ? 'on' : ''}`} onClick={() => toggleFeita(t)} aria-label="Concluir">
        {t.status === 'feito' && <Check size={14} />}
      </button>
      <div className="task-body" onClick={() => onOpen(t)}>
        <div className="task-title">{t.titulo || 'Sem título'}</div>
        <div className="kcard-meta">
          {t.prazo && (
            <span className={atrasada ? 'bad' : ''}>
              <CalendarClock size={12} /> {relDay(t.prazo)}
              {t.hora ? ` ${t.hora}` : ''}
            </span>
          )}
          {t.prioridade !== 'media' && <Badge cor={PRIORIDADES[t.prioridade].cor}>{PRIORIDADES[t.prioridade].label}</Badge>}
          <Badge cor={AREAS[t.area].cor}>{AREAS[t.area].label}</Badge>
          {proj && <span>📁 {proj.nome}</span>}
          {subs > 0 && (
            <span>
              <CheckSquare size={12} /> {t.subtarefas.filter((s) => s.done).length}/{subs}
            </span>
          )}
          {t.comentarios.length > 0 && (
            <span>
              <MessageSquare size={12} /> {t.comentarios.length}
            </span>
          )}
          {t.anexos.length > 0 && (
            <span>
              <Paperclip size={12} /> {t.anexos.length}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function TaskModal({ task, onClose }: { task: Tarefa | null; onClose: () => void }) {
  const tarefas = useCol('tarefas');
  const projetos = useCol('projetos');
  const t = task ? tarefas.find((x) => x.id === task.id) ?? task : null;
  if (!t) return null;
  const up = (patch: Partial<Tarefa>) => updateItem('tarefas', t.id, patch);
  return (
    <Modal
      open
      wide
      title="Tarefa"
      onClose={onClose}
      footer={
        <>
          <button
            className="btn danger"
            onClick={() => {
              if (confirmar()) {
                removeItem('tarefas', t.id);
                onClose();
              }
            }}
          >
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
          <input value={t.titulo} autoFocus={!t.titulo} onChange={(e) => up({ titulo: e.target.value })} placeholder="O que precisa ser feito?" />
        </Field>
        <Field label="Situação">
          <Select value={t.status} onChange={(v) => up({ status: v, concluidaEm: v === 'feito' ? nowStamp() : undefined })} options={TASK_STATUS} />
        </Field>
        <Field label="Prioridade">
          <Select value={t.prioridade} onChange={(v) => up({ prioridade: v })} options={Object.fromEntries(Object.entries(PRIORIDADES).map(([k, v]) => [k, v.label]))} />
        </Field>
        <Field label="Prazo">
          <input type="date" value={t.prazo ?? ''} onChange={(e) => up({ prazo: e.target.value || undefined })} />
        </Field>
        <Field label="Horário (opcional)">
          <input type="time" value={t.hora ?? ''} onChange={(e) => up({ hora: e.target.value || undefined })} />
        </Field>
        <Field label="Área">
          <Select value={t.area} onChange={(v) => up({ area: v })} options={Object.fromEntries(Object.entries(AREAS).map(([k, v]) => [k, v.label]))} />
        </Field>
        <Field label="Projeto">
          <Select value={t.projetoId ?? ''} onChange={(v) => up({ projetoId: v || undefined })} options={[['', 'Nenhum'], ...projetos.map((p) => [p.id, p.nome] as [string, string])]} />
        </Field>
        <Field label="Descrição / detalhes" full>
          <textarea rows={3} value={t.descricao} onChange={(e) => up({ descricao: e.target.value })} placeholder="Detalhes, links, briefing…" />
        </Field>
        <Field label="Etiquetas (separe por vírgula)" full>
          <input
            defaultValue={t.etiquetas.join(', ')}
            onBlur={(e) => up({ etiquetas: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
            placeholder="ex.: natal, reels, cliente X"
          />
        </Field>
      </div>
      <div className="section-title">Subtarefas</div>
      <CheckListEditor items={t.subtarefas} onChange={(v) => up({ subtarefas: v })} placeholder="Adicionar subtarefa" />
      <div className="section-title">Anexos</div>
      <Attachments items={t.anexos} onChange={(v) => up({ anexos: v })} />
      <div className="section-title">Comentários</div>
      <Comments items={t.comentarios} onChange={(v) => up({ comentarios: v })} />
    </Modal>
  );
}

const COLS: TaskStatus[] = ['afazer', 'fazendo', 'revisao', 'feito'];

export function Kanban({ tarefas, onOpen }: { tarefas: Tarefa[]; onOpen: (t: Tarefa) => void }) {
  const [over, setOver] = useState<TaskStatus | null>(null);
  return (
    <div className="kanban">
      {COLS.map((c) => {
        const items = tarefas.filter((t) => t.status === c);
        return (
          <div
            key={c}
            className={`kcol ${over === c ? 'over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(c);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              const id = e.dataTransfer.getData('text/plain');
              setOver(null);
              if (id) updateItem('tarefas', id, { status: c, concluidaEm: c === 'feito' ? nowStamp() : undefined });
            }}
          >
            <div className="kcol-head">
              <span>{TASK_STATUS[c]}</span>
              <Badge>{items.length}</Badge>
            </div>
            {items.map((t) => (
              <div key={t.id} className="kcard" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onClick={() => onOpen(t)}>
                <strong style={{ fontWeight: 500 }}>{t.titulo || 'Sem título'}</strong>
                <div className="kcard-meta">
                  {t.prazo && <span className={t.status !== 'feito' && diffDays(t.prazo, today()) < 0 ? 'bad' : ''}>{relDay(t.prazo)}</span>}
                  <Badge cor={PRIORIDADES[t.prioridade].cor}>{PRIORIDADES[t.prioridade].label}</Badge>
                  {t.subtarefas.length > 0 && (
                    <span>
                      ☑ {t.subtarefas.filter((s) => s.done).length}/{t.subtarefas.length}
                    </span>
                  )}
                </div>
                <div className="row gap-s no-print only-touch">
                  <select
                    value={t.status}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => updateItem('tarefas', t.id, { status: e.target.value as TaskStatus, concluidaEm: e.target.value === 'feito' ? nowStamp() : undefined })}
                    aria-label="Mover para"
                    style={{ padding: '4px 6px', fontSize: '.8rem' }}
                  >
                    {COLS.map((s) => (
                      <option key={s} value={s}>
                        Mover: {TASK_STATUS[s]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

type Vista = 'hoje' | 'lista' | 'quadro';

export default function Tarefas() {
  const tarefas = useCol('tarefas');
  const projetos = useCol('projetos');
  const [vista, setVista] = useState<Vista>('hoje');
  const [aberta, setAberta] = useState<Tarefa | null>(null);
  const [busca, setBusca] = useState('');
  const [area, setArea] = useState('');
  const [proj, setProj] = useState('');
  const [mostrarFeitas, setMostrarFeitas] = useState(false);
  const [rapida, setRapida] = useState('');

  const filtradas = useMemo(
    () =>
      tarefas.filter(
        (t) =>
          (!busca || (t.titulo + t.descricao + t.etiquetas.join(' ')).toLowerCase().includes(busca.toLowerCase())) &&
          (!area || t.area === area) &&
          (!proj || t.projetoId === proj),
      ),
    [tarefas, busca, area, proj],
  );

  const ordenar = (a: Tarefa, b: Tarefa) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') || ordemPrio(b) - ordemPrio(a);
  const hoje = today();
  const abertas = filtradas.filter((t) => t.status !== 'feito').sort(ordenar);
  const grupos = [
    { titulo: 'Atrasadas', itens: abertas.filter((t) => t.prazo && t.prazo < hoje) },
    { titulo: 'Hoje', itens: abertas.filter((t) => t.prazo === hoje) },
    { titulo: 'Próximos 7 dias', itens: abertas.filter((t) => t.prazo && t.prazo > hoje && diffDays(t.prazo, hoje) <= 7) },
    { titulo: 'Mais para frente', itens: abertas.filter((t) => t.prazo && diffDays(t.prazo, hoje) > 7) },
    { titulo: 'Sem prazo', itens: abertas.filter((t) => !t.prazo) },
  ];

  const criar = (titulo = '') => {
    const t = addItem('tarefas', novaTarefa({ titulo, prazo: vista === 'hoje' ? hoje : undefined, projetoId: proj || undefined }));
    if (!titulo) setAberta(t);
    else toast('Tarefa criada');
  };

  return (
    <>
      <PageHeader
        title="Tarefas"
        subtitle="Tudo que precisa ser feito, em lista ou em quadro."
        actions={
          <button className="btn primary" onClick={() => criar()}>
            <Plus size={16} /> Nova tarefa
          </button>
        }
      />
      <Tabs
        value={vista}
        onChange={setVista}
        tabs={[
          { id: 'hoje', label: 'Hoje e próximas' },
          { id: 'lista', label: <span className="row gap-s"><List size={15} /> Lista</span> },
          { id: 'quadro', label: <span className="row gap-s"><LayoutGrid size={15} /> Quadro</span> },
        ]}
      />
      <div className="toolbar">
        <input type="search" className="search" placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={area} onChange={(e) => setArea(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Todas as áreas</option>
          {Object.entries(AREAS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <select value={proj} onChange={(e) => setProj(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Todos os projetos</option>
          {projetos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </div>

      {vista !== 'quadro' && (
        <div className="card mb">
          <div className="row gap-s">
            <input
              value={rapida}
              onChange={(e) => setRapida(e.target.value)}
              placeholder={vista === 'hoje' ? 'Adicionar tarefa para hoje e apertar Enter' : 'Adicionar tarefa rápida e apertar Enter'}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && rapida.trim()) {
                  criar(rapida.trim());
                  setRapida('');
                }
              }}
            />
          </div>
        </div>
      )}

      {vista === 'hoje' && (
        <div className="col gap">
          {grupos.filter((g) => g.itens.length).map((g) => (
            <div className="card" key={g.titulo}>
              <div className="card-head">
                <h2 className={g.titulo === 'Atrasadas' ? 'bad' : ''}>{g.titulo}</h2>
                <Badge>{g.itens.length}</Badge>
              </div>
              {g.itens.map((t) => (
                <TaskRow key={t.id} t={t} onOpen={setAberta} />
              ))}
            </div>
          ))}
          {!abertas.length && <Empty icon={<CheckSquare size={32} />} title="Nada pendente" text="Aproveite! Ou crie uma nova tarefa." />}
        </div>
      )}

      {vista === 'lista' && (
        <div className="card">
          {abertas.map((t) => (
            <TaskRow key={t.id} t={t} onOpen={setAberta} />
          ))}
          {!abertas.length && <Empty title="Nenhuma tarefa aberta" />}
          <button className="btn small mt" onClick={() => setMostrarFeitas(!mostrarFeitas)}>
            {mostrarFeitas ? 'Esconder' : 'Mostrar'} concluídas ({filtradas.filter((t) => t.status === 'feito').length})
          </button>
          {mostrarFeitas &&
            filtradas
              .filter((t) => t.status === 'feito')
              .sort((a, b) => (b.concluidaEm ?? '').localeCompare(a.concluidaEm ?? ''))
              .map((t) => <TaskRow key={t.id} t={t} onOpen={setAberta} />)}
        </div>
      )}

      {vista === 'quadro' && <Kanban tarefas={filtradas} onOpen={setAberta} />}

      <TaskModal task={aberta} onClose={() => setAberta(null)} />
    </>
  );
}

const ordemPrio = (t: Tarefa) => ({ baixa: 0, media: 1, alta: 2, urgente: 3 })[t.prioridade];
