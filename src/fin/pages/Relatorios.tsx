import { useMemo, useState } from 'react';
import { Printer, Download } from 'lucide-react';
import { Field } from '../../components/ui';
import { addDays, brl, downloadBlob, fmtMonth, toCsv, today, monthKey, hospedadoNoClaude } from '../../lib/format';

/** Imprime o relatório. Hospedado no Claude (sem impressão), salva um HTML pronto para imprimir/salvar em PDF. */
function imprimir() {
  const el = document.querySelector('article.report');
  if (!hospedadoNoClaude() || !el) return window.print();
  const css = 'body{font:13px Inter,Arial,sans-serif;padding:24px;color:#111;background:#fff}h2{margin:2px 0 0;font-size:18px}small{display:block;color:#666}.report-head{display:flex;justify-content:space-between;border-bottom:2px solid #E85002;padding-bottom:8px;margin-bottom:8px}.report-head .r{text-align:right}table{width:100%;border-collapse:collapse;margin:8px 0}td,th{border-bottom:1px solid #ddd;padding:5px;text-align:left}th.r,td.r{text-align:right}.small,.muted{color:#666;font-size:12px}svg{max-width:100%}';
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${document.title}</title><style>${css}</style></head><body>${el.outerHTML}<script>window.onload=()=>window.print()<\/script></body></html>`;
  downloadBlob(new Blob([html], { type: 'text/html' }), `relatorio-${today()}.html`);
}
import { getState, log, useEmp, useEmpresaAtiva } from '../db';
import { NATUREZA_LABEL, NAO_OPERACIONAL, movimentosConta, noPeriodo, porMes, previsto, r2, realizado, restante, resumoCaixa, saldoConta, statusDe, STATUS_INFO, valorPago, type Periodo } from '../calc';
import { useLookups } from '../hooks';
import { FinHeader, PeriodoFiltro, fmtDateBR, fmtPeriodo, usePeriodo } from '../ui';
import { valorFinal } from './Cadastros';
import { useCapitalGiro } from './Investimentos';

type Cell = string | number;
interface Rel {
  colunas: string[];
  linhas: Cell[][];
  total?: Cell[];
  nota?: string;
  /** índices das colunas monetárias */
  money?: number[];
}

const RELS = {
  rd: 'Receitas e despesas',
  fluxo: 'Fluxo de caixa',
  titulos: 'Contas a pagar e a receber',
  categoria: 'Lançamentos por categoria',
  saldos: 'Saldos por conta ou carteira',
  caixa: 'Fechamento diário de caixa',
  difcaixa: 'Diferenças de caixa',
  fornecedor: 'Despesas por fornecedor',
  freelas: 'Pagamentos a freelancers',
  marketing: 'Marketing: previsto x realizado',
  invest: 'Investimentos: planejado x realizado',
  giro: 'Capital de giro',
  mensal: 'Resumo mensal e anual',
} as const;
type RelId = keyof typeof RELS;

export default function Relatorios() {
  const emp = useEmpresaAtiva()!;
  const lancs = useEmp('lancamentos');
  const contas = useEmp('contas');
  const caixas = useEmp('caixas');
  const diarias = useEmp('diarias');
  const freelas = useEmp('freelancers');
  const camps = useEmp('campanhas');
  const invs = useEmp('investimentos');
  const L = useLookups();
  const giro = useCapitalGiro(90);
  const per = usePeriodo('mes');
  const [rel, setRel] = useState<RelId>('rd');
  const [contaF, setContaF] = useState('');
  const [agrup, setAgrup] = useState<'dia' | 'mes'>('dia');
  const p = per.periodo;

  const filtros = [`Período: ${fmtPeriodo(p)}`, contaF ? `Conta: ${L.nomeConta(contaF)}` : '', rel === 'fluxo' ? `Agrupado por ${agrup === 'dia' ? 'dia' : 'mês'}` : ''].filter(Boolean);
  const ls = useMemo(() => (contaF ? lancs.filter((l) => l.contaId === contaF || l.contaDestinoId === contaF || l.pagamentos.some((x) => x.contaId === contaF)) : lancs), [lancs, contaF]);

  const r: Rel = useMemo(() => gerar(), [rel, ls, p.inicio, p.fim, contaF, agrup, caixas, diarias, camps, invs, contas, giro]);

  function gerar(): Rel {
    switch (rel) {
      case 'rd': {
        const linhas: Cell[][] = [];
        for (const tipo of ['receita', 'despesa'] as const) {
          const m = new Map<string, { real: number; prev: number; nat: string }>();
          for (const l of ls) {
            if (l.tipo !== tipo || l.status === 'cancelado') continue;
            const real = l.pagamentos.filter((x) => noPeriodo(x.data, p) && (!contaF || x.contaId === contaF)).reduce((s, x) => s + x.valor, 0);
            const prev = noPeriodo(l.vencimento, p) ? restante(l) : 0;
            if (!real && !prev) continue;
            const k = l.categoriaId;
            const g = m.get(k) ?? { real: 0, prev: 0, nat: tipo === 'despesa' ? (NAO_OPERACIONAL.includes(l.natureza) ? NATUREZA_LABEL[l.natureza] : 'Operacional') : '—' };
            g.real += real;
            g.prev += prev;
            m.set(k, g);
          }
          [...m.entries()].sort((a, b) => b[1].real - a[1].real).forEach(([k, g]) => linhas.push([tipo === 'receita' ? 'Receita' : 'Despesa', L.nomeCat(k), g.nat, r2(g.real), r2(g.prev)]));
        }
        const re = realizado(ls, p, contaF || undefined), pv = previsto(ls, p);
        return {
          colunas: ['Tipo', 'Categoria', 'Natureza', 'Realizado', 'Previsto (pendente)'],
          linhas,
          money: [3, 4],
          total: ['', `Resultado (receitas − despesas)`, `Operacionais: ${brl(re.despesasOperacionais)} · Retiradas/pró-labore: ${brl(re.retiradas)}`, re.resultado, pv.resultado],
          nota: 'Realizado = pagamentos e recebimentos efetivados no período. Previsto = saldo em aberto com vencimento no período. Transferências não entram.',
        };
      }
      case 'fluxo': {
        const chaves: string[] = [];
        if (agrup === 'dia') for (let d = p.inicio; d <= p.fim && chaves.length < 400; d = addDays(d, 1)) chaves.push(d);
        else for (let d = p.inicio.slice(0, 7); d <= p.fim.slice(0, 7); ) { chaves.push(d); const [y, m] = d.split('-').map(Number); d = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`; }
        const k = (d: string) => (agrup === 'dia' ? d : d.slice(0, 7));
        const ent = new Map<string, number>(), sai = new Map<string, number>(), pe = new Map<string, number>(), ps = new Map<string, number>();
        const add = (m: Map<string, number>, key: string, v: number) => m.set(key, (m.get(key) ?? 0) + v);
        for (const l of ls) {
          if (l.tipo === 'transferencia' || l.status === 'cancelado') continue;
          for (const x of l.pagamentos) if (noPeriodo(x.data, p) && (!contaF || x.contaId === contaF)) add(l.tipo === 'receita' ? ent : sai, k(x.data), x.valor);
          if (noPeriodo(l.vencimento, p) && restante(l)) add(l.tipo === 'receita' ? pe : ps, k(l.vencimento), restante(l));
        }
        const contasSel = contaF ? contas.filter((c) => c.id === contaF) : contas.filter((c) => c.ativa);
        let saldo = r2(contasSel.reduce((s, c) => s + saldoConta(c, lancs, addDays(p.inicio, -1)), 0));
        const inicial = saldo;
        const linhas = chaves
          .map((c) => {
            const e = r2(ent.get(c) ?? 0), s = r2(sai.get(c) ?? 0);
            saldo = r2(saldo + e - s);
            return [agrup === 'dia' ? fmtDateBR(c) : fmtMonth(c), e, s, r2(e - s), saldo, r2(pe.get(c) ?? 0), r2(ps.get(c) ?? 0)] as Cell[];
          })
          .filter((x) => agrup === 'mes' || x.slice(1, 4).some((v) => v) || (x[5] as number) || (x[6] as number));
        return {
          colunas: ['Data', 'Entradas', 'Saídas', 'Líquido', 'Saldo realizado', 'A receber (previsto)', 'A pagar (previsto)'],
          linhas,
          money: [1, 2, 3, 4, 5, 6],
          total: ['Total', r2([...ent.values()].reduce((a, b) => a + b, 0)), r2([...sai.values()].reduce((a, b) => a + b, 0)), '', saldo, r2([...pe.values()].reduce((a, b) => a + b, 0)), r2([...ps.values()].reduce((a, b) => a + b, 0))],
          nota: `Saldo inicial (dia anterior ao período): ${brl(inicial)}. Transferências entre contas não aparecem como entrada/saída${contaF ? ', exceto no saldo da conta' : ''}.`,
        };
      }
      case 'titulos': {
        const linhas = ls
          .filter((l) => l.tipo !== 'transferencia' && l.status !== 'cancelado' && restante(l) > 0 && (l.vencimento <= p.fim))
          .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
          .map((l) => [l.tipo === 'receita' ? 'A receber' : 'A pagar', fmtDateBR(l.vencimento), l.descricao, L.nomePessoa(l.pessoaTipo, l.pessoaId, l.pessoaNome), l.valor, valorPago(l), restante(l), STATUS_INFO[statusDe(l)].label]);
        const rec = r2(linhas.filter((x) => x[0] === 'A receber').reduce((s, x) => s + (x[6] as number), 0));
        const pag = r2(linhas.filter((x) => x[0] === 'A pagar').reduce((s, x) => s + (x[6] as number), 0));
        return { colunas: ['Tipo', 'Vencimento', 'Descrição', 'Pessoa', 'Original', 'Baixado', 'Restante', 'Situação'], linhas, money: [4, 5, 6], total: ['', '', `A receber: ${brl(rec)}`, `A pagar: ${brl(pag)}`, '', '', r2(rec - pag), ''], nota: 'Inclui títulos vencidos e com vencimento até o fim do período.' };
      }
      case 'categoria': {
        const linhas = ls
          .filter((l) => l.tipo !== 'transferencia' && l.status !== 'cancelado' && (noPeriodo(l.competencia, p)))
          .sort((a, b) => L.nomeCat(a.categoriaId).localeCompare(L.nomeCat(b.categoriaId)) || a.competencia.localeCompare(b.competencia))
          .map((l) => [L.nomeCat(l.categoriaId), fmtDateBR(l.competencia), l.descricao, l.tipo === 'receita' ? 'Receita' : 'Despesa', l.tipo === 'receita' ? l.valor : -l.valor, STATUS_INFO[statusDe(l)].label]);
        return { colunas: ['Categoria', 'Competência', 'Descrição', 'Tipo', 'Valor', 'Situação'], linhas, money: [4], total: ['Total', '', '', '', r2(linhas.reduce((s, x) => s + (x[4] as number), 0)), ''], nota: 'Agrupado por categoria, pela data de competência.' };
      }
      case 'saldos': {
        const linhas = contas.map((c) => {
          const ini = saldoConta(c, lancs, addDays(p.inicio, -1));
          const movs = movimentosConta(lancs, c.id).filter((m) => noPeriodo(m.data, p) && m.data >= (c.dataSaldoInicial || '0'));
          const e = r2(movs.filter((m) => m.valor > 0).reduce((s, m) => s + m.valor, 0));
          const s = r2(movs.filter((m) => m.valor < 0).reduce((a, m) => a - m.valor, 0));
          return [c.nome + (c.ativa ? '' : ' (inativa)'), ini, e, s, saldoConta(c, lancs, p.fim)];
        });
        return { colunas: ['Conta', 'Saldo inicial do período', 'Entradas', 'Saídas', 'Saldo final'], linhas, money: [1, 2, 3, 4], total: ['Total', r2(linhas.reduce((s, x) => s + (x[1] as number), 0)), r2(linhas.reduce((s, x) => s + (x[2] as number), 0)), r2(linhas.reduce((s, x) => s + (x[3] as number), 0)), r2(linhas.reduce((s, x) => s + (x[4] as number), 0))], nota: 'Entradas e saídas incluem transferências entre contas.' };
      }
      case 'caixa':
      case 'difcaixa': {
        const cs = caixas.filter((c) => noPeriodo(c.data, p) && (rel === 'caixa' || (c.status === 'fechado' && resumoCaixa(c).diferenca !== 0))).sort((a, b) => a.data.localeCompare(b.data));
        if (rel === 'caixa') {
          const linhas = cs.map((c) => { const x = resumoCaixa(c); return [fmtDateBR(c.data), c.status === 'fechado' ? 'Fechado' : 'Aberto', c.abertura, x.entradas, x.entradasDinheiro, r2(x.entradas - x.entradasDinheiro), x.saidas, x.esperadoDinheiro, c.status === 'fechado' ? x.contado : '', c.status === 'fechado' ? x.diferenca : '', c.status === 'fechado' ? x.reservaProximo : '']; });
          return { colunas: ['Data', 'Situação', 'Abertura', 'Vendas', 'em dinheiro', 'Pix/cartões/outros', 'Saídas', 'Esperado', 'Contado', 'Diferença', 'Reserva'], linhas, money: [2, 3, 4, 5, 6, 7, 8, 9, 10], total: ['Total', '', '', r2(linhas.reduce((s, x) => s + (x[3] as number), 0)), '', '', r2(linhas.reduce((s, x) => s + (x[6] as number), 0)), '', '', r2(linhas.reduce((s, x) => s + (Number(x[9]) || 0), 0)), ''] };
        }
        const linhas = cs.map((c) => { const x = resumoCaixa(c); return [fmtDateBR(c.data), c.responsavelFechamento, x.esperadoDinheiro, x.contado, x.diferenca, c.justificativaDiferenca]; });
        return { colunas: ['Data', 'Responsável', 'Esperado', 'Contado', 'Diferença', 'Justificativa'], linhas, money: [2, 3, 4], total: ['Total', '', '', '', r2(linhas.reduce((s, x) => s + (x[4] as number), 0)), ''] };
      }
      case 'fornecedor': {
        const m = new Map<string, { pago: number; aberto: number; n: number }>();
        for (const l of ls) {
          if (l.tipo !== 'despesa' || l.status === 'cancelado' || l.pessoaTipo !== 'fornecedor') continue;
          const pago = l.pagamentos.filter((x) => noPeriodo(x.data, p)).reduce((s, x) => s + x.valor, 0);
          const ab = noPeriodo(l.vencimento, p) || l.vencimento < p.inicio ? restante(l) : 0;
          if (!pago && !ab) continue;
          const g = m.get(l.pessoaId) ?? { pago: 0, aberto: 0, n: 0 };
          g.pago += pago; g.aberto += ab; g.n++;
          m.set(l.pessoaId, g);
        }
        const linhas = [...m.entries()].map(([id, g]) => [L.nomePessoa('fornecedor', id) || '—', g.n, r2(g.pago), r2(g.aberto)]).sort((a, b) => (b[2] as number) - (a[2] as number));
        return { colunas: ['Fornecedor', 'Lançamentos', 'Pago no período', 'Em aberto'], linhas, money: [2, 3], total: ['Total', '', r2(linhas.reduce((s, x) => s + (x[2] as number), 0)), r2(linhas.reduce((s, x) => s + (x[3] as number), 0))], nota: 'Considera despesas vinculadas a um fornecedor cadastrado.' };
      }
      case 'freelas': {
        const linhas = diarias.filter((d) => noPeriodo(d.data, p) && d.status !== 'cancelado').sort((a, b) => a.data.localeCompare(b.data)).map((d) => [fmtDateBR(d.data), freelas.find((f) => f.id === d.freelancerId)?.nome ?? '—', d.evento, d.quantidade, d.adiantamentos, valorFinal(d), { previsto: 'Previsto', aberto: 'Em aberto', pago: 'Pago', cancelado: 'Cancelado' }[d.status], fmtDateBR(d.dataPagamento)]);
        return { colunas: ['Data', 'Freelancer', 'Evento', 'Qtd.', 'Adiantamentos', 'Valor final', 'Situação', 'Pago em'], linhas, money: [4, 5], total: ['Total', '', '', '', r2(linhas.reduce((s, x) => s + (x[4] as number), 0)), r2(linhas.reduce((s, x) => s + (x[5] as number), 0)), '', ''] };
      }
      case 'marketing': {
        const linhas = camps.filter((c) => c.status !== 'cancelada' && (!c.inicio || c.inicio <= p.fim) && (!c.fim || c.fim >= p.inicio)).map((c) => {
          const g = r2(lancs.filter((l) => l.campanhaId === c.id && l.status !== 'cancelado').reduce((s, l) => s + valorPago(l), 0));
          return [c.nome, c.canal, `${fmtDateBR(c.inicio)}–${fmtDateBR(c.fim)}`, c.orcamento, g, r2(c.orcamento - g)];
        });
        return { colunas: ['Campanha', 'Canal', 'Período', 'Previsto', 'Realizado', 'Diferença'], linhas, money: [3, 4, 5], total: ['Total', '', '', r2(linhas.reduce((s, x) => s + (x[3] as number), 0)), r2(linhas.reduce((s, x) => s + (x[4] as number), 0)), r2(linhas.reduce((s, x) => s + (x[5] as number), 0))], nota: 'Campanhas ativas no período. Realizado = despesas pagas vinculadas à campanha.' };
      }
      case 'invest': {
        const linhas = invs.filter((i) => i.status !== 'cancelado').map((i) => {
          const g = r2(lancs.filter((l) => l.investimentoId === i.id && l.status !== 'cancelado').reduce((s, l) => s + valorPago(l), 0));
          return [i.nome, fmtDateBR(i.data), i.valorPrevisto, g, r2(i.valorPrevisto - g), i.retornoEsperado, i.resultado];
        });
        return { colunas: ['Investimento', 'Data', 'Planejado', 'Realizado', 'Diferença', 'Retorno esperado', 'Resultado observado'], linhas, money: [2, 3, 4], total: ['Total', '', r2(linhas.reduce((s, x) => s + (x[2] as number), 0)), r2(linhas.reduce((s, x) => s + (x[3] as number), 0)), '', '', ''] };
      }
      case 'giro':
        return {
          colunas: ['Semana', 'Entradas previstas', 'Saídas previstas', 'Saldo projetado', 'Abaixo da reserva?'],
          linhas: giro.proj.map((x) => [`${fmtDateBR(x.ini)} a ${fmtDateBR(x.fim)}`, x.ent, x.sai, x.saldo, x.saldo < giro.reserva ? 'Sim' : '']),
          money: [1, 2, 3],
          nota: `Saldo disponível hoje: ${brl(giro.saldo)}. Reserva mínima: ${brl(giro.reserva)}. A pagar em 30 dias: ${brl(giro.pagar30)}; a receber em 30 dias: ${brl(giro.receber30)}. Projeção a partir de hoje (independe do período), com base apenas nos lançamentos cadastrados.`,
        };
      case 'mensal': {
        const ano = p.fim.slice(0, 4);
        const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`);
        const pm = porMes(ls, meses);
        const linhas = pm.map((m) => [fmtMonth(m.mes), m.receitas, m.despesasOperacionais, m.retiradas, m.resultado, m.prevReceitas, m.prevDespesas]);
        const sum = (i: number) => r2(linhas.reduce((s, x) => s + (x[i] as number), 0));
        return { colunas: ['Mês', 'Receitas', 'Despesas operacionais', 'Retiradas/pró-labore', 'Resultado', 'A receber (prev.)', 'A pagar (prev.)'], linhas, money: [1, 2, 3, 4, 5, 6], total: [`Ano ${ano}`, sum(1), sum(2), sum(3), sum(4), sum(5), sum(6)], nota: `Ano de referência: ${ano} (ano do fim do período escolhido). Valores realizados por data de pagamento/recebimento.` };
      }
    }
  }

  const fmtCell = (v: Cell, i: number) => (typeof v === 'number' && r.money?.includes(i) ? brl(v) : v);
  const geradoEm = new Date().toLocaleString('pt-BR');

  const csv = () => {
    const rows: Cell[][] = [[`Empresa: ${emp.nome}`], [`Relatório: ${RELS[rel]}`], [`Filtros: ${filtros.join(' · ')}`], [`Gerado em: ${geradoEm}`], [], r.colunas, ...r.linhas.map((l) => l.map((v) => (typeof v === 'number' ? String(v).replace('.', ',') : v))), ...(r.total ? [r.total.map((v) => (typeof v === 'number' ? String(v).replace('.', ',') : v))] : [])];
    downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv' }), `${RELS[rel]}-${emp.nome}-${p.inicio}-a-${p.fim}.csv`);
    log('exportar', 'Relatório', rel, `Exportou CSV: ${RELS[rel]} (${fmtPeriodo(p)})`);
  };

  return (
    <>
      <FinHeader title="Relatórios" subtitle="Por empresa e período, para ver na tela, imprimir ou salvar em PDF." />
      <div className="filters card-soft no-print">
        <div className="form">
          <Field label="Relatório">
            <select value={rel} onChange={(e) => setRel(e.target.value as RelId)}>
              {Object.entries(RELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          {['rd', 'fluxo', 'titulos', 'categoria', 'mensal'].includes(rel) && (
            <Field label="Conta">
              <select value={contaF} onChange={(e) => setContaF(e.target.value)}>
                {L.contaOpts('Todas').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
          )}
          {rel === 'fluxo' && (
            <Field label="Agrupar por">
              <select value={agrup} onChange={(e) => setAgrup(e.target.value as 'dia' | 'mes')}><option value="dia">Dia</option><option value="mes">Mês</option></select>
            </Field>
          )}
        </div>
        <div className="mt-xs"><PeriodoFiltro p={per} presets={['hoje', 'mes', 'mes_anterior', 'ano', 'personalizado']} /></div>
        <div className="row gap-s mt">
          <button className="btn primary" onClick={() => { log('exportar', 'Relatório', rel, `Imprimiu/salvou PDF: ${RELS[rel]} (${fmtPeriodo(p)})`); imprimir(); }}><Printer size={16} /> Imprimir / salvar PDF</button>
          <button className="btn" onClick={csv}><Download size={16} /> CSV</button>
        </div>
      </div>

      <article className="report mt">
        <header className="report-head">
          <div>
            <small>Relatório</small>
            <h2>{RELS[rel]}</h2>
          </div>
          <div className="r">
            <b>{emp.nome}</b>
            {emp.cnpj && <small>CNPJ {emp.cnpj}</small>}
            <small>Gerado em {geradoEm}</small>
          </div>
        </header>
        <p className="small muted">Filtros: {filtros.join(' · ')}</p>
        <div className="table-wrap">
          <table className="tbl report-tbl">
            <thead><tr>{r.colunas.map((c, i) => <th key={i} className={r.money?.includes(i) ? 'r' : ''}>{c}</th>)}</tr></thead>
            <tbody>
              {r.linhas.length ? r.linhas.map((l, i) => <tr key={i}>{l.map((v, j) => <td key={j} className={r.money?.includes(j) ? `r ${typeof v === 'number' && v < 0 ? 'neg' : ''}` : ''}>{fmtCell(v, j)}</td>)}</tr>) : <tr><td colSpan={r.colunas.length} className="muted">Sem dados para os filtros escolhidos.</td></tr>}
            </tbody>
            {r.total && r.linhas.length > 0 && <tfoot><tr>{r.total.map((v, j) => <td key={j} className={r.money?.includes(j) ? 'r' : ''}><b>{fmtCell(v, j)}</b></td>)}</tr></tfoot>}
          </table>
        </div>
        {r.nota && <p className="small muted mt-xs">{r.nota}</p>}
        <p className="small muted report-foot">Valores em reais (R$). Dados exclusivos da empresa {emp.nome}.</p>
      </article>
    </>
  );
}

