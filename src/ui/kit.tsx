// Componentes de interface reutilizáveis.
import { forwardRef, useEffect, useMemo, useRef, useState, type ReactNode, type InputHTMLAttributes } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, CheckCircle2, Info, Package, X, XCircle } from 'lucide-react';
import { db } from '../data/db';
import { formatNumber2, parseBRL } from '../domain/money';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

// ---------- Botões ----------
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'soft' | 'danger' | 'ok' | 'default';
  size?: 'sm' | 'lg' | 'xl';
  icon?: boolean;
  block?: boolean;
  loading?: boolean;
};
export function Button({ variant = 'default', size, icon, block, loading, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      className={cx('btn', variant !== 'default' && variant, size, icon && 'icon', block && 'block', className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <span className="spinner" aria-label="Processando" /> : children}
    </button>
  );
}

// ---------- Campos ----------
export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={cx('field', className)}>
      <span>{label}</span>
      {children}
      {error ? <small className="err">{error}</small> : hint ? <small className="hint">{hint}</small> : null}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { lg?: boolean }>(function Input(props, ref) {
  const { lg, className, ...rest } = props;
  return <input ref={ref} className={cx('input', lg && 'lg', className)} {...rest} />;
});

/** Campo monetário em R$. Mantém o texto digitado e devolve centavos. */
export function MoneyInput({ value, onChange, lg, autoFocus, placeholder, id, disabled, onEnter }: { value: number; onChange: (cents: number) => void; lg?: boolean; autoFocus?: boolean; placeholder?: string; id?: string; disabled?: boolean; onEnter?: () => void }) {
  const [text, setText] = useState(() => (value ? formatNumber2(value) : ''));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value ? formatNumber2(value) : '');
  }, [value]);
  return (
    <div className="input-icon">
      <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', fontWeight: 700, fontSize: lg ? 16 : 13 }}>R$</span>
      <input
        id={id}
        className={cx('input num', lg && 'lg')}
        style={{ paddingLeft: lg ? 48 : 40 }}
        inputMode="decimal"
        value={text}
        disabled={disabled}
        placeholder={placeholder ?? '0,00'}
        autoFocus={autoFocus}
        onFocus={(e) => {
          focused.current = true;
          e.currentTarget.select();
        }}
        onBlur={() => {
          focused.current = false;
          const c = parseBRL(text);
          setText(c ? formatNumber2(c) : '');
        }}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d.,-]/g, '');
          setText(t);
          const c = parseBRL(t);
          onChange(c != null && c >= 0 ? c : 0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onEnter) onEnter();
        }}
      />
    </div>
  );
}

export function NumberInput({ value, onChange, step = 1, min, decimals = 3, className, ...rest }: { value: number; onChange: (n: number) => void; step?: number; min?: number; decimals?: number; className?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'step'>) {
  const [text, setText] = useState(String(value).replace('.', ','));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(String(value).replace('.', ','));
  }, [value]);
  return (
    <input
      className={cx('input num', className)}
      inputMode="decimal"
      value={text}
      onFocus={(e) => {
        focused.current = true;
        e.currentTarget.select();
      }}
      onBlur={() => {
        focused.current = false;
        setText(String(value).replace('.', ','));
      }}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value.replace(/\./g, '').replace(',', '.'));
        if (Number.isFinite(n) && (min == null || n >= min)) onChange(+n.toFixed(decimals));
      }}
      step={step}
      {...rest}
    />
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className="check" style={{ opacity: disabled ? 0.5 : 1 }}>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} className={cx('switch', checked && 'on')} onClick={() => onChange(!checked)} style={{ border: 0, cursor: 'pointer' }} />
      {label && <span>{label}</span>}
    </label>
  );
}

export function Select({ value, onChange, children, className, ...rest }: { value: string; onChange: (v: string) => void; children: ReactNode; className?: string } & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'>) {
  return (
    <select className={cx('input', className)} value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {children}
    </select>
  );
}

