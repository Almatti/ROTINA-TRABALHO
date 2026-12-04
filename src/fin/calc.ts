// Regras de cálculo financeiro. Funções puras (sem React) para manter
// dashboards, listas e relatórios sempre consistentes entre si.
import type { Caixa, Conta, Frequencia, Lancamento, Natureza, StatusLanc } from './types';
import { addDays, isoDate, parseDate, today } from '../lib/format';

export const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

// ---------- Período ----------
export interface Periodo {
  inicio: string;
  fim: string;
}
export type PresetPeriodo = 'hoje' | 'mes' | 'mes_anterior' | 'ano' | 'proximos30' | 'personalizado';

export function periodoPreset(p: PresetPeriodo, base = today()): Periodo {
  const d = parseDate(base);
  const y = d.getFullYear();
  const m = d.getMonth();
  switch (p) {
    case 'hoje':
      return { inicio: base, fim: base };
    case 'mes_anterior':
      return { inicio: isoDate(new Date(y, m - 1, 1)), fim: isoDate(new Date(y, m, 0)) };
    case 'ano':
      return { inicio: `${y}-01-01`, fim: `${y}-12-31` };
    case 'proximos30':
      return { inicio: base, fim: addDays(base, 30) };
    default:
      return { inicio: isoDate(new Date(y, m, 1)), fim: isoDate(new Date(y, m + 1, 0)) };
  }
}
export const noPeriodo = (data: string | undefined, p: Periodo) => !!data && data >= p.inicio && data <= p.fim;

// ---------- Lançamentos ----------
export const valorPago = (l: Lancamento) => r2((l.pagamentos ?? []).reduce((s, p) => s + p.valor, 0));
export const restante = (l: Lancamento) => (l.status === 'cancelado' ? 0 : r2(Math.max(0, l.valor - valorPago(l))));
export const ultimaBaixa = (l: Lancamento) => (l.pagamentos ?? []).map((p) => p.data).sort().pop() ?? '';

export type StatusExibicao = 'previsto' | 'aberto' | 'parcial' | 'vencido' | 'pago' | 'recebido' | 'cancelado' | 'conciliado' | 'realizado';

export function statusDe(l: Lancamento, hoje = today()): StatusExibicao {
  if (l.status === 'cancelado') return 'cancelado';
  if (l.status === 'pago' || (l.valor > 0 && restante(l) === 0)) {
    if (l.conciliado) return 'conciliado';
    return l.tipo === 'receita' ? 'recebido' : l.tipo === 'despesa' ? 'pago' : 'realizado';
  }
  if (l.vencimento && l.vencimento < hoje) return 'vencido';
  if (valorPago(l) > 0) return 'parcial';
  return l.status === 'previsto' ? 'previsto' : 'aberto';
}

export const STATUS_INFO: Record<StatusExibicao, { label: string; tone: 'ok' | 'warn' | 'bad' | 'muted' | 'info' | 'brand' }> = {
  previsto: { label: 'Previsto', tone: 'info' },
  aberto: { label: 'Em aberto', tone: 'brand' },
  parcial: { label: 'Parcial', tone: 'warn' },
  vencido: { label: 'Vencido', tone: 'bad' },
  pago: { label: 'Pago', tone: 'ok' },
  recebido: { label: 'Recebido', tone: 'ok' },
  realizado: { label: 'Realizada', tone: 'ok' },
  cancelado: { label: 'Cancelado', tone: 'muted' },
  conciliado: { label: 'Conciliado', tone: 'ok' },
};

export const NATUREZA_LABEL: Record<Natureza, string> = {
  operacional: 'Operacional',
  prolabore: 'Pró-labore',
  retirada: 'Retirada de sócio',
  distribuicao: 'Distribuição de lucros',
  reembolso: 'Reembolso',
  pessoal: 'Despesa pessoal (paga pela empresa)',
  adiantamento_socio: 'Adiantamento ao sócio',
  investimento: 'Investimento',
};
/** Naturezas que NÃO são despesa operacional. */
export const NAO_OPERACIONAL: Natureza[] = ['prolabore', 'retirada', 'distribuicao', 'pessoal', 'adiantamento_socio', 'investimento', 'reembolso'];

