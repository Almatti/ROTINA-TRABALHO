// Componentes de interface do sistema financeiro.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Download, File as FileIcon, Paperclip, Pencil, Plus, Search, Trash2, X, Copy } from 'lucide-react';
import { Field, Modal, NumInput, toast } from '../components/ui';
import { brl, fmtDate, fileSize, parseDate, today } from '../lib/format';
import { criar, atualizar, excluir, deleteFinFile, finFileUrl, saveFinFile, useEmp, useEmpresaAtiva } from './db';
import { STATUS_INFO, periodoPreset, type Periodo, type PresetPeriodo, type StatusExibicao } from './calc';
import type { ColName, FileRef, ItemOf } from './types';

export { toast };

// ---------- Valores ----------
export function Money({ v, sinal, tone }: { v: number; sinal?: boolean; tone?: 'auto' | 'none' }) {
  const cls = tone === 'auto' ? (v < 0 ? 'neg' : v > 0 ? 'pos' : '') : '';
  return <span className={`money ${cls}`}>{sinal && v > 0 ? '+' : ''}{brl(v)}</span>;
}

export function Chip({ tone = 'muted', children, title }: { tone?: string; children: ReactNode; title?: string }) {
  return <span className={`chip chip-${tone}`} title={title}>{children}</span>;
}

export function StatusChip({ s }: { s: StatusExibicao }) {
  const i = STATUS_INFO[s];
  return <Chip tone={i.tone}>{i.label}</Chip>;
}

/** Indicador de natureza do número: realizado, previsto, pendente. */
export function Natur({ k }: { k: 'realizado' | 'previsto' | 'pendente' | 'conciliado' }) {
  const t = { realizado: ['ok', 'Realizado'], previsto: ['info', 'Previsto'], pendente: ['warn', 'Pendente'], conciliado: ['ok', 'Conciliado'] }[k];
  return <span className={`natur natur-${t[0]}`}>{t[1]}</span>;
}

export function Kpi({ label, value, hint, natur, tone, icon }: { label: string; value: ReactNode; hint?: ReactNode; natur?: 'realizado' | 'previsto' | 'pendente'; tone?: 'brand' | 'bad' | 'ok'; icon?: ReactNode }) {
  return (
    <div className={`kpi ${tone ? 'kpi-' + tone : ''}`}>
      <div className="kpi-top">
        <span className="kpi-label">{label}</span>
        {icon && <span className="kpi-icon">{icon}</span>}
      </div>
      <strong className="kpi-value">{value}</strong>
      <div className="kpi-foot">
        {natur && <Natur k={natur} />}
        {hint && <span className="muted small">{hint}</span>}
      </div>
    </div>
  );
}

export function EmpresaTag() {
  const e = useEmpresaAtiva();
  if (!e) return null;
  return (
    <span className="emp-tag" title="Empresa ativa">
      <i style={{ background: e.cor }} /> {e.nome}
    </span>
  );
}

export function FinHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="fx-head">
      <div className="grow">
        <EmpresaTag />
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="row gap-s wrap fx-head-actions">{actions}</div>}
    </header>
  );
}

// ---------- Período ----------
export const PRESET_LABEL: Record<PresetPeriodo, string> = {
  hoje: 'Hoje',
  mes: 'Mês atual',
  mes_anterior: 'Mês anterior',
  ano: 'Ano',
  proximos30: 'Próximos 30 dias',
  personalizado: 'Personalizado',
};

export function usePeriodo(inicial: PresetPeriodo = 'mes') {
  const [preset, setPreset] = useState<PresetPeriodo>(inicial);
  const [custom, setCustom] = useState<Periodo>(periodoPreset('mes'));
  const periodo = preset === 'personalizado' ? custom : periodoPreset(preset);
  return { preset, setPreset, periodo, custom, setCustom };
}

