import { useMemo, useState } from 'react';
import { Copy, Instagram, Plus, Trash2 } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol, getCol } from '../data/store';
import type { FormatoPost, Postagem, StatusPost } from '../data/types';
import { FORMATOS, PILARES_PADRAO, STATUS_POST } from '../lib/constants';
import { addDays, copyText, fmtDate, parseDate, relDay, startOfWeek, today } from '../lib/format';
import { go } from '../lib/nav';
import { Attachments, Badge, Empty, Field, FileThumb, Modal, PageHeader, Select, Tabs, UploadButton, confirmar, toast } from '../components/ui';

export const PROPORCAO_PADRAO: Record<FormatoPost, Postagem['proporcao']> = { feed: '4:5', carrossel: '4:5', reels: '9:16', story: '9:16' };

export function novaPostagem(p: Partial<Postagem> = {}): Omit<Postagem, 'id' | 'createdAt' | 'updatedAt'> {
  const ordem = Math.max(0, ...getCol('postagens').map((x) => x.ordemGrade)) + 1;
  return {
    titulo: '', formato: 'feed', proporcao: '4:5', canal: 'Instagram', pilar: '', objetivo: '', legenda: '', cta: '', roteiro: '',
    status: 'ideia', midias: [], noSimulador: true, ordemGrade: ordem, ...p,
  };
}

