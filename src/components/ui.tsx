import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, File as FileIcon, Paperclip, Plus, Trash2, X, Send, Download, Moon, Sun } from 'lucide-react';
import { deleteFile, fileUrl, saveFile, uid, nowIso, setConfig, useConfig } from '../data/store';
import type { CheckItem, Comment, FileRef } from '../data/types';
import { fileSize, fmtDateTime, parseNum } from '../lib/format';

// ---------- Avisos rápidos (toast) ----------
let toastFn: ((m: string) => void) | null = null;
export const toast = (m: string) => toastFn?.(m);
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: number;
    const mostrar = (m: string, ms = 2200) => {
      setMsg(m);
      clearTimeout(t);
      t = window.setTimeout(() => setMsg(null), ms);
    };
    toastFn = (m) => mostrar(m);
    const onEvt = (e: Event) => mostrar(String((e as CustomEvent).detail), 6000);
    window.addEventListener('app-toast', onEvt);
    return () => {
      toastFn = null;
      window.removeEventListener('app-toast', onEvt);
    };
  }, []);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

export const confirmar = (msg = 'Tem certeza que quer apagar? Não dá para desfazer.') => window.confirm(msg);

// ---------- Layout ----------
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="row gap-s wrap">{actions}</div>}
    </header>
  );
}

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <strong>{title}</strong>
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={value === t.id ? 'tab active' : 'tab'} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Badge({ cor, children }: { cor?: string; children: ReactNode }) {
  return (
    <span className="badge" style={cor ? { background: cor + '22', color: cor } : undefined}>
      {children}
    </span>
  );
}

export function Progress({ value, cor }: { value: number; cor?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="progress" aria-valuenow={Math.round(v)} role="progressbar">
      <div style={{ width: `${v}%`, background: cor }} />
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'bom' | 'ruim' | 'alerta' }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {hint && <span className="stat-hint">{hint}</span>}
    </div>
  );
}

// ---------- Modal ----------
export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Campos ----------
export function Field({ label, children, hint, full }: { label: string; children: ReactNode; hint?: string; full?: boolean }) {
  return (
    <label className={`field ${full ? 'full' : ''}`}>
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

/** Campo de número que aceita vírgula (padrão brasileiro). */
export function NumInput({ value, onChange, placeholder, step, prefix }: { value: number; onChange: (n: number) => void; placeholder?: string; step?: string; prefix?: string }) {
  const [txt, setTxt] = useState(value ? String(value).replace('.', ',') : '');
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      setTxt(value ? String(value).replace('.', ',') : '');
      last.current = value;
    }
  }, [value]);
  return (
    <div className="num-input">
      {prefix && <span>{prefix}</span>}
      <input
        inputMode="decimal"
        value={txt}
        placeholder={placeholder ?? '0'}
        step={step}
        onChange={(e) => {
          setTxt(e.target.value);
          const n = parseNum(e.target.value);
          last.current = n;
          onChange(n);
        }}
      />
    </div>
  );
}

export function Select<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: Record<string, string> | [string, string][] }) {
  const entries = Array.isArray(options) ? options : Object.entries(options);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)}>
      {entries.map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
}

// ---------- Checklist (subtarefas / checklists) ----------
export function CheckListEditor({ items, onChange, placeholder = 'Adicionar item' }: { items: CheckItem[]; onChange: (v: CheckItem[]) => void; placeholder?: string }) {
  const [novo, setNovo] = useState('');
  const add = () => {
    if (!novo.trim()) return;
    onChange([...items, { id: uid(), text: novo.trim(), done: false }]);
    setNovo('');
  };
  const feitos = items.filter((i) => i.done).length;
  return (
    <div className="checklist">
      {items.length > 0 && (
        <div className="row gap-s small muted">
          <Progress value={(feitos / items.length) * 100} />
          <span>
            {feitos}/{items.length}
          </span>
        </div>
      )}
      {items.map((it) => (
        <div key={it.id} className={`check-row ${it.done ? 'done' : ''}`}>
          <button className={`check ${it.done ? 'on' : ''}`} onClick={() => onChange(items.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)))} aria-label="Marcar">
            {it.done && <Check size={14} />}
          </button>
          <input value={it.text} onChange={(e) => onChange(items.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)))} />
          <button className="icon-btn subtle" onClick={() => onChange(items.filter((x) => x.id !== it.id))} aria-label="Remover">
            <X size={16} />
          </button>
        </div>
      ))}
      <div className="row gap-s">
        <input value={novo} placeholder={placeholder} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button className="btn" onClick={add}>
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}

// ---------- Comentários ----------
export function Comments({ items, onChange, placeholder = 'Escreva um comentário…' }: { items: Comment[]; onChange: (v: Comment[]) => void; placeholder?: string }) {
  const [txt, setTxt] = useState('');
  const add = () => {
    if (!txt.trim()) return;
    onChange([...items, { id: uid(), text: txt.trim(), at: nowIso() }]);
    setTxt('');
  };
  return (
    <div className="comments">
      {items.map((c) => (
        <div key={c.id} className="comment">
          <div className="row between small muted">
            <span>{fmtDateTime(c.at)}</span>
            <button className="icon-btn subtle" onClick={() => confirmar('Apagar este comentário?') && onChange(items.filter((x) => x.id !== c.id))} aria-label="Apagar">
              <Trash2 size={14} />
            </button>
          </div>
          <p className="pre">{c.text}</p>
        </div>
      ))}
      <div className="row gap-s">
        <textarea rows={2} value={txt} placeholder={placeholder} onChange={(e) => setTxt(e.target.value)} />
        <button className="btn primary" onClick={add} aria-label="Enviar">
          <Send size={16} />
        </button>
      </div>
    </div>
  );
}

