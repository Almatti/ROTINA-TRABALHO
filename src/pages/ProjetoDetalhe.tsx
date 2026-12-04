import { useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, Plus, Trash2, X } from 'lucide-react';
import { addItem, removeItem, uid, updateItem, useCol } from '../data/store';
import type { Aprovacao, Branding, Projeto, Tarefa } from '../data/types';
import { AREAS } from '../lib/constants';
import { copyText, fmtDate, relDay, today } from '../lib/format';
import { go } from '../lib/nav';
import {
  Attachments, Badge, CheckListEditor, Comments, Empty, Field, FileThumb, NumInput, PageHeader, Progress, Select, Tabs, UploadButton, confirmar, toast,
} from '../components/ui';
import { Kanban, TaskModal, TaskRow, novaTarefa } from './Tarefas';
import { STATUS_PROJ, progressoProjeto } from './Projetos';
import { novoBriefing, progressoBriefing } from './Briefing';
import { TIPOS_BRIEFING } from '../lib/briefing';

type Aba = 'geral' | 'tarefas' | 'etapas' | 'branding' | 'aprovacoes' | 'arquivos' | 'comentarios';

export default function ProjetoDetalhe({ id }: { id: string }) {
  const projetos = useCol('projetos');
  const tarefas = useCol('tarefas');
  const briefings = useCol('briefings');
  const p = projetos.find((x) => x.id === id);
  const [aba, setAba] = useState<Aba>('geral');
  const [aberta, setAberta] = useState<Tarefa | null>(null);
  const [quadro, setQuadro] = useState(false);

  if (!p)
    return (
      <Empty title="Projeto não encontrado" action={<a className="btn" href="#/projetos">Voltar para projetos</a>} />
    );

  const up = (patch: Partial<Projeto>) => updateItem('projetos', p.id, patch);
  const ts = tarefas.filter((t) => t.projetoId === p.id);
  const feitas = ts.filter((t) => t.status === 'feito').length;
  const prog = progressoProjeto(p, feitas, ts.length);
  const pend = p.aprovacoes.filter((a) => a.status === 'pendente').length;

  return (
    <>
      <a href="#/projetos" className="btn small mb no-print">
        <ArrowLeft size={14} /> Projetos
      </a>
      <PageHeader
        title={p.nome}
        subtitle={`${AREAS[p.area].label} · ${STATUS_PROJ[p.status]}${p.prazo ? ` · prazo ${fmtDate(p.prazo)}${relDay(p.prazo) !== fmtDate(p.prazo) ? ` (${relDay(p.prazo)})` : ''}` : ''}`}
        actions={
          <button
            className="btn danger"
            onClick={() => {
              if (confirmar('Apagar este projeto? As tarefas dele continuam existindo, sem projeto.')) {
                removeItem('projetos', p.id);
                go('projetos');
              }
            }}
          >
            <Trash2 size={16} /> Apagar
          </button>
        }
      />
      <div className="row gap-s mb small muted">
        <Progress value={prog} cor={p.cor} />
        <span>{Math.round(prog)}% concluído</span>
      </div>
      <Tabs
        value={aba}
        onChange={setAba}
        tabs={[
          { id: 'geral', label: 'Visão geral' },
          { id: 'tarefas', label: `Tarefas (${ts.length - feitas})` },
          { id: 'etapas', label: `Etapas (${p.etapas.length})` },
          { id: 'branding', label: 'Branding' },
          { id: 'aprovacoes', label: `Aprovações${pend ? ` (${pend})` : ''}` },
          { id: 'arquivos', label: `Arquivos e links (${p.anexos.length + p.links.length})` },
          { id: 'comentarios', label: `Comentários (${p.comentarios.length})` },
        ]}
      />

      {aba === 'geral' && (
        <div className="grid grid-2">
          <div className="card">
            <div className="form">
              <Field label="Nome do projeto" full>
                <input value={p.nome} onChange={(e) => up({ nome: e.target.value })} />
              </Field>
              <Field label="Área">
                <Select value={p.area} onChange={(v) => up({ area: v })} options={Object.fromEntries(Object.entries(AREAS).map(([k, v]) => [k, v.label]))} />
              </Field>
              <Field label="Situação">
                <Select value={p.status} onChange={(v) => up({ status: v })} options={STATUS_PROJ} />
              </Field>
              <Field label="Cliente / para quem">
                <input value={p.cliente} onChange={(e) => up({ cliente: e.target.value })} />
              </Field>
              <Field label="Cor do projeto">
                <input type="color" value={p.cor} onChange={(e) => up({ cor: e.target.value })} />
              </Field>
              <Field label="Início">
                <input type="date" value={p.inicio ?? ''} onChange={(e) => up({ inicio: e.target.value || undefined })} />
              </Field>
              <Field label="Prazo final">
                <input type="date" value={p.prazo ?? ''} onChange={(e) => up({ prazo: e.target.value || undefined })} />
              </Field>
              <Field label="Descrição / briefing" full>
                <textarea rows={5} value={p.descricao} onChange={(e) => up({ descricao: e.target.value })} placeholder="Objetivo, público, mensagem principal, orçamento…" />
              </Field>
            </div>
          </div>
          <div className="col gap">
            <div className="card">
              <div className="card-head">
                <h2>Briefing</h2>
                <button
                  className="btn small"
                  onClick={() => {
                    const tipo = ({ social: 'social', branding: 'branding', design: 'design', trade: 'evento' } as const)[p.area as 'social'] ?? 'campanha';
                    const b = addItem('briefings', novoBriefing({ titulo: p.nome, cliente: p.cliente, projetoId: p.id, tipo }));
                    go('briefing/' + b.id);
                  }}
                >
                  <Plus size={14} /> Montar briefing
                </button>
              </div>
              {briefings.filter((b) => b.projetoId === p.id).length === 0 && <p className="muted small">Monte o briefing com um modelo pronto: objetivo, público, prazo, verba e entregas.</p>}
              {briefings
                .filter((b) => b.projetoId === p.id)
                .map((b) => {
                  const pr = progressoBriefing(b);
                  return (
                    <a key={b.id} href={`#/briefing/${b.id}`} className="list-item click" style={{ color: 'inherit', textDecoration: 'none' }}>
                      <span className="grow ellipsis">{b.titulo}</span>
                      <small className="muted">
                        {TIPOS_BRIEFING[b.tipo]} · {pr.feitas}/{pr.total}
                      </small>
                    </a>
                  );
                })}
            </div>
            <div className="card">
              <div className="card-head">
                <h2>Metas</h2>
                <button className="btn small" onClick={() => up({ metas: [...p.metas, { id: uid(), titulo: '', atual: 0, alvo: 10, unidade: '' }] })}>
                  <Plus size={14} /> Meta
                </button>
              </div>
              {p.metas.length === 0 && <p className="muted small">Ex.: 20 orçamentos de eventos, 12 posts, +300 seguidores.</p>}
              {p.metas.map((m) => {
                const set = (patch: Partial<typeof m>) => up({ metas: p.metas.map((x) => (x.id === m.id ? { ...x, ...patch } : x)) });
                return (
                  <div key={m.id} className="col gap-s mb" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
                    <div className="row gap-s">
                      <input value={m.titulo} placeholder="Nome da meta" onChange={(e) => set({ titulo: e.target.value })} />
                      <button className="icon-btn subtle" onClick={() => up({ metas: p.metas.filter((x) => x.id !== m.id) })} aria-label="Remover">
                        <X size={16} />
                      </button>
                    </div>
                    <div className="row gap-s small">
                      <span className="muted">Atual</span>
                      <NumInput value={m.atual} onChange={(n) => set({ atual: n })} />
                      <span className="muted">de</span>
                      <NumInput value={m.alvo} onChange={(n) => set({ alvo: n })} />
                      <input value={m.unidade} placeholder="unidade" onChange={(e) => set({ unidade: e.target.value })} style={{ maxWidth: 110 }} />
                    </div>
                    <div className="row gap-s small muted">
                      <Progress value={m.alvo ? (m.atual / m.alvo) * 100 : 0} cor={p.cor} />
                      <span>{m.alvo ? Math.round((m.atual / m.alvo) * 100) : 0}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="card">
              <div className="card-head">
                <h2>Checklist</h2>
              </div>
              <CheckListEditor items={p.checklist} onChange={(v) => up({ checklist: v })} />
            </div>
          </div>
        </div>
      )}

      {aba === 'tarefas' && (
        <>
          <div className="toolbar">
            <button className="btn primary" onClick={() => setAberta(addItem('tarefas', novaTarefa({ projetoId: p.id, area: p.area })))}>
              <Plus size={16} /> Nova tarefa
            </button>
            <button className={`chip ${!quadro ? 'active' : ''}`} onClick={() => setQuadro(false)}>
              Lista
            </button>
            <button className={`chip ${quadro ? 'active' : ''}`} onClick={() => setQuadro(true)}>
              Quadro
            </button>
          </div>
          {quadro ? (
            <Kanban tarefas={ts} onOpen={setAberta} />
          ) : (
            <div className="card">
              {ts.length === 0 && <Empty title="Sem tarefas neste projeto" />}
              {[...ts]
                .sort((a, b) => Number(a.status === 'feito') - Number(b.status === 'feito') || (a.prazo ?? '9').localeCompare(b.prazo ?? '9'))
                .map((t) => (
                  <TaskRow key={t.id} t={t} onOpen={setAberta} />
                ))}
            </div>
          )}
        </>
      )}

      {aba === 'etapas' && <Etapas p={p} up={up} />}
      {aba === 'branding' && <BrandingEditor b={p.branding} onChange={(b) => up({ branding: b })} />}
      {aba === 'aprovacoes' && <Aprovacoes p={p} up={up} />}

      {aba === 'arquivos' && (
        <div className="grid grid-2">
          <div className="card">
            <div className="card-head">
              <h2>Arquivos</h2>
            </div>
            <Attachments items={p.anexos} onChange={(v) => up({ anexos: v })} />
          </div>
          <div className="card">
            <div className="card-head">
              <h2>Links e sites</h2>
              <button className="btn small" onClick={() => up({ links: [...p.links, { id: uid(), titulo: '', url: '' }] })}>
                <Plus size={14} /> Link
              </button>
            </div>
            {p.links.length === 0 && <p className="muted small">Pasta do Drive, Canva, referência, site do cliente…</p>}
            {p.links.map((l) => {
              const set = (patch: Partial<typeof l>) => up({ links: p.links.map((x) => (x.id === l.id ? { ...x, ...patch } : x)) });
              return (
                <div key={l.id} className="row gap-s mb">
                  <div className="col gap-s grow">
                    <input value={l.titulo} placeholder="Nome" onChange={(e) => set({ titulo: e.target.value })} />
                    <input value={l.url} placeholder="https://…" onChange={(e) => set({ url: e.target.value })} />
                  </div>
                  {l.url && (
                    <a className="icon-btn" href={l.url.startsWith('http') ? l.url : 'https://' + l.url} target="_blank" rel="noreferrer" aria-label="Abrir">
                      <ExternalLink size={16} />
                    </a>
                  )}
                  <button className="icon-btn subtle" onClick={() => up({ links: p.links.filter((x) => x.id !== l.id) })} aria-label="Remover">
                    <X size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {aba === 'comentarios' && (
        <div className="card">
          <Comments items={p.comentarios} onChange={(v) => up({ comentarios: v })} placeholder="Anotação, decisão, feedback do cliente…" />
        </div>
      )}

      <TaskModal task={aberta} onClose={() => setAberta(null)} />
    </>
  );
}

function Etapas({ p, up }: { p: Projeto; up: (x: Partial<Projeto>) => void }) {
  const [novo, setNovo] = useState('');
  const mover = (i: number, d: number) => {
    const arr = [...p.etapas];
    const j = i + d;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    up({ etapas: arr });
  };
  return (
    <div className="card">
      <p className="muted small mb">As grandes fases do projeto, em ordem. Ex.: Briefing → Criação → Aprovação → Publicação → Relatório.</p>
      {p.etapas.map((e, i) => {
        const set = (patch: Partial<typeof e>) => up({ etapas: p.etapas.map((x) => (x.id === e.id ? { ...x, ...patch } : x)) });
        const atrasada = !e.feito && e.prazo && e.prazo < today();
        return (
          <div key={e.id} className={`check-row mb ${e.feito ? 'done' : ''}`}>
            <span className="badge">{i + 1}</span>
            <button className={`check ${e.feito ? 'on' : ''}`} onClick={() => set({ feito: !e.feito })} aria-label="Concluir etapa">
              {e.feito && <Check size={14} />}
            </button>
            <input value={e.titulo} onChange={(ev) => set({ titulo: ev.target.value })} />
            <input type="date" value={e.prazo ?? ''} onChange={(ev) => set({ prazo: ev.target.value || undefined })} style={{ maxWidth: 150, borderColor: atrasada ? 'var(--danger)' : undefined }} />
            <button className="icon-btn subtle" onClick={() => mover(i, -1)} aria-label="Subir">↑</button>
            <button className="icon-btn subtle" onClick={() => mover(i, 1)} aria-label="Descer">↓</button>
            <button className="icon-btn subtle" onClick={() => up({ etapas: p.etapas.filter((x) => x.id !== e.id) })} aria-label="Remover">
              <X size={16} />
            </button>
          </div>
        );
      })}
      <div className="row gap-s">
        <input
          value={novo}
          placeholder="Nova etapa"
          onChange={(e) => setNovo(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && novo.trim()) {
              up({ etapas: [...p.etapas, { id: uid(), titulo: novo.trim(), feito: false }] });
              setNovo('');
            }
          }}
        />
        <button
          className="btn"
          onClick={() => {
            if (!novo.trim()) return;
            up({ etapas: [...p.etapas, { id: uid(), titulo: novo.trim(), feito: false }] });
            setNovo('');
          }}
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}

const STATUS_APROV: Record<Aprovacao['status'], { label: string; cor: string }> = {
  pendente: { label: 'Aguardando', cor: '#c77d22' },
  aprovado: { label: 'Aprovado', cor: '#3f8a35' },
  ajustes: { label: 'Pediu ajustes', cor: '#c23b3b' },
};

function Aprovacoes({ p, up }: { p: Projeto; up: (x: Partial<Projeto>) => void }) {
  const set = (id: string, patch: Partial<Aprovacao>) => up({ aprovacoes: p.aprovacoes.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  return (
    <div className="col gap">
      <div className="row between wrap gap-s">
        <p className="muted small">Registre o que foi enviado para aprovação, quem aprova e a resposta. Fica como histórico de aceites.</p>
        <button
          className="btn primary"
          onClick={() => up({ aprovacoes: [...p.aprovacoes, { id: uid(), titulo: '', responsavel: '', status: 'pendente', observacao: '', data: today() }] })}
        >
          <Plus size={16} /> Pedir aprovação
        </button>
      </div>
      {p.aprovacoes.length === 0 && <Empty title="Nenhuma aprovação registrada" />}
      {p.aprovacoes.map((a) => (
        <div key={a.id} className="card">
          <div className="grid grid-2">
            <div className="form">
              <Field label="O que precisa ser aprovado" full>
                <input value={a.titulo} placeholder="Ex.: Arte do post de Natal" onChange={(e) => set(a.id, { titulo: e.target.value })} />
              </Field>
              <Field label="Quem aprova">
                <input value={a.responsavel} placeholder="Nome" onChange={(e) => set(a.id, { responsavel: e.target.value })} />
              </Field>
              <Field label="Data">
                <input type="date" value={a.data ?? ''} onChange={(e) => set(a.id, { data: e.target.value })} />
              </Field>
              <Field label="Resposta / observação" full>
                <textarea rows={2} value={a.observacao} onChange={(e) => set(a.id, { observacao: e.target.value })} />
              </Field>
              <div className="row gap-s wrap full">
                {(Object.keys(STATUS_APROV) as Aprovacao['status'][]).map((s) => (
                  <button
                    key={s}
                    className="chip"
                    style={a.status === s ? { background: STATUS_APROV[s].cor, color: '#fff', borderColor: STATUS_APROV[s].cor } : undefined}
                    onClick={() => set(a.id, { status: s })}
                  >
                    {STATUS_APROV[s].label}
                  </button>
                ))}
                <button className="btn small danger" onClick={() => confirmar() && up({ aprovacoes: p.aprovacoes.filter((x) => x.id !== a.id) })}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <div>
              {a.arquivo ? (
                <div className="col gap-s">
                  <FileThumb file={a.arquivo} className="att-thumb" contain />
                  <button className="btn small" onClick={() => set(a.id, { arquivo: undefined })}>
                    Trocar arquivo
                  </button>
                </div>
              ) : (
                <UploadButton multiple={false} label="Anexar a peça" onFiles={([f]) => set(a.id, { arquivo: f })} />
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function BrandingEditor({ b, onChange }: { b: Branding; onChange: (b: Branding) => void }) {
  const up = (patch: Partial<Branding>) => onChange({ ...b, ...patch });
  return (
    <div className="col gap">
      <div className="card">
        <div className="card-head">
          <h2>Paleta de cores</h2>
          <button className="btn small" onClick={() => up({ paleta: [...b.paleta, { id: uid(), hex: '#6c4fd8', nome: '' }] })}>
            <Plus size={14} /> Cor
          </button>
        </div>
        {b.paleta.length === 0 && <p className="muted small">Adicione as cores da marca. Clique na cor para copiar o código.</p>}
        <div className="swatches">
          {b.paleta.map((c) => {
            const set = (patch: Partial<typeof c>) => up({ paleta: b.paleta.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) });
            return (
              <div key={c.id} className="swatch">
                <div
                  className="swatch-color"
                  style={{ background: c.hex }}
                  title="Copiar código"
                  onClick={() => copyText(c.hex).then(() => toast(`${c.hex} copiado`))}
                />
                <div className="swatch-info">
                  <input value={c.nome} placeholder="Nome (ex.: Verde JK)" onChange={(e) => set({ nome: e.target.value })} />
                  <div className="row gap-s">
                    <input type="color" value={c.hex} onChange={(e) => set({ hex: e.target.value })} style={{ width: 36, height: 30 }} />
                    <input value={c.hex} onChange={(e) => set({ hex: e.target.value })} />
                    <button className="icon-btn subtle" onClick={() => up({ paleta: b.paleta.filter((x) => x.id !== c.id) })} aria-label="Remover">
                      <X size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Fontes</h2>
          <button className="btn small" onClick={() => up({ fontes: [...b.fontes, { id: uid(), nome: '', uso: '', link: '' }] })}>
            <Plus size={14} /> Fonte
          </button>
        </div>
        {b.fontes.map((f) => {
          const set = (patch: Partial<typeof f>) => up({ fontes: b.fontes.map((x) => (x.id === f.id ? { ...x, ...patch } : x)) });
          return (
            <div key={f.id} className="mb" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
              <div className="row gap-s wrap">
                <input value={f.nome} placeholder="Nome da fonte (ex.: Montserrat Bold)" onChange={(e) => set({ nome: e.target.value })} style={{ flex: 2, minWidth: 160 }} />
                <input value={f.uso} placeholder="Uso (títulos, textos…)" onChange={(e) => set({ uso: e.target.value })} style={{ flex: 1, minWidth: 120 }} />
                <input value={f.link} placeholder="Link para baixar" onChange={(e) => set({ link: e.target.value })} style={{ flex: 1, minWidth: 120 }} />
                <button className="icon-btn" onClick={() => copyText(f.nome).then(() => toast('Nome copiado'))} aria-label="Copiar">
                  <Copy size={16} />
                </button>
                <button className="icon-btn subtle" onClick={() => up({ fontes: b.fontes.filter((x) => x.id !== f.id) })} aria-label="Remover">
                  <X size={16} />
                </button>
              </div>
              {f.nome && (
                <p style={{ fontFamily: `'${f.nome.replace(/ (Bold|Regular|Light|Medium|Black|SemiBold)$/i, '')}', sans-serif`, fontSize: '1.4rem', marginTop: 6 }}>
                  Bora tomar um chopp? Aa Bb 123
                </p>
              )}
            </div>
          );
        })}
        {b.fontes.length === 0 && <p className="muted small">A prévia aparece se a fonte estiver instalada no seu aparelho.</p>}
      </div>

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head">
            <h2>Elementos (logos, ícones, texturas)</h2>
          </div>
          <Attachments items={b.elementos} onChange={(v) => up({ elementos: v })} />
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Fotos</h2>
          </div>
          <Attachments items={b.fotos} onChange={(v) => up({ fotos: v })} accept="image/*,video/*" />
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <Field label="Tom de voz">
            <textarea rows={4} value={b.tomDeVoz} onChange={(e) => up({ tomDeVoz: e.target.value })} placeholder="Ex.: próximo, confiante, profissional. Frase: “Bora tomar um chopp? Disk JK”." />
          </Field>
        </div>
        <div className="card">
          <Field label="Regras de uso (o que pode e o que não pode)">
            <textarea rows={4} value={b.regras} onChange={(e) => up({ regras: e.target.value })} placeholder="Ex.: logo sempre em fundo escuro; não distorcer; respiro mínimo…" />
          </Field>
        </div>
      </div>
    </div>
  );
}

