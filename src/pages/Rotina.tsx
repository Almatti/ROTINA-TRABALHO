import { useState } from 'react';
import { Check, Flame, Plus, Trash2 } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol } from '../data/store';
import type { Rotina } from '../data/types';
import { AREAS } from '../lib/constants';
import { addDays, fmtDate, parseDate, startOfWeek, today } from '../lib/format';
import { Badge, Card, CheckListEditor, Field, Modal, PageHeader, Progress, Select, confirmar } from '../components/ui';
import { TaskRow, TaskModal } from './Tarefas';
import type { Tarefa } from '../data/types';

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PERIODOS: Record<Rotina['periodo'], string> = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite', qualquer: 'Qualquer hora' };

export function rotinaNoDia(r: Rotina, dia: string) {
  if (!r.ativa) return false;
  const d = parseDate(dia);
  if (r.frequencia === 'diaria') return true;
  if (r.frequencia === 'semanal') return r.diasSemana.includes(d.getDay());
  return d.getDate() === (r.diaMes ?? 1);
}

export function toggleRotina(r: Rotina, dia: string) {
  updateItem('rotinas', r.id, { feitos: r.feitos.includes(dia) ? r.feitos.filter((x) => x !== dia) : [...r.feitos, dia] });
}

function sequencia(r: Rotina) {
  if (r.frequencia !== 'diaria') return 0;
  let n = 0;
  let d = r.feitos.includes(today()) ? today() : addDays(today(), -1);
  while (r.feitos.includes(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export default function RotinaPage() {
  const rotinas = useCol('rotinas');
  const focos = useCol('focos');
  const tarefas = useCol('tarefas');
  const [dia, setDia] = useState(today());
  const [edit, setEdit] = useState<Rotina | null>(null);
  const [task, setTask] = useState<Tarefa | null>(null);

  const semana = startOfWeek(dia);
  const foco = focos.find((f) => f.semana === semana);
  const doDia = rotinas.filter((r) => rotinaNoDia(r, dia));
  const feitos = doDia.filter((r) => r.feitos.includes(dia)).length;
  const dias = Array.from({ length: 7 }, (_, i) => addDays(semana, i));

  const setFoco = (patch: Partial<NonNullable<typeof foco>>) => {
    if (foco) updateItem('focos', foco.id, patch);
    else addItem('focos', { semana, prioridades: [], notas: '', ...patch });
  };

  return (
    <>
      <PageHeader
        title="Rotina e semana"
        subtitle="Hábitos que se repetem e o foco da semana. Marque o que fez e acompanhe sua constância."
        actions={
          <button
            className="btn primary"
            onClick={() => setEdit(addItem('rotinas', { titulo: '', frequencia: 'diaria', diasSemana: [], periodo: 'qualquer', area: 'pessoal', feitos: [], ativa: true }))}
          >
            <Plus size={16} /> Nova rotina
          </button>
        }
      />

      <div className="row gap-s mb" style={{ overflowX: 'auto' }}>
        {dias.map((d) => {
          const its = rotinas.filter((r) => rotinaNoDia(r, d));
          const f = its.filter((r) => r.feitos.includes(d)).length;
          return (
            <button key={d} className={`chip ${d === dia ? 'active' : ''}`} onClick={() => setDia(d)} style={{ display: 'flex', flexDirection: 'column', minWidth: 62, borderRadius: 12 }}>
              <span>{DIAS[parseDate(d).getDay()]}</span>
              <strong>{parseDate(d).getDate()}</strong>
              <small>
                {f}/{its.length}
              </small>
            </button>
          );
        })}
      </div>

      <div className="grid grid-2">
        <Card title={dia === today() ? 'Rotina de hoje' : `Rotina de ${fmtDate(dia)}`} actions={<Badge>{feitos}/{doDia.length}</Badge>}>
          <div className="row gap-s small muted mb">
            <Progress value={doDia.length ? (feitos / doDia.length) * 100 : 0} />
          </div>
          {(['manha', 'tarde', 'noite', 'qualquer'] as const).map((per) => {
            const its = doDia.filter((r) => r.periodo === per);
            if (!its.length) return null;
            return (
              <div key={per}>
                <div className="section-title">{PERIODOS[per]}</div>
                {its.map((r) => {
                  const ok = r.feitos.includes(dia);
                  const seq = sequencia(r);
                  return (
                    <div key={r.id} className={`task ${ok ? 'done' : ''}`}>
                      <button className={`check round ${ok ? 'on' : ''}`} onClick={() => toggleRotina(r, dia)} aria-label="Feito">
                        {ok && <Check size={14} />}
                      </button>
                      <div className="task-body" onClick={() => setEdit(r)}>
                        <div className="task-title">{r.titulo}</div>
                        <div className="kcard-meta">
                          <Badge cor={AREAS[r.area].cor}>{AREAS[r.area].label}</Badge>
                          {seq > 1 && (
                            <span className="warn">
                              <Flame size={12} /> {seq} dias seguidos
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {doDia.length === 0 && <p className="muted">Nenhuma rotina para este dia.</p>}
        </Card>

        <div className="col gap">
          <Card title={`Foco da semana (${fmtDate(semana)} a ${fmtDate(addDays(semana, 6))})`}>
            <p className="muted small mb">Escolha no máximo 3 prioridades. Se só isso for feito, a semana valeu.</p>
            <CheckListEditor items={foco?.prioridades ?? []} onChange={(v) => setFoco({ prioridades: v })} placeholder="Prioridade da semana" />
            <Field label="Anotações da semana">
              <textarea rows={3} value={foco?.notas ?? ''} onChange={(e) => setFoco({ notas: e.target.value })} placeholder="O que aprendi, o que travou, o que levar para a próxima…" />
            </Field>
          </Card>
          <Card title="Tarefas deste dia">
            {tarefas.filter((t) => t.prazo === dia).map((t) => (
              <TaskRow key={t.id} t={t} onOpen={setTask} />
            ))}
            {!tarefas.some((t) => t.prazo === dia) && <p className="muted small">Nenhuma tarefa com prazo neste dia.</p>}
          </Card>
          <Card title="Todas as rotinas">
            <div className="list">
              {rotinas.map((r) => (
                <div key={r.id} className="list-item click" onClick={() => setEdit(r)}>
                  <span className="grow" style={{ opacity: r.ativa ? 1 : 0.5 }}>
                    {r.titulo || 'Sem título'}
                  </span>
                  <small className="muted">
                    {r.frequencia === 'diaria' ? 'Todo dia' : r.frequencia === 'semanal' ? r.diasSemana.map((d) => DIAS[d]).join(', ') || 'Semanal' : `Dia ${r.diaMes ?? 1}`}
                  </small>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {edit && <RotinaModal r={edit} onClose={() => setEdit(null)} />}
      <TaskModal task={task} onClose={() => setTask(null)} />
    </>
  );
}

function RotinaModal({ r: inicial, onClose }: { r: Rotina; onClose: () => void }) {
  const rotinas = useCol('rotinas');
  const r = rotinas.find((x) => x.id === inicial.id) ?? inicial;
  const up = (patch: Partial<Rotina>) => updateItem('rotinas', r.id, patch);
  return (
    <Modal
      open
      title="Rotina"
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" onClick={() => confirmar() && (removeItem('rotinas', r.id), onClose())}>
            <Trash2 size={16} /> Apagar
          </button>
          <button className="btn primary" onClick={onClose}>
            Pronto
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="O que fazer" full>
          <input value={r.titulo} autoFocus onChange={(e) => up({ titulo: e.target.value })} />
        </Field>
        <Field label="Frequência">
          <Select value={r.frequencia} onChange={(v) => up({ frequencia: v })} options={{ diaria: 'Todo dia', semanal: 'Alguns dias da semana', mensal: 'Uma vez por mês' }} />
        </Field>
        <Field label="Período">
          <Select value={r.periodo} onChange={(v) => up({ periodo: v })} options={PERIODOS} />
        </Field>
        {r.frequencia === 'semanal' && (
          <div className="full row gap-s wrap">
            {DIAS.map((d, i) => (
              <button
                key={d}
                className={`chip ${r.diasSemana.includes(i) ? 'active' : ''}`}
                onClick={() => up({ diasSemana: r.diasSemana.includes(i) ? r.diasSemana.filter((x) => x !== i) : [...r.diasSemana, i] })}
              >
                {d}
              </button>
            ))}
          </div>
        )}
        {r.frequencia === 'mensal' && (
          <Field label="Dia do mês">
            <input type="number" min={1} max={31} value={r.diaMes ?? 1} onChange={(e) => up({ diaMes: Number(e.target.value) })} />
          </Field>
        )}
        <Field label="Área">
          <Select value={r.area} onChange={(v) => up({ area: v })} options={Object.fromEntries(Object.entries(AREAS).map(([k, v]) => [k, v.label]))} />
        </Field>
        <label className="row gap-s full">
          <input type="checkbox" checked={r.ativa} onChange={(e) => up({ ativa: e.target.checked })} /> Rotina ativa
        </label>
      </div>
    </Modal>
  );
}