export function PeriodoFiltro({ p, presets = ['hoje', 'mes', 'mes_anterior', 'ano', 'personalizado'] }: { p: ReturnType<typeof usePeriodo>; presets?: PresetPeriodo[] }) {
  return (
    <div className="period">
      <div className="seg">
        {presets.map((k) => (
          <button key={k} className={p.preset === k ? 'on' : ''} onClick={() => p.setPreset(k)}>
            {PRESET_LABEL[k]}
          </button>
        ))}
      </div>
      {p.preset === 'personalizado' && (
        <div className="row gap-s">
          <input type="date" value={p.custom.inicio} onChange={(e) => p.setCustom({ ...p.custom, inicio: e.target.value })} aria-label="Início" />
          <span className="muted">até</span>
          <input type="date" value={p.custom.fim} onChange={(e) => p.setCustom({ ...p.custom, fim: e.target.value })} aria-label="Fim" />
        </div>
      )}
    </div>
  );
}
export const fmtPeriodo = (p: Periodo) => (p.inicio === p.fim ? fmtDateBR(p.inicio) : `${fmtDateBR(p.inicio)} a ${fmtDateBR(p.fim)}`);
export const fmtDateBR = (s?: string) => (s ? s.split('-').reverse().join('/') : '—');

// ---------- Diálogos (confirmação, escopo, justificativa) ----------
type DialogReq =
  | { kind: 'confirm'; titulo: string; mensagem: ReactNode; itens?: string[]; digitar?: string; botao?: string; perigo?: boolean; resolve: (v: boolean) => void }
  | { kind: 'escopo'; titulo: string; acao: string; resolve: (v: 'esta' | 'futuras' | 'serie' | null) => void }
  | { kind: 'texto'; titulo: string; label: string; obrigatorio?: boolean; resolve: (v: string | null) => void };

let pushDialog: ((d: DialogReq) => void) | null = null;

export const confirmar = (o: { titulo: string; mensagem: ReactNode; itens?: string[]; digitar?: string; botao?: string; perigo?: boolean }) =>
  new Promise<boolean>((resolve) => (pushDialog ? pushDialog({ kind: 'confirm', ...o, resolve }) : resolve(window.confirm(String(o.titulo)))));

export const escolherEscopo = (titulo: string, acao: string) =>
  new Promise<'esta' | 'futuras' | 'serie' | null>((resolve) => pushDialog?.({ kind: 'escopo', titulo, acao, resolve }));

export const pedirTexto = (titulo: string, label: string, obrigatorio = true) =>
  new Promise<string | null>((resolve) => pushDialog?.({ kind: 'texto', titulo, label, obrigatorio, resolve }));

export function DialogHost() {
  const [d, setD] = useState<DialogReq | null>(null);
  const [txt, setTxt] = useState('');
  useEffect(() => {
    pushDialog = (x) => {
      setTxt('');
      setD(x);
    };
    return () => {
      pushDialog = null;
    };
  }, []);
  if (!d) return null;
  const close = (v: any) => {
    (d.resolve as (x: any) => void)(v);
    setD(null);
  };
  if (d.kind === 'confirm') {
    const bloqueado = !!d.digitar && txt.trim().toUpperCase() !== d.digitar.toUpperCase();
    return (
      <Modal
        open
        title={d.titulo}
        onClose={() => close(false)}
        footer={
          <>
            <button className="btn" onClick={() => close(false)}>Cancelar</button>
            <button className={`btn ${d.perigo === false ? 'primary' : 'danger'}`} disabled={bloqueado} onClick={() => close(true)}>
              {d.botao ?? 'Excluir'}
            </button>
          </>
        }
      >
        <div className="col gap-s">
          {d.perigo !== false && (
            <div className="alert alert-bad">
              <AlertTriangle size={18} /> <div>{d.mensagem}</div>
            </div>
          )}
          {d.perigo === false && <div>{d.mensagem}</div>}
          {d.itens && d.itens.length > 0 && (
            <ul className="confirm-list">
              {d.itens.slice(0, 8).map((x, i) => <li key={i}>{x}</li>)}
              {d.itens.length > 8 && <li className="muted">… e mais {d.itens.length - 8}</li>}
            </ul>
          )}
          {d.digitar && (
            <Field label={`Para confirmar, digite ${d.digitar}`}>
              <input autoFocus value={txt} onChange={(e) => setTxt(e.target.value)} />
            </Field>
          )}
        </div>
      </Modal>
    );
  }
  if (d.kind === 'escopo')
    return (
      <Modal open title={d.titulo} onClose={() => close(null)}>
        <div className="col gap-s">
          <p className="muted">Este lançamento faz parte de uma série. {d.acao} em:</p>
          <button className="btn block" onClick={() => close('esta')}>Somente esta ocorrência</button>
          <button className="btn block" onClick={() => close('futuras')}>Esta e as ocorrências futuras</button>
          <button className="btn block" onClick={() => close('serie')}>A série inteira</button>
          <p className="small muted">Ocorrências já pagas ou recebidas não são alteradas em massa.</p>
        </div>
      </Modal>
    );
  return (
    <Modal
      open
      title={d.titulo}
      onClose={() => close(null)}
      footer={
        <>
          <button className="btn" onClick={() => close(null)}>Cancelar</button>
          <button className="btn primary" disabled={d.obrigatorio && !txt.trim()} onClick={() => close(txt.trim())}>Confirmar</button>
        </>
      }
    >
      <Field label={d.label}>
        <textarea autoFocus rows={3} value={txt} onChange={(e) => setTxt(e.target.value)} />
      </Field>
    </Modal>
  );
}

