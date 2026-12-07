// Datas no padrão brasileiro, sempre com o fuso do dispositivo.
const dtf = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const dtfSec = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
const df = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });
const dfLong = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });

export const nowISO = (): string => new Date().toISOString();
export const fmtDateTime = (iso: string): string => (iso ? dtf.format(new Date(iso)) : '—');
export const fmtDateTimeSec = (iso: string): string => (iso ? dtfSec.format(new Date(iso)) : '—');
export const fmtDate = (iso: string): string => {
  if (!iso) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }
  return df.format(new Date(iso));
};
export const fmtLongDate = (d: Date): string => dfLong.format(d);

/** Data local AAAA-MM-DD (não UTC). */
export function localDay(d: Date | string = new Date()): string {
  const x = typeof d === 'string' ? new Date(d) : d;
  const y = x.getFullYear();
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const dd = String(x.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/** Converte AAAA-MM-DD local para o ISO do início (00:00) ou fim (23:59:59.999) do dia. */
export function dayStartISO(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString();
}
export function dayEndISO(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString();
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + n));
}

export function daysBetweenInclusive(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

/** Semana ISO (segunda-feira como início) – retorna a data da segunda-feira. */
export function weekStart(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const wd = (dt.getDay() + 6) % 7;
  return localDay(new Date(y, m - 1, d - wd));
}
export const monthKey = (day: string): string => day.slice(0, 7);
