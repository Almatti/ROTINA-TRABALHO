export const brl = (n: number) =>
  (Number.isFinite(n) ? n : 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const num = (n: number, d = 0) =>
  (Number.isFinite(n) ? n : 0).toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d });

export const pct = (n: number, d = 1) => `${num(n, d)}%`;

/** Data local no formato yyyy-mm-dd. */
export const isoDate = (d: Date = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};
export const today = () => isoDate();
export const monthKey = (d: Date | string = new Date()) => (typeof d === 'string' ? d.slice(0, 7) : isoDate(d).slice(0, 7));

export const parseDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

export const addDays = (s: string, n: number) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
};

export const diffDays = (a: string, b: string) =>
  Math.round((parseDate(a).getTime() - parseDate(b).getTime()) / 86400000);

export const fmtDate = (s?: string) => {
  if (!s) return '';
  const d = parseDate(s);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
};

export const fmtDateLong = (s: string) => {
  const t = parseDate(s).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export const fmtMonth = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export const relDay = (s?: string) => {
  if (!s) return '';
  const d = diffDays(s, today());
  if (d === 0) return 'Hoje';
  if (d === 1) return 'Amanhã';
  if (d === -1) return 'Ontem';
  if (d < 0) return `${-d} dias atrasado`;
  if (d < 7) return parseDate(s).toLocaleDateString('pt-BR', { weekday: 'long' });
  return fmtDate(s);
};

export const startOfWeek = (s: string = today()) => {
  const d = parseDate(s);
  const dow = (d.getDay() + 6) % 7; // segunda = 0
  d.setDate(d.getDate() - dow);
  return isoDate(d);
};

export const fileSize = (b: number) =>
  b < 1024 ? `${b} B` : b < 1048576 ? `${num(b / 1024)} KB` : `${num(b / 1048576, 1)} MB`;

/** Converte texto digitado ("1.234,56" ou "1234.56") em número. */
export const parseNum = (s: string) => {
  if (!s) return 0;
  const clean = s.replace(/\s|R\$/g, '');
  const n = clean.includes(',') ? Number(clean.replace(/\./g, '').replace(',', '.')) : Number(clean);
  return Number.isFinite(n) ? n : 0;
};

type DownloadsApi = { save: (r: { filename: string; data: Blob }) => Promise<unknown> };
const PERMITIDAS = /\.(txt|json|md|csv|html|pdf|zip|png|jpg|jpeg|svg|xlsx|docx)$/i;
let downloadsApi: Promise<DownloadsApi | null> | null = null;
function claudeDownloads() {
  const c = (window as unknown as { claude?: { use: (n: string) => Promise<unknown> } }).claude;
  if (!c?.use) return null;
  downloadsApi ??= c.use('downloads').then((d) => (d as DownloadsApi) ?? null).catch(() => null);
  return downloadsApi;
}

/** Verdadeiro quando a página roda hospedada no Claude (impressão e pop-ups bloqueados). */
export const hospedadoNoClaude = () => !!(window as unknown as { claude?: unknown }).claude;

/** Salva um arquivo. Quando a página roda hospedada no Claude, usa o salvamento da plataforma. */
export function downloadBlob(blob: Blob, name: string) {
  const api = claudeDownloads();
  if (api) {
    // Extensões fora da lista da plataforma (ex.: .ofx) saem como .txt; basta renomear.
    const filename = PERMITIDAS.test(name) ? name : name + '.txt';
    void api.then(async (d) => {
      if (!d) return salvarDireto(blob, name);
      try {
        await d.save({ filename, data: blob });
        if (filename !== name) notificar(`Arquivo salvo como “${filename}”. Renomeie para “${name}” antes de usar.`);
      } catch (e) {
        const code = (e as { code?: string })?.code;
        if (code !== 'declined') notificar('Não foi possível salvar o arquivo nesta visualização.');
      }
    });
    return;
  }
  salvarDireto(blob, name);
}
function notificar(m: string) {
  window.dispatchEvent(new CustomEvent('app-toast', { detail: m }));
}
function salvarDireto(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function toCsv(rows: (string | number)[][]) {
  return '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