// ---------- Arquivos ----------
export function useFinFileUrl(f?: FileRef) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let ok = true;
    if (!f) return setUrl(undefined);
    finFileUrl(f.id).then((u) => ok && setUrl(u));
    return () => {
      ok = false;
    };
  }, [f?.id]);
  return url;
}

function Anexo({ f, onRemove }: { f: FileRef; onRemove: () => void }) {
  const url = useFinFileUrl(f);
  return (
    <div className="anexo">
      {f.type.startsWith('image/') && url ? <img src={url} alt="" /> : <FileIcon size={18} />}
      <a href={url} target="_blank" rel="noreferrer" download={f.name} className="ellipsis" title={f.name}>{f.name}</a>
      <small className="muted">{fileSize(f.size)}</small>
      <button type="button" className="icon-btn subtle" aria-label={`Remover ${f.name}`} onClick={onRemove}><X size={14} /></button>
    </div>
  );
}

export function Anexos({ items, onChange, accept }: { items: FileRef[]; onChange: (v: FileRef[]) => void; accept?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="anexos">
      {items.map((f) => (
        <Anexo
          key={f.id}
          f={f}
          onRemove={async () => {
            if (!(await confirmar({ titulo: 'Remover anexo', mensagem: `O arquivo “${f.name}” será removido deste registro.`, botao: 'Remover' }))) return;
            deleteFinFile(f.id);
            onChange(items.filter((x) => x.id !== f.id));
          }}
        />
      ))}
      <button type="button" className="btn ghost" disabled={busy} onClick={() => ref.current?.click()}>
        <Paperclip size={15} /> {busy ? 'Enviando…' : 'Anexar arquivo'}
      </button>
      <input
        ref={ref}
        type="file"
        hidden
        multiple
        accept={accept}
        onChange={async (e) => {
          const fs = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (!fs.length) return;
          setBusy(true);
          const refs = await Promise.all(fs.map((f) => saveFinFile(f)));
          setBusy(false);
          onChange([...items, ...refs]);
        }}
      />
    </div>
  );
}

// ---------- Formulário por esquema ----------
export type Opts = [string, string][];
export interface FieldDef {
  k: string;
  label: string;
  type?: 'text' | 'textarea' | 'money' | 'number' | 'date' | 'month' | 'select' | 'bool' | 'files' | 'email' | 'tel' | 'color';
  options?: Opts | (() => Opts);
  req?: boolean;
  full?: boolean;
  hint?: string;
  placeholder?: string;
  show?: (v: any) => boolean;
}