export function PostModal({ post, onClose }: { post: Postagem | null; onClose: () => void }) {
  const posts = useCol('postagens');
  const projetos = useCol('projetos');
  const p = post ? posts.find((x) => x.id === post.id) ?? post : null;
  if (!p) return null;
  const up = (patch: Partial<Postagem>) => updateItem('postagens', p.id, patch);
  const chars = p.legenda.length;
  return (
    <Modal
      open
      wide
      title="Postagem"
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" onClick={() => confirmar() && (removeItem('postagens', p.id), onClose())}>
            <Trash2 size={16} /> Apagar
          </button>
          <button
            className="btn"
            onClick={() => {
              up({ noSimulador: true });
              onClose();
              go('simulador');
            }}
          >
            <Instagram size={16} /> Ver no simulador
          </button>
          <button className="btn primary" onClick={onClose}>
            Pronto
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Título interno" full>
          <input value={p.titulo} autoFocus={!p.titulo} onChange={(e) => up({ titulo: e.target.value })} placeholder="Ex.: Reels bastidores da entrega" />
        </Field>
        <Field label="Formato">
          <Select value={p.formato} onChange={(v) => up({ formato: v, proporcao: PROPORCAO_PADRAO[v] })} options={FORMATOS} />
        </Field>
        <Field label="Proporção" hint={p.formato === 'feed' || p.formato === 'carrossel' ? '4:5 (1080×1350) é o recomendado. A grade do perfil mostra 3:4.' : '9:16 (1080×1920)'}>
          <Select
            value={p.proporcao}
            onChange={(v) => up({ proporcao: v })}
            options={p.formato === 'feed' || p.formato === 'carrossel' ? { '4:5': '4:5 — 1080×1350', '3:4': '3:4 — 1080×1440', '1:1': '1:1 — 1080×1080' } : { '9:16': '9:16 — 1080×1920' }}
          />
        </Field>
        <Field label="Data de publicação">
          <input type="date" value={p.data ?? ''} onChange={(e) => up({ data: e.target.value || undefined })} />
        </Field>
        <Field label="Horário">
          <input type="time" value={p.hora ?? ''} onChange={(e) => up({ hora: e.target.value || undefined })} />
        </Field>
        <Field label="Situação">
          <Select value={p.status} onChange={(v) => up({ status: v })} options={Object.fromEntries(Object.entries(STATUS_POST).map(([k, v]) => [k, v.label]))} />
        </Field>
        <Field label="Pilar de conteúdo">
          <input list="pilares" value={p.pilar} onChange={(e) => up({ pilar: e.target.value })} />
          <datalist id="pilares">
            {PILARES_PADRAO.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Field>
        <Field label="Objetivo">
          <input value={p.objetivo} onChange={(e) => up({ objetivo: e.target.value })} placeholder="Ex.: gerar pedidos para o fim de semana" />
        </Field>
        <Field label="Projeto">
          <Select value={p.projetoId ?? ''} onChange={(v) => up({ projetoId: v || undefined })} options={[['', 'Nenhum'], ...projetos.map((x) => [x.id, x.nome] as [string, string])]} />
        </Field>
        <Field label="Canal">
          <input value={p.canal} onChange={(e) => up({ canal: e.target.value })} />
        </Field>
        <Field label="CTA (chamada para ação)">
          <input value={p.cta} onChange={(e) => up({ cta: e.target.value })} placeholder="Ex.: Peça pelo WhatsApp (18) 99630-5019" />
        </Field>
        {(p.formato === 'reels' || p.formato === 'story') && (
          <Field label="Roteiro / cenas" full>
            <textarea rows={4} value={p.roteiro} onChange={(e) => up({ roteiro: e.target.value })} placeholder="Cena 1 (0–3s): gancho…" />
          </Field>
        )}
        <Field label={`Legenda (${chars}/2.200)`} full>
          <textarea rows={6} value={p.legenda} onChange={(e) => up({ legenda: e.target.value })} />
          <div className="row gap-s">
            <button className="btn small" onClick={() => copyText(p.legenda).then(() => toast('Legenda copiada'))}>
              <Copy size={14} /> Copiar legenda
            </button>
            {chars > 2200 && <span className="bad small">Passou do limite do Instagram</span>}
          </div>
        </Field>
      </div>
      <div className="section-title">
        Mídias {p.formato === 'carrossel' ? '(até 20, na ordem do carrossel)' : ''}
      </div>
      <Attachments items={p.midias} onChange={(v) => up({ midias: v })} accept="image/*,video/*" />
      {p.formato === 'reels' && (
        <>
          <div className="section-title">Capa do Reels (opcional)</div>
          <div className="row gap-s">
            {p.capa && <FileThumb file={p.capa} className="att-thumb" />}
            <UploadButton multiple={false} accept="image/*" label={p.capa ? 'Trocar capa' : 'Enviar capa'} onFiles={([f]) => up({ capa: f })} />
          </div>
        </>
      )}
      <label className="row gap-s mt">
        <input type="checkbox" checked={p.noSimulador} onChange={(e) => up({ noSimulador: e.target.checked })} /> Mostrar no simulador do Instagram
      </label>
    </Modal>
  );
}

type Vista = 'quadro' | 'semana' | 'lista';

export default function Postagens() {
  const posts = useCol('postagens');
  const [vista, setVista] = useState<Vista>('quadro');
  const [aberto, setAberto] = useState<Postagem | null>(null);
  const [semana, setSemana] = useState(startOfWeek());
  const [fmt, setFmt] = useState('');

  const lista = useMemo(() => posts.filter((p) => !fmt || p.formato === fmt).sort((a, b) => (a.data ?? '9').localeCompare(b.data ?? '9')), [posts, fmt]);

  const criar = (extra: Partial<Postagem> = {}) => setAberto(addItem('postagens', novaPostagem(extra)));
  const mesAtual = today().slice(0, 7);
  const doMes = posts.filter((p) => p.data?.startsWith(mesAtual));

  return (
    <>
      <PageHeader
        title="Planejamento de postagens"
        subtitle="Da ideia à publicação: formato, legenda, roteiro, artes e aprovação."
        actions={
          <>
            <a className="btn" href="#/simulador">
              <Instagram size={16} /> Simulador
            </a>
            <button className="btn primary" onClick={() => criar()}>
              <Plus size={16} /> Nova postagem
            </button>
          </>
        }
      />
      <div className="grid grid-4 mb">
        {(['feed', 'carrossel', 'reels', 'story'] as FormatoPost[]).map((f) => (
          <div key={f} className="stat">
            <span className="stat-label">{FORMATOS[f]} no mês</span>
            <strong className="stat-value">{doMes.filter((p) => p.formato === f).length}</strong>
            <span className="stat-hint">{doMes.filter((p) => p.formato === f && p.status === 'publicado').length} publicados</span>
          </div>
        ))}
      </div>
      <Tabs
        value={vista}
        onChange={setVista}
        tabs={[
          { id: 'quadro', label: 'Quadro (etapas)' },
          { id: 'semana', label: 'Semana' },
          { id: 'lista', label: 'Lista' },
        ]}
      />
      <div className="toolbar">
        <button className={`chip ${!fmt ? 'active' : ''}`} onClick={() => setFmt('')}>
          Todos
        </button>
        {Object.entries(FORMATOS).map(([k, v]) => (
          <button key={k} className={`chip ${fmt === k ? 'active' : ''}`} onClick={() => setFmt(k)}>
            {v}
          </button>
        ))}
      </div>

      {vista === 'quadro' && (
        <div className="kanban">
          {(Object.keys(STATUS_POST) as StatusPost[]).map((s) => {
            const its = lista.filter((p) => p.status === s);
            return (
              <div
                key={s}
                className="kcol"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData('text/plain');
                  if (id) updateItem('postagens', id, { status: s });
                }}
              >
                <div className="kcol-head">
                  <span style={{ color: STATUS_POST[s].cor }}>{STATUS_POST[s].label}</span>
                  <Badge>{its.length}</Badge>
                </div>
                {its.map((p) => (
                  <PostCard key={p.id} p={p} onOpen={setAberto} />
                ))}
                <button className="btn small" style={{ width: '100%' }} onClick={() => criar({ status: s })}>
                  <Plus size={14} /> Adicionar
                </button>
              </div>
            );
          })}
        </div>
      )}

      {vista === 'semana' && (
        <>
          <div className="row gap-s mb">
            <button className="btn small" onClick={() => setSemana(addDays(semana, -7))}>
              ← Semana anterior
            </button>
            <strong>
              {fmtDate(semana)} a {fmtDate(addDays(semana, 6))}
            </strong>
            <button className="btn small" onClick={() => setSemana(addDays(semana, 7))}>
              Próxima →
            </button>
          </div>
          <div className="kanban" style={{ gridAutoColumns: 'minmax(200px,1fr)' }}>
            {Array.from({ length: 7 }, (_, i) => addDays(semana, i)).map((d) => {
              const its = lista.filter((p) => p.data === d);
              return (
                <div key={d} className="kcol" style={d === today() ? { outline: '2px solid var(--primary)' } : undefined}>
                  <div className="kcol-head">
                    <span style={{ textTransform: 'capitalize' }}>{parseDate(d).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' })}</span>
                    <Badge>{its.length}</Badge>
                  </div>
                  {its.map((p) => (
                    <PostCard key={p.id} p={p} onOpen={setAberto} />
                  ))}
                  <button className="btn small" style={{ width: '100%' }} onClick={() => criar({ data: d })}>
                    <Plus size={14} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="card mt">
            <h3 className="mb">Ideias sem data</h3>
            {lista.filter((p) => !p.data).map((p) => (
              <div key={p.id} className="list-item click" onClick={() => setAberto(p)}>
                <Badge cor={STATUS_POST[p.status].cor}>{STATUS_POST[p.status].label}</Badge>
                <span className="grow">{p.titulo || 'Sem título'}</span>
                <small className="muted">{FORMATOS[p.formato]}</small>
              </div>
            ))}
          </div>
        </>
      )}

      {vista === 'lista' && (
        <div className="card table-wrap">
          {lista.length === 0 ? (
            <Empty title="Nenhuma postagem" />
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Título</th>
                  <th>Formato</th>
                  <th>Pilar</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((p) => (
                  <tr key={p.id} className="click" onClick={() => setAberto(p)}>
                    <td>{p.data ? fmtDate(p.data) : '—'}</td>
                    <td>{p.titulo || 'Sem título'}</td>
                    <td>{FORMATOS[p.formato]}</td>
                    <td>{p.pilar}</td>
                    <td>
                      <Badge cor={STATUS_POST[p.status].cor}>{STATUS_POST[p.status].label}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      <PostModal post={aberto} onClose={() => setAberto(null)} />
    </>
  );
}

function PostCard({ p, onOpen }: { p: Postagem; onOpen: (p: Postagem) => void }) {
  return (
    <div className="kcard" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)} onClick={() => onOpen(p)}>
      {p.midias[0] && <FileThumb file={p.capa ?? p.midias[0]} className="att-thumb" />}
      <strong style={{ fontWeight: 500 }}>{p.titulo || 'Sem título'}</strong>
      <div className="kcard-meta">
        <Badge>{FORMATOS[p.formato]}</Badge>
        {p.data && <span>{relDay(p.data)}</span>}
        {p.pilar && <span>{p.pilar}</span>}
      </div>
    </div>
  );
}