/** Status gravado a partir das baixas. */
export function statusAposBaixas(l: Lancamento): StatusLanc {
  if (l.status === 'cancelado') return 'cancelado';
  const pago = valorPago(l);
  if (l.valor > 0 && pago >= l.valor - 0.005) return 'pago';
  return l.status === 'previsto' && pago === 0 ? 'previsto' : 'aberto';
}

// ---------- Realizado x previsto ----------
export interface Resumo {
  receitas: number;
  despesas: number;
  despesasOperacionais: number;
  retiradas: number;
  resultado: number;
}
const vazio = (): Resumo => ({ receitas: 0, despesas: 0, despesasOperacionais: 0, retiradas: 0, resultado: 0 });

/** Realizado = baixas (pagamentos/recebimentos) com data no período. Transferências não entram. */
export function realizado(lancs: Lancamento[], p: Periodo, contaId?: string): Resumo {
  const r = vazio();
  for (const l of lancs) {
    if (l.tipo === 'transferencia' || l.status === 'cancelado') continue;
    for (const pg of l.pagamentos ?? []) {
      if (!noPeriodo(pg.data, p)) continue;
      if (contaId && pg.contaId !== contaId) continue;
      if (l.tipo === 'receita') r.receitas += pg.valor;
      else {
        r.despesas += pg.valor;
        if (NAO_OPERACIONAL.includes(l.natureza)) r.retiradas += pg.valor;
        else r.despesasOperacionais += pg.valor;
      }
    }
  }
  r.receitas = r2(r.receitas);
  r.despesas = r2(r.despesas);
  r.despesasOperacionais = r2(r.despesasOperacionais);
  r.retiradas = r2(r.retiradas);
  r.resultado = r2(r.receitas - r.despesas);
  return r;
}

/** Previsto = saldo ainda não pago/recebido, pela data de vencimento. */
export function previsto(lancs: Lancamento[], p: Periodo): Resumo {
  const r = vazio();
  for (const l of lancs) {
    if (l.tipo === 'transferencia' || l.status === 'cancelado') continue;
    if (!noPeriodo(l.vencimento, p)) continue;
    const v = restante(l);
    if (!v) continue;
    if (l.tipo === 'receita') r.receitas += v;
    else {
      r.despesas += v;
      if (NAO_OPERACIONAL.includes(l.natureza)) r.retiradas += v;
      else r.despesasOperacionais += v;
    }
  }
  r.receitas = r2(r.receitas);
  r.despesas = r2(r.despesas);
  r.resultado = r2(r.receitas - r.despesas);
  return r;
}

/** Movimentos de caixa (com sinal) que afetam cada conta. */
export function movimentosConta(lancs: Lancamento[], contaId: string) {
  const out: { data: string; valor: number; l: Lancamento }[] = [];
  for (const l of lancs) {
    if (l.status === 'cancelado') continue;
    for (const pg of l.pagamentos ?? []) {
      if (l.tipo === 'receita' && pg.contaId === contaId) out.push({ data: pg.data, valor: pg.valor, l });
      else if (l.tipo === 'despesa' && pg.contaId === contaId) out.push({ data: pg.data, valor: -pg.valor, l });
      else if (l.tipo === 'transferencia') {
        if (pg.contaId === contaId) out.push({ data: pg.data, valor: -pg.valor, l });
        if (l.contaDestinoId === contaId) out.push({ data: pg.data, valor: pg.valor, l });
      }
    }
  }
  return out.sort((a, b) => a.data.localeCompare(b.data));
}

export function saldoConta(c: Conta, lancs: Lancamento[], ate = '9999-12-31') {
  let s = c.saldoInicial || 0;
  for (const m of movimentosConta(lancs, c.id)) if (m.data >= (c.dataSaldoInicial || '0000') && m.data <= ate) s += m.valor;
  return r2(s);
}

export function saldoTotal(contas: Conta[], lancs: Lancamento[], ate?: string) {
  return r2(contas.filter((c) => c.ativa).reduce((s, c) => s + saldoConta(c, lancs, ate), 0));
}