export function SchemaForm({ schema, value, onChange }: { schema: FieldDef[]; value: any; onChange: (v: any) => void }) {
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v });
  return (
    <div className="form">
      {schema.filter((f) => !f.show || f.show(value)).map((f) => {
        const v = value[f.k];
        const label = f.label + (f.req ? ' *' : '');
        let input: ReactNode;
        switch (f.type) {
          case 'textarea':
            input = <textarea rows={3} value={v ?? ''} placeholder={f.placeholder} onChange={(e) => set(f.k, e.target.value)} />;
            break;
          case 'money':
            input = <NumInput prefix="R$" value={v ?? 0} onChange={(n) => set(f.k, n)} />;
            break;
          case 'number':
            input = <NumInput value={v ?? 0} onChange={(n) => set(f.k, n)} />;
            break;
          case 'date':
          case 'month':
          case 'email':
          case 'tel':
          case 'color':
            input = <input type={f.type} value={v ?? ''} onChange={(e) => set(f.k, e.target.value)} />;
            break;
          case 'select': {
            const opts = typeof f.options === 'function' ? f.options() : f.options ?? [];
            input = (
              <select value={v ?? ''} onChange={(e) => set(f.k, e.target.value)}>
                {opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            );
            break;
          }
          case 'bool':
            input = (
              <label className="switch">
                <input type="checkbox" checked={!!v} onChange={(e) => set(f.k, e.target.checked)} /> <span>{v ? 'Sim' : 'Não'}</span>
              </label>
            );
            break;
          case 'files':
            input = <Anexos items={v ?? []} onChange={(x) => set(f.k, x)} />;
            break;
          default:
            input = <input value={v ?? ''} placeholder={f.placeholder} onChange={(e) => set(f.k, e.target.value)} />;
        }
        return (
          <Field key={f.k} label={label} hint={f.hint} full={f.full || f.type === 'textarea' || f.type === 'files'}>
            {input}
          </Field>
        );
      })}
    </div>
  );
}

export function validarSchema(schema: FieldDef[], v: any): string | null {
  for (const f of schema) {
    if (f.show && !f.show(v)) continue;
    if (!f.req) continue;
    const x = v[f.k];
    if (x === undefined || x === null || x === '' || (f.type === 'money' && !(x > 0))) return `Preencha “${f.label}”.`;
  }
  return null;
}

// ---------- Página de cadastro genérica ----------
export interface Coluna<T> {
  label: string;
  render: (x: T) => ReactNode;
  right?: boolean;
  hideMobile?: boolean;
}