// ---------- Estrutura ----------
export function Card({ title, sub, actions, children, className, hero, ...rest }: { title?: ReactNode; sub?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; hero?: boolean } & Omit<React.HTMLAttributes<HTMLDivElement>, 'title'>) {
  return (
    <section className={cx('card', hero && 'hero', className)} {...rest}>
      {(title || actions) && (
        <div className="card-head">
          <div className="grow">
            {title && <h3>{title}</h3>}
            {sub && <div className="sub">{sub}</div>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, icon, tone }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: 'ok' | 'warn' | 'danger' }) {
  return (
    <div className="card stat">
      <div className="row between nowrap">
        <span className="label">{label}</span>
        {icon && <span className="stat-icon">{icon}</span>}
      </div>
      <span className="value" style={tone ? { color: `var(--${tone})` } : undefined}>
        {value}
      </span>
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function Badge({ tone, children }: { tone?: 'ok' | 'warn' | 'danger' | 'neutral' | 'solid'; children: ReactNode }) {
  return <span className={cx('badge', tone)}>{children}</span>;
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((i) => (
        <button key={i.value} role="tab" aria-selected={value === i.value} className={cx('tab', value === i.value && 'active')} onClick={() => onChange(i.value)}>
          {i.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="ic">{icon ?? <Package size={26} />}</div>
      <strong style={{ color: 'var(--text)' }}>{title}</strong>
      {children}
    </div>
  );
}

export function Alert({ tone = 'info', children, icon }: { tone?: 'info' | 'warn' | 'danger' | 'ok'; children: ReactNode; icon?: ReactNode }) {
  const ic = icon ?? (tone === 'danger' ? <XCircle size={18} /> : tone === 'warn' ? <AlertTriangle size={18} /> : tone === 'ok' ? <CheckCircle2 size={18} /> : <Info size={18} />);
  return (
    <div className={cx('alert', tone)} role={tone === 'danger' ? 'alert' : 'status'}>
      {ic}
      <div className="grow">{children}</div>
    </div>
  );
}

// ---------- Modal ----------
export function Modal({ title, onClose, children, footer, size, icon }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: 'wide' | 'xwide'; icon?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('[autofocus], input, select, textarea, button.primary');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    el?.addEventListener('keydown', onKey);
    return () => {
      el?.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={cx('modal', size)} role="dialog" aria-modal="true" ref={ref} tabIndex={-1} data-modal>
        <div className="modal-head">
          {icon && <span className="stat-icon">{icon}</span>}
          <h2>{title}</h2>
          <Button variant="ghost" icon size="sm" onClick={onClose} aria-label="Fechar (Esc)" title="Fechar (Esc)">
            <X size={18} />
          </Button>
        </div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Imagem do produto ----------
export function Thumb({ imageId, size, alt }: { imageId?: string; size?: 'lg' | 'xl'; alt?: string }) {
  const img = useLiveQuery(async () => (imageId ? await db.images.get(imageId) : undefined), [imageId]);
  const url = useMemo(() => (img?.blob ? URL.createObjectURL(img.blob) : ''), [img]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  return <div className={cx('thumb', size, url && 'has-img')}>{url ? <img src={url} alt={alt ?? ''} /> : <Package size={size ? 34 : 20} strokeWidth={1.6} />}</div>;
}

export function Initials({ name, sm }: { name: string; sm?: boolean }) {
  const ini = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  return <span className={cx('avatar', sm && 'sm')}>{ini || '?'}</span>;
}

// ---------- Gráficos simples em SVG ----------
export function BarChart({ data, height = 200, format }: { data: { label: string; value: number }[]; height?: number; format?: (v: number) => string }) {
  const w = 640;
  const pad = { l: 8, r: 8, t: 18, b: 26 };
  const max = Math.max(1, ...data.map((d) => d.value));
  const bw = (w - pad.l - pad.r) / Math.max(1, data.length);
  const every = Math.ceil(data.length / 12);
  return (
    <svg className="chart" viewBox={`0 0 ${w} ${height}`} role="img" aria-label="Gráfico de barras">
      <defs>
        <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5B8CFF" />
          <stop offset="1" stopColor="#185DF1" />
        </linearGradient>
      </defs>
      <line className="axis" x1={pad.l} x2={w - pad.r} y1={height - pad.b} y2={height - pad.b} />
      {data.map((d, i) => {
        const h = ((height - pad.t - pad.b) * d.value) / max;
        const x = pad.l + i * bw + bw * 0.18;
        return (
          <g key={d.label + i}>
            <rect className="bar" x={x} y={height - pad.b - h} width={bw * 0.64} height={Math.max(h, d.value ? 2 : 0)} rx={Math.min(8, bw * 0.3)}>
              <title>{`${d.label}: ${format ? format(d.value) : d.value}`}</title>
            </rect>
            {i % every === 0 && (
              <text x={x + bw * 0.32} y={height - 8} textAnchor="middle">
                {d.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function AreaChart({ data, height = 180, format }: { data: { label: string; value: number }[]; height?: number; format?: (v: number) => string }) {
  const w = 640;
  const pad = { l: 8, r: 8, t: 16, b: 26 };
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = (w - pad.l - pad.r) / Math.max(1, data.length - 1);
  const pts = data.map((d, i) => [pad.l + i * step, height - pad.b - ((height - pad.t - pad.b) * d.value) / max] as const);
  const path = pts.map((p, i) => (i === 0 ? `M${p[0]},${p[1]}` : `S${p[0] - step / 2},${p[1]} ${p[0]},${p[1]}`)).join(' ');
  const every = Math.ceil(data.length / 10);
  const peak = pts.reduce((best, p, i) => (data[i].value > data[best].value ? i : best), 0);
  return (
    <svg className="chart" viewBox={`0 0 ${w} ${height}`} role="img" aria-label="Gráfico de área">
      <defs>
        <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5B8CFF" stopOpacity=".45" />
          <stop offset="1" stopColor="#5B8CFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      {pts.length > 1 && <path className="area" d={`${path} L${pts[pts.length - 1][0]},${height - pad.b} L${pts[0][0]},${height - pad.b} Z`} />}
      {pts.length > 1 && <path className="line" d={path} />}
      {pts.length > 0 && data[peak].value > 0 && (
        <g>
          <circle cx={pts[peak][0]} cy={pts[peak][1]} r={6} fill="#185DF1" stroke="#5B8CFF" strokeWidth={3} />
          <text x={pts[peak][0]} y={pts[peak][1] - 12} textAnchor="middle" style={{ fontWeight: 700 }}>
            {format ? format(data[peak].value) : data[peak].value}
          </text>
        </g>
      )}
      {data.map((d, i) =>
        i % every === 0 ? (
          <text key={i} x={pts[i][0]} y={height - 8} textAnchor="middle">
            {d.label}
          </text>
        ) : null,
      )}
    </svg>
  );
}

export function Toast({ tone, text, onClose }: { tone: 'success' | 'error' | 'info' | 'warn'; text: ReactNode; onClose: () => void }) {
  const ic = tone === 'success' ? <CheckCircle2 size={16} /> : tone === 'error' ? <XCircle size={16} /> : tone === 'warn' ? <AlertTriangle size={16} /> : <Info size={16} />;
  return (
    <div className={cx('toast', tone)} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="ic">{ic}</span>
      <div className="grow small" style={{ paddingTop: 4 }}>
        {text}
      </div>
      <button className="btn ghost icon sm" onClick={onClose} aria-label="Fechar aviso">
        <X size={14} />
      </button>
    </div>
  );
}