/** Série diária de saldo (realizado) e projeção (previsto) para gráficos. */
export function serieSaldo(contas: Conta[], lancs: Lancamento[], p: Periodo, hoje = today()) {
  const pts: { data: string; realizado?: number; projetado?: number }[] = [];
  let d = p.inicio;
  const dias = Math.min(400, Math.max(1, Math.round((parseDate(p.fim).getTime() - parseDate(p.inicio).getTime()) / 864e5) + 1));
  const step = dias > 120 ? 7 : 1;
  const saldoHoje = saldoTotal(contas, lancs, hoje);
  // pendências por dia (para projetar a partir de hoje)
  const pend = new Map<string, number>();
  for (const l of lancs) {
    if (l.tipo === 'transferencia' || l.status === 'cancelado') continue;
    const v = restante(l);
    if (!v) continue;
    const dia = l.vencimento < hoje ? hoje : l.vencimento;
    pend.set(dia, (pend.get(dia) ?? 0) + (l.tipo === 'receita' ? v : -v));
  }
  const pendAte = (x: string) => {
    let s = 0;
    for (const [k, v] of pend) if (k <= x) s += v;
    return s;
  };
  for (let i = 0; i < dias; i += step) {
    if (d <= hoje) pts.push({ data: d, realizado: saldoTotal(contas, lancs, d) });
    if (d >= hoje) {
      const last = pts[pts.length - 1];
      const proj = r2(saldoHoje + pendAte(d));
      if (last && last.data === d) last.projetado = proj;
      else pts.push({ data: d, projetado: proj });
    }
    d = addDays(d, step);
  }
  return pts;
}

/** Totais por categoria (realizado) no período. */
export function porCategoria(lancs: Lancamento[], p: Periodo, tipo: 'receita' | 'despesa') {
  const m = new Map<string, number>();
  for (const l of lancs) {
    if (l.tipo !== tipo || l.status === 'cancelado') continue;
    const v = (l.pagamentos ?? []).filter((pg) => noPeriodo(pg.data, p)).reduce((s, pg) => s + pg.valor, 0);
    if (v) m.set(l.categoriaId || '', (m.get(l.categoriaId || '') ?? 0) + v);
  }
  return [...m.entries()].map(([id, v]) => ({ id, valor: r2(v) })).sort((a, b) => b.valor - a.valor);
}

/** Agrupa realizado e previsto por mês, para comparar receitas x despesas. */
export function porMes(lancs: Lancamento[], meses: string[]) {
  return meses.map((mes) => {
    const ini = `${mes}-01`;
    const [y, m] = mes.split('-').map(Number);
    const fim = isoDate(new Date(y, m, 0));
    const r = realizado(lancs, { inicio: ini, fim });
    const pv = previsto(lancs, { inicio: ini, fim });
    return { mes, ...r, prevReceitas: pv.receitas, prevDespesas: pv.despesas };
  });
}

export function ultimosMeses(n: number, base = today(), futuros = 0) {
  const d = parseDate(base);
  const out: string[] = [];
  for (let i = n - 1; i >= -futuros; i--) out.push(isoDate(new Date(d.getFullYear(), d.getMonth() - i, 1)).slice(0, 7));
  return out;
}

// ---------- Recorrência e parcelamento ----------
export const FREQ_LABEL: Record<Frequencia, string> = {
  diaria: 'Diária',
  semanal: 'Semanal',
  quinzenal: 'Quinzenal',
  mensal: 'Mensal',
  bimestral: 'Bimestral',
  trimestral: 'Trimestral',
  semestral: 'Semestral',
  anual: 'Anual',
  personalizada: 'Personalizada (a cada N dias)',
};

/** Data da n-ésima ocorrência (n = 0 é a primeira). Meses respeitam o último dia do mês. */
export function dataOcorrencia(inicio: string, f: Frequencia, n: number, intervaloDias = 30) {
  const dias: Partial<Record<Frequencia, number>> = { diaria: 1, semanal: 7, quinzenal: 14, personalizada: Math.max(1, intervaloDias) };
  if (dias[f]) return addDays(inicio, dias[f]! * n);
  const meses = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 }[f as 'mensal'] ?? 1;
  return addMeses(inicio, meses * n);
}