export function CrudPage<K extends ColName>(props: {
  col: K;
  titulo: string;
  subtitulo?: string;
  schema: FieldDef[];
  vazio: () => any;
  colunas: Coluna<ItemOf<K>>[];
  busca: (x: ItemOf<K>) => string;
  filtros?: { label: string; options: Opts; test: (x: ItemOf<K>, v: string) => boolean }[];
  ordenar?: (a: ItemOf<K>, b: ItemOf<K>) => number;
  acoesLinha?: (x: ItemOf<K>) => ReactNode;
  topo?: (lista: ItemOf<K>[]) => ReactNode;
  extraForm?: (x: any, set: (v: any) => void) => ReactNode;
  validar?: (x: any) => string | null;
  rotuloNovo?: string;
  nomeItem: (x: ItemOf<K>) => string;
  vazioTexto?: string;
  aoExcluir?: (x: ItemOf<K>) => Promise<boolean> | boolean;
  embed?: boolean;
  filtroBase?: (x: ItemOf<K>) => boolean;
}) {
  const lista = useEmp(props.col) as ItemOf<K>[];
  const [q, setQ] = useState('');
  const [fv, setFv] = useState<string[]>(() => (props.filtros ?? []).map(() => ''));
  const [edit, setEdit] = useState<any | null>(null);
  const [erro, setErro] = useState('');

  const vis = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = lista.filter((x) => (!props.filtroBase || props.filtroBase(x)) && (!t || props.busca(x).toLowerCase().includes(t)));
    (props.filtros ?? []).forEach((f, i) => {
      if (fv[i]) l = l.filter((x) => f.test(x, fv[i]));
    });
    return props.ordenar ? [...l].sort(props.ordenar) : l;
  }, [lista, q, fv, props.ordenar]);

  const salvar = () => {
    const e = validarSchema(props.schema, edit) ?? props.validar?.(edit) ?? null;
    if (e) return setErro(e);
    try {
      if (edit.id && lista.some((x) => x.id === edit.id)) atualizar(props.col, edit.id, edit);
      else criar(props.col, edit);
      toast('Salvo');
      setEdit(null);
    } catch (err) {
      setErro(String((err as Error).message));
    }
  };

  const remover = async (x: ItemOf<K>) => {
    if (props.aoExcluir) {
      if (!(await props.aoExcluir(x))) return;
    } else if (!(await confirmar({ titulo: 'Excluir registro', mensagem: <>“{props.nomeItem(x)}” irá para a lixeira. Você pode restaurar depois em Configurações → Lixeira.</> }))) return;
    excluir(props.col, x.id);
    toast('Enviado para a lixeira');
  };

  const conteudo = (
    <>
      {props.topo?.(lista)}
      <div className="toolbar">
        <div className="search">
          <Search size={16} />
          <input placeholder="Pesquisar…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {(props.filtros ?? []).map((f, i) => (
          <select key={i} value={fv[i]} onChange={(e) => setFv(fv.map((x, j) => (j === i ? e.target.value : x)))} aria-label={f.label}>
            <option value="">{f.label}: todos</option>
            {f.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        ))}
        <button className="btn primary" onClick={() => { setErro(''); setEdit(props.vazio()); }}>
          <Plus size={16} /> {props.rotuloNovo ?? 'Novo'}
        </button>
      </div>
      <DataTable
        rows={vis}
        colunas={props.colunas}
        vazio={props.vazioTexto ?? 'Nenhum registro ainda.'}
        onRow={(x) => { setErro(''); setEdit({ ...x }); }}
        acoes={(x) => (
          <>
            {props.acoesLinha?.(x)}
            <button className="icon-btn" title="Editar" aria-label="Editar" onClick={() => { setErro(''); setEdit({ ...x }); }}><Pencil size={15} /></button>
            <button className="icon-btn" title="Duplicar" aria-label="Duplicar" onClick={() => { const { id, createdAt, updatedAt, ...rest } = x as any; setErro(''); setEdit({ ...rest, anexos: [], imagem: [] }); }}><Copy size={15} /></button>
            <button className="icon-btn danger" title="Excluir" aria-label="Excluir" onClick={() => remover(x)}><Trash2 size={15} /></button>
          </>
        )}
      />
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? `Editar — ${props.nomeItem(edit)}` : props.rotuloNovo ?? 'Novo'}
        wide
        footer={
          <>
            {erro && <span className="bad small grow">{erro}</span>}
            <button className="btn" onClick={() => setEdit(null)}>Cancelar</button>
            <button className="btn primary" onClick={salvar}>Salvar</button>
          </>
        }
      >
        {edit && (
          <>
            <SchemaForm schema={props.schema} value={edit} onChange={setEdit} />
            {props.extraForm?.(edit, setEdit)}
          </>
        )}
      </Modal>
    </>
  );
  if (props.embed) return conteudo;
  return (
    <>
      <FinHeader title={props.titulo} subtitle={props.subtitulo} />
      {conteudo}
    </>
  );
}