// ---------- Arquivos ----------
export function useFileUrl(ref?: FileRef | string) {
  const id = typeof ref === 'string' ? ref : ref?.id;
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let alive = true;
    if (!id) return setUrl(undefined);
    fileUrl(id).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [id]);
  return url;
}

export function FileThumb({ file, className = '', onClick, contain }: { file: FileRef; className?: string; onClick?: () => void; contain?: boolean }) {
  const url = useFileUrl(file);
  if (file.type.startsWith('image/'))
    return url ? <img src={url} alt={file.name} className={className} onClick={onClick} style={contain ? { objectFit: 'contain' } : undefined} /> : <div className={`thumb-ph ${className}`} />;
  if (file.type.startsWith('video/'))
    return url ? <video src={url} className={className} onClick={onClick} muted playsInline loop autoPlay /> : <div className={`thumb-ph ${className}`} />;
  return (
    <div className={`thumb-ph file ${className}`} onClick={onClick}>
      <FileIcon size={22} />
      <small>{file.name.split('.').pop()?.toUpperCase()}</small>
    </div>
  );
}

export function UploadButton({ onFiles, accept, multiple = true, label = 'Enviar arquivo', className = 'btn' }: { onFiles: (f: FileRef[]) => void; accept?: string; multiple?: boolean; label?: ReactNode; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button className={className} onClick={() => ref.current?.click()} disabled={busy} type="button">
        <Paperclip size={16} /> {busy ? 'Enviando…' : label}
      </button>
      <input
        ref={ref}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          if (!files.length) return;
          setBusy(true);
          const refs = await Promise.all(files.map((f) => saveFile(f)));
          setBusy(false);
          e.target.value = '';
          onFiles(refs);
        }}
      />
    </>
  );
}

export function Attachments({ items, onChange, accept }: { items: FileRef[]; onChange: (v: FileRef[]) => void; accept?: string }) {
  const [ver, setVer] = useState<FileRef | null>(null);
  return (
    <div className="attachments">
      <div className="att-grid">
        {items.map((f) => (
          <div key={f.id} className="att">
            <FileThumb file={f} className="att-thumb" onClick={() => setVer(f)} />
            <div className="att-info">
              <span className="ellipsis" title={f.name}>
                {f.name}
              </span>
              <small className="muted">{fileSize(f.size)}</small>
            </div>
            <button
              className="icon-btn subtle att-del"
              aria-label="Remover"
              onClick={() => {
                if (!confirmar('Remover este arquivo?')) return;
                deleteFile(f.id);
                onChange(items.filter((x) => x.id !== f.id));
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
      <UploadButton accept={accept} onFiles={(r) => onChange([...items, ...r])} />
      <FileViewer file={ver} onClose={() => setVer(null)} />
    </div>
  );
}

export function FileViewer({ file, onClose }: { file: FileRef | null; onClose: () => void }) {
  const url = useFileUrl(file ?? undefined);
  if (!file) return null;
  return (
    <Modal open title={file.name} onClose={onClose} wide footer={url && <a className="btn" href={url} download={file.name}><Download size={16} /> Baixar</a>}>
      {url && file.type.startsWith('image/') && <img src={url} alt={file.name} className="viewer-media" />}
      {url && file.type.startsWith('video/') && <video src={url} className="viewer-media" controls playsInline />}
      {url && file.type === 'application/pdf' && <iframe src={url} className="viewer-pdf" title={file.name} />}
      {!file.type.startsWith('image/') && !file.type.startsWith('video/') && file.type !== 'application/pdf' && <p className="muted">Sem pré-visualização. Use o botão Baixar.</p>}
    </Modal>
  );
}

/** Pequeno gráfico de barras em SVG. */
export function Bars({ data, height = 160, format = (n: number) => String(n) }: { data: { label: string; values: { v: number; cor: string; nome?: string }[] }[]; height?: number; format?: (n: number) => string }) {
  const max = Math.max(1, ...data.flatMap((d) => d.values.map((v) => Math.abs(v.v))));
  return (
    <div className="bars" style={{ height }}>
      {data.map((d) => (
        <div className="bar-group" key={d.label}>
          <div className="bar-stack">
            {d.values.map((v, i) => (
              <div key={i} className="bar" title={`${v.nome ? v.nome + ': ' : ''}${format(v.v)}`} style={{ height: `${(Math.abs(v.v) / max) * 100}%`, background: v.cor }} />
            ))}
          </div>
          <span className="bar-label">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Botão que alterna entre modo claro e escuro. */
export function ThemeToggle() {
  const cfg = useConfig();
  const sistemaEscuro = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const escuro = cfg.tema === 'escuro' || (cfg.tema === 'auto' && sistemaEscuro);
  return (
    <button
      className="theme-btn"
      onClick={() => setConfig({ tema: escuro ? 'claro' : 'escuro' })}
      aria-label={escuro ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
      title={escuro ? 'Modo claro' : 'Modo escuro'}
    >
      {escuro ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