export function addMeses(s: string, n: number) {
  const d = parseDate(s);
  const dia = d.getDate();
  const alvo = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  alvo.setDate(Math.min(dia, ultimo));
  return isoDate(alvo);
}

/** Datas que devem existir: até a quantidade, a data fim ou o horizonte (o que vier antes). Máx. 120. */
export function datasRecorrencia(r: { inicio: string; frequencia: Frequencia; intervaloDias: number; fim: string; quantidade: number }, horizonte: string) {
  const out: string[] = [];
  for (let i = 0; i < 120; i++) {
    if (r.quantidade && i >= r.quantidade) break;
    const d = dataOcorrencia(r.inicio, r.frequencia, i, r.intervaloDias);
    if (r.fim && d > r.fim) break;
    if (!r.quantidade && !r.fim && d > horizonte) break;
    out.push(d);
  }
  return out;
}

/** Divide um valor em parcelas que somam exatamente o total (a última absorve os centavos). */
export function dividirParcelas(total: number, n: number) {
  const base = Math.floor((total / n) * 100) / 100;
  const arr = Array.from({ length: n }, () => base);
  arr[n - 1] = r2(total - base * (n - 1));
  return arr;
}

// ---------- Caixa diário ----------
export interface ResumoCaixa {
  porForma: Record<string, number>;
  entradas: number;
  saidas: number;
  saidasPorClasse: Record<string, number>;
  entradasDinheiro: number;
  saidasDinheiro: number;
  esperadoDinheiro: number;
  contado: number;
  diferenca: number;
  retiradoNoFechamento: number;
  reservaProximo: number;
  saldoFinalCaixa: number;
}

export const isDinheiro = (forma: string) => /dinheiro|esp[eé]cie/i.test(forma);

/**
 * Dinheiro esperado na gaveta = abertura + entradas em dinheiro − saídas pagas em dinheiro.
 * Pix e cartões NÃO entram no dinheiro físico.
 * No fechamento: valor retirado/transferido = contado − reserva para o próximo dia.
 */
export function resumoCaixa(c: Caixa): ResumoCaixa {
  const porForma: Record<string, number> = {};
  const saidasPorClasse: Record<string, number> = {};
  let entradas = 0, saidas = 0, entD = 0, saiD = 0;
  for (const m of c.movs) {
    if (m.tipo === 'entrada') {
      entradas += m.valor;
      porForma[m.forma] = r2((porForma[m.forma] ?? 0) + m.valor);
      if (isDinheiro(m.forma)) entD += m.valor;
    } else {
      saidas += m.valor;
      const k = m.classe || 'outra';
      saidasPorClasse[k] = r2((saidasPorClasse[k] ?? 0) + m.valor);
      if (isDinheiro(m.forma)) saiD += m.valor;
    }
  }
  const esperado = r2((c.abertura || 0) + entD - saiD);
  const contado = r2(c.contadoDinheiro || 0);
  const reserva = r2(c.reservaProximo || 0);
  return {
    porForma,
    entradas: r2(entradas),
    saidas: r2(saidas),
    saidasPorClasse,
    entradasDinheiro: r2(entD),
    saidasDinheiro: r2(saiD),
    esperadoDinheiro: esperado,
    contado,
    diferenca: r2(contado - esperado),
    retiradoNoFechamento: r2(Math.max(0, contado - reserva)),
    reservaProximo: reserva,
    saldoFinalCaixa: reserva,
  };
}

export const CLASSE_SAIDA: Record<string, string> = {
  fornecedor: 'Fornecedores',
  despesa: 'Despesas da empresa',
  pessoal: 'Despesas pessoais (pagas pela empresa)',
  freelancer: 'Freelancers',
  retirada: 'Retirada de sócio',
  outra: 'Outras',
};

export const naturezaDaClasse = (classe: string): Natureza =>
  classe === 'pessoal' ? 'pessoal' : classe === 'retirada' ? 'retirada' : 'operacional';