export function DataTable<T extends { id: string }>({ rows, colunas, vazio, onRow, acoes, rodape, limite = 300 }: { rows: T[]; colunas: Coluna<T>[]; vazio: string; onRow?: (x: T) => void; acoes?: (x: T) => ReactNode; rodape?: ReactNode; limite?: number }) {
  const [max, setMax] = useState(limite);
  if (!rows.length) return <div className="empty-box">{vazio}</div>;
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr>
            {colunas.map((c, i) => <th key={i} className={`${c.right ? 'r' : ''} ${c.hideMobile ? 'hm' : ''}`}>{c.label}</th>)}
            {acoes && <th className="r">Ações</th>}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, max).map((x) => (
            <tr key={x.id} onClick={onRow ? (e) => { if (!(e.target as HTMLElement).closest('button,a,input,select,label')) onRow(x); } : undefined} className={onRow ? 'click' : ''}>
              {colunas.map((c, i) => <td key={i} className={`${c.right ? 'r' : ''} ${c.hideMobile ? 'hm' : ''}`} data-label={c.label}>{c.render(x)}</td>)}
              {acoes && <td className="r acts">{acoes(x)}</td>}
            </tr>
          ))}
        </tbody>
        {rodape && <tfoot>{rodape}</tfoot>}
      </table>
      {rows.length > max && (
        <div className="center mt"><button className="btn" onClick={() => setMax(max + 300)}>Mostrar mais ({rows.length - max} restantes)</button></div>
      )}
    </div>
  );
}

// ---------- Gráficos (SVG, com tooltip e legenda) ----------
export const COR_RECEITA = '#3B8FD9';
export const COR_DESPESA = '#E85002';

export function Legenda({ itens }: { itens: { cor: string; label: string; tracejado?: boolean; linha?: boolean }[] }) {
  return (
    <div className="legend">
      {itens.map((i) => (
        <span key={i.label}>
          <i className={i.linha ? 'lg-line' : 'lg-box'} style={i.linha ? { borderTop: `2px ${i.tracejado ? 'dashed' : 'solid'} ${i.cor}` } : { background: i.cor }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; content: ReactNode } | null>(null);
  const el = tip ? <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.content}</div> : null;
  return { setTip, el };
}

/** Barras agrupadas (ex.: receitas x despesas por mês). */
export function BarrasAgrupadas({ data, series, height = 220 }: { data: { label: string; valores: number[] }[]; series: { nome: string; cor: string }[]; height?: number }) {
  const { setTip, el } = useTip();
  const max = Math.max(1, ...data.flatMap((d) => d.valores));
  const W = 100 / Math.max(1, data.length);
  return (
    <div className="chart" onMouseLeave={() => setTip(null)}>
      <Legenda itens={series.map((s) => ({ cor: s.cor, label: s.nome }))} />
      <div className="chart-area" style={{ height }}>
        <div className="gridlines"><i /><i /><i /><i /></div>
        <svg width="100%" height="100%" preserveAspectRatio="none" viewBox={`0 0 100 100`} role="img" aria-label="Gráfico de barras">
          {data.map((d, i) => {
            const bw = (W * 0.62) / series.length;
            return d.valores.map((v, j) => {
              const h = (v / max) * 96;
              const x = i * W + W * 0.19 + j * bw;
              return (
                <rect
                  key={`${i}-${j}`}
                  x={x + 0.15}
                  y={100 - h}
                  width={Math.max(0.4, bw - 0.3)}
                  height={h}
                  fill={series[j].cor}
                  className="bar-rect"
                  tabIndex={0}
                  onMouseMove={(e) => setTip({ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY, content: <><b>{brl(v)}</b><span>{series[j].nome} · {d.label}</span></> })}
                  onFocus={() => setTip({ x: 20, y: 20, content: <><b>{brl(v)}</b><span>{series[j].nome} · {d.label}</span></> })}
                />
              );
            });
          })}
        </svg>
        {el}
      </div>
      <div className="xlabels">{data.map((d) => <span key={d.label} style={{ width: `${W}%` }}>{d.label}</span>)}</div>
      <div className="small muted mt-xs">Máximo do eixo: {brl(max)}</div>
    </div>
  );
}

/** Linha de saldo: realizado (contínua) e projeção (tracejada). */
export function LinhaSaldo({ pts, height = 200 }: { pts: { data: string; realizado?: number; projetado?: number }[]; height?: number }) {
  const { setTip, el } = useTip();
  const ref = useRef<HTMLDivElement>(null);
  const vals = pts.flatMap((p) => [p.realizado, p.projetado]).filter((v): v is number => v !== undefined);
  if (pts.length < 2 || !vals.length) return <div className="empty-box">Sem dados suficientes para o gráfico.</div>;
  const min = Math.min(0, ...vals), max = Math.max(1, ...vals);
  const X = (i: number) => (i / (pts.length - 1)) * 100;
  const Y = (v: number) => 96 - ((v - min) / (max - min || 1)) * 92;
  const path = (k: 'realizado' | 'projetado') =>
    pts.map((p, i) => (p[k] === undefined ? null : `${X(i)},${Y(p[k]!)}`)).filter(Boolean).map((s, i) => (i ? 'L' : 'M') + s).join(' ');
  const zero = Y(0);
  return (
    <div className="chart">
      <Legenda itens={[{ cor: 'var(--text)', label: 'Saldo realizado', linha: true }, { cor: COR_DESPESA, label: 'Projeção (previsto)', linha: true, tracejado: true }]} />
      <div
        className="chart-area"
        style={{ height }}
        ref={ref}
        onMouseLeave={() => setTip(null)}
        onMouseMove={(e) => {
          const r = ref.current!.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (pts.length - 1));
          const p = pts[Math.max(0, Math.min(pts.length - 1, i))];
          setTip({
            x: e.clientX - r.left,
            y: 10,
            content: (
              <>
                <span>{fmtDate(p.data)}</span>
                {p.realizado !== undefined && <b>{brl(p.realizado)} <small>realizado</small></b>}
                {p.projetado !== undefined && <b>{brl(p.projetado)} <small>projetado</small></b>}
              </>
            ),
          });
        }}
      >
        <svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100" role="img" aria-label="Evolução do saldo">
          {min < 0 && <line x1="0" x2="100" y1={zero} y2={zero} className="zero-line" />}
          <path d={path('realizado')} fill="none" stroke="var(--text)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          <path d={path('projetado')} fill="none" stroke={COR_DESPESA} strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        </svg>
        {el}
      </div>
      <div className="row between small muted">
        <span>{fmtDate(pts[0].data)}</span>
        <span>mín. {brl(Math.min(...vals))} · máx. {brl(Math.max(...vals))}</span>
        <span>{fmtDate(pts[pts.length - 1].data)}</span>
      </div>
    </div>
  );
}

/** Barras horizontais ranqueadas (uma cor só: magnitude). */
export function Ranking({ itens, cor = COR_DESPESA, vazio = 'Sem valores no período.' }: { itens: { label: string; valor: number }[]; cor?: string; vazio?: string }) {
  if (!itens.length) return <div className="empty-box">{vazio}</div>;
  const max = Math.max(...itens.map((i) => i.valor), 1);
  const total = itens.reduce((s, i) => s + i.valor, 0);
  const top = itens.slice(0, 7);
  const resto = itens.slice(7).reduce((s, i) => s + i.valor, 0);
  const lista = resto ? [...top, { label: 'Outras', valor: resto }] : top;
  return (
    <div className="rank">
      {lista.map((i) => (
        <div key={i.label} className="rank-row" title={`${i.label}: ${brl(i.valor)}`}>
          <div className="row between small">
            <span className="ellipsis">{i.label}</span>
            <span><b>{brl(i.valor)}</b> <span className="muted">{Math.round((i.valor / total) * 100)}%</span></span>
          </div>
          <div className="rank-bar"><i style={{ width: `${(i.valor / max) * 100}%`, background: cor }} /></div>
        </div>
      ))}
    </div>
  );
}

export function ProgressBar({ v, tone }: { v: number; tone?: 'bad' | 'ok' }) {
  return (
    <div className={`pbar ${tone ?? ''}`} role="progressbar" aria-valuenow={Math.round(v)}>
      <i style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
    </div>
  );
}

export const isVencendo = (d: string, dias = 7) => d >= today() && parseDate(d).getTime() - parseDate(today()).getTime() <= dias * 864e5;

export function BotaoDownload({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button className="btn" onClick={onClick}><Download size={16} /> {children}</button>;
}
