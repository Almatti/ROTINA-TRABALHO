import { useMemo } from 'react';
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Bell, CalendarClock, Plus, Store, Wallet } from 'lucide-react';
import { addDays, brl, fmtMonth, today, parseDate } from '../../lib/format';
import { useEmp, useEmpresaAtiva, useFinConfig } from '../db';
import { porCategoria, porMes, previsto, r2, realizado, resumoCaixa, restante, saldoConta, saldoTotal, serieSaldo, ultimosMeses } from '../calc';
import { useLookups } from '../hooks';
import { BarrasAgrupadas, COR_DESPESA, COR_RECEITA, Chip, Kpi, LinhaSaldo, Natur, PeriodoFiltro, Ranking, StatusChip, fmtDateBR, fmtPeriodo, usePeriodo } from '../ui';
import { statusDe } from '../calc';
import { useCapitalGiro } from './Investimentos';
import { obrVencida } from './Fiscal';
import { PRIORIDADE } from './Estrategia';
const finGo = (p: string) => (window.location.hash = '/fin/' + p);

export default function Painel() {
  const emp = useEmpresaAtiva()!;
  const cfg = useFinConfig();
  const lancs = useEmp('lancamentos');
  const contas = useEmp('contas');
  const caixas = useEmp('caixas');
  const tarefas = useEmp('tarefas');
  const obrs = useEmp('obrigacoes');
  const L = useLookups();
  const per = usePeriodo('mes');
  const p = per.periodo;
  const hoje = today();
  const giro = useCapitalGiro(60);
  const usuario = cfg.usuarios.find((u) => u.id === cfg.usuarioAtivoId);

  const d = useMemo(() => {
    const real = realizado(lancs, p);
    const prev = previsto(lancs, p);
    const saldo = saldoTotal(contas, lancs, hoje);
    const meses = ultimosMeses(6);
    const mensal = porMes(lancs, meses);
    const desp = porCategoria(lancs, p, 'despesa').map((x) => ({ label: L.nomeCat(x.id), valor: x.valor }));
    const rec = porCategoria(lancs, p, 'receita').map((x) => ({ label: L.nomeCat(x.id), valor: x.valor }));
    const abertos = lancs.filter((l) => l.tipo !== 'transferencia' && l.status !== 'cancelado' && restante(l) > 0);
    const pagarProx = abertos.filter((l) => l.tipo === 'despesa' && l.vencimento <= addDays(hoje, 7)).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const receberAtras = abertos.filter((l) => l.tipo === 'receita' && l.vencimento < hoje).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    return { real, prev, saldo, mensal, desp, rec, pagarProx, receberAtras, serie: serieSaldo(contas, lancs, p) };
  }, [lancs, contas, p.inicio, p.fim, L]);

  const caixaHoje = caixas.find((c) => c.data === hoje);
  const rc = caixaHoje ? resumoCaixa(caixaHoje) : null;
  const tarefasPend = tarefas.filter((t) => t.status === 'pendente' || t.status === 'andamento').sort((a, b) => (a.vencimento || '9').localeCompare(b.vencimento || '9'));

  const alertas: { tom: 'bad' | 'warn' | 'info'; texto: string; ir?: string }[] = [];
  for (const c of contas.filter((c) => c.ativa)) {
    const s = saldoConta(c, lancs, hoje);
    if (s < 0) alertas.push({ tom: 'bad', texto: `Saldo negativo em ${c.nome}: ${brl(s)}`, ir: 'contas' });
  }
  if (giro.primeiraFalta) alertas.push({ tom: 'bad', texto: `Possível falta de caixa a partir de ${fmtDateBR(giro.primeiraFalta.ini)} (abaixo da reserva mínima de ${brl(giro.reserva)})`, ir: 'investimentos' });
  const atrasPagar = d.pagarProx.filter((l) => l.vencimento < hoje);
  if (atrasPagar.length) alertas.push({ tom: 'bad', texto: `${atrasPagar.length} conta(s) a pagar vencida(s), total ${brl(r2(atrasPagar.reduce((s, l) => s + restante(l), 0)))}`, ir: 'pagar' });
  if (d.receberAtras.length) alertas.push({ tom: 'warn', texto: `${d.receberAtras.length} conta(s) a receber em atraso, total ${brl(r2(d.receberAtras.reduce((s, l) => s + restante(l), 0)))}`, ir: 'receber' });
  const obrProx = obrs.filter((o) => (o.status === 'pendente' || o.status === 'preparacao') && o.vencimento <= addDays(hoje, 10));
  if (obrProx.length) alertas.push({ tom: obrProx.some(obrVencida) ? 'bad' : 'warn', texto: `${obrProx.length} obrigação(ões) fiscal(is) vencida(s) ou vencendo em 10 dias`, ir: 'fiscal' });
  const caixasAbertos = caixas.filter((c) => c.status === 'aberto' && c.data < hoje);
  if (caixasAbertos.length) alertas.push({ tom: 'warn', texto: `${caixasAbertos.length} caixa(s) de dias anteriores ainda aberto(s)`, ir: 'caixa' });
  const difs = caixas.filter((c) => c.status === 'fechado' && c.data >= p.inicio && c.data <= p.fim && resumoCaixa(c).diferenca !== 0);
  if (difs.length) alertas.push({ tom: 'warn', texto: `${difs.length} fechamento(s) de caixa com diferença no período`, ir: 'caixa' });
  const lembretes = tarefasPend.filter((t) => t.lembrete && t.lembrete <= hoje);
  for (const t of lembretes.slice(0, 3)) alertas.push({ tom: 'info', texto: `Lembrete: ${t.titulo}`, ir: 'estrategia' });
  if (!contas.length) alertas.push({ tom: 'info', texto: 'Cadastre as contas bancárias e carteiras para acompanhar o saldo.', ir: 'contas' });

  const h = new Date().getHours();
  const saud = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';

  return (
    <>
      <section className="hero">
        <div className="hero-top">
          <div>
            <p className="hero-hi">{saud}{usuario ? `, ${usuario.nome.split(' ')[0]}` : ''}</p>
            <h1>{emp.nome}</h1>
          </div>
          <div className="row gap-s wrap">
            <button className="btn light" onClick={() => finGo('financeiro')}><Plus size={16} /> Lançamento</button>
            <button className="btn dark" onClick={() => finGo('caixa')}><Store size={16} /> Caixa do dia</button>
          </div>
        </div>
        <div className="hero-body">
          <div>
            <span className="hero-label">Saldo disponível em contas e carteiras</span>
            <strong className="hero-value">{brl(d.saldo)}</strong>
            <Natur k="realizado" />
          </div>
          <div className="hero-side">
            <div><span>Resultado do período</span><b>{brl(d.real.resultado)}</b></div>
            <div><span>Previsto até o fim do período</span><b>{brl(r2(d.real.resultado + d.prev.resultado))}</b></div>
          </div>
        </div>
      </section>

      <div className="row between wrap gap-s mt">
        <PeriodoFiltro p={per} />
        <span className="small muted">Período: {fmtPeriodo(p)}</span>
      </div>

      <div className="kpis mt">
        <Kpi label="Receitas recebidas" value={brl(d.real.receitas)} natur="realizado" hint={`+ ${brl(d.prev.receitas)} a receber no período`} icon={<ArrowDownToLine size={16} />} />
        <Kpi label="Despesas pagas" value={brl(d.real.despesas)} natur="realizado" hint={`+ ${brl(d.prev.despesas)} a pagar no período`} icon={<ArrowUpFromLine size={16} />} />
        <Kpi label="Saldo líquido do período" value={brl(d.real.resultado)} natur="realizado" tone={d.real.resultado < 0 ? 'bad' : 'brand'} hint={d.real.retiradas ? `retiradas/pró-labore: ${brl(d.real.retiradas)}` : undefined} icon={<Wallet size={16} />} />
        <Kpi label="Despesas operacionais" value={brl(d.real.despesasOperacionais)} natur="realizado" hint="sem pró-labore, retiradas e pessoais" />
      </div>

      <div className="grid-2 mt">
        <section className="card">
          <div className="card-head"><h2>Receitas x despesas — 6 meses</h2><Natur k="realizado" /></div>
          <BarrasAgrupadas
            data={d.mensal.map((m) => ({ label: fmtMonth(m.mes).slice(0, 3), valores: [m.receitas, m.despesas] }))}
            series={[{ nome: 'Receitas', cor: COR_RECEITA }, { nome: 'Despesas', cor: COR_DESPESA }]}
          />
        </section>
        <section className="card">
          <div className="card-head"><h2>Evolução do saldo</h2></div>
          <LinhaSaldo pts={d.serie} />
        </section>
      </div>

      <div className="grid-3 mt">
        <section className="card">
          <div className="card-head"><h2>Fluxo de caixa do período</h2></div>
          <table className="tbl mini">
            <thead><tr><th></th><th className="r">Realizado</th><th className="r">Previsto*</th></tr></thead>
            <tbody>
              <tr><td>Entradas</td><td className="r pos">{brl(d.real.receitas)}</td><td className="r">{brl(d.prev.receitas)}</td></tr>
              <tr><td>Saídas</td><td className="r neg">{brl(d.real.despesas)}</td><td className="r">{brl(d.prev.despesas)}</td></tr>
              <tr className="tot"><td>Líquido</td><td className="r"><b>{brl(d.real.resultado)}</b></td><td className="r"><b>{brl(d.prev.resultado)}</b></td></tr>
            </tbody>
          </table>
          <p className="small muted mt-xs">*Previsto = valores ainda não pagos/recebidos com vencimento no período. Não entram no saldo até a baixa.</p>
        </section>
        <section className="card">
          <div className="card-head"><h2>Despesas por categoria</h2></div>
          <Ranking itens={d.desp} cor={COR_DESPESA} />
        </section>
        <section className="card">
          <div className="card-head"><h2>Receitas por categoria</h2></div>
          <Ranking itens={d.rec} cor={COR_RECEITA} />
        </section>
      </div>

      <div className="grid-3 mt">
        <section className="card">
          <div className="card-head"><h2>A pagar — vencidas e próximos 7 dias</h2><a className="link small" href="#/fin/pagar">ver todas</a></div>
          <MiniLista itens={d.pagarProx} L={L} vazio="Nada a pagar nos próximos 7 dias." />
        </section>
        <section className="card">
          <div className="card-head"><h2>A receber em atraso</h2><a className="link small" href="#/fin/receber">ver todas</a></div>
          <MiniLista itens={d.receberAtras} L={L} vazio="Nenhum recebimento atrasado." />
        </section>
        <section className="card">
          <div className="card-head"><h2>Alertas</h2><Bell size={16} /></div>
          {alertas.length ? (
            <ul className="alerts">
              {alertas.map((a, i) => (
                <li key={i} className={`al-${a.tom}`}>
                  <AlertTriangle size={14} />
                  <span className="grow">{a.texto}</span>
                  {a.ir && <a className="link small" href={`#/fin/${a.ir}`}>abrir</a>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Nenhum alerta no momento.</p>
          )}
        </section>
      </div>

      <div className="grid-2 mt">
        <section className="card">
          <div className="card-head"><h2>Caixa de hoje</h2><a className="link small" href="#/fin/caixa">abrir caixa diário</a></div>
          {rc && caixaHoje ? (
            <div className="totals">
              <div><span>Situação</span><b><Chip tone={caixaHoje.status === 'fechado' ? 'ok' : 'brand'}>{caixaHoje.status === 'fechado' ? 'Fechado' : 'Aberto'}</Chip></b></div>
              <div><span>Vendas</span><b className="pos">{brl(rc.entradas)}</b></div>
              <div><span>Saídas</span><b className="neg">{brl(rc.saidas)}</b></div>
              <div><span>Dinheiro esperado</span><b>{brl(rc.esperadoDinheiro)}</b></div>
              {caixaHoje.status === 'fechado' && <div><span>Diferença</span><b className={rc.diferenca ? 'bad' : 'good'}>{brl(rc.diferenca)}</b></div>}
              {Object.entries(rc.porForma).map(([f, v]) => <div key={f}><span>{f}</span><b>{brl(v)}</b></div>)}
            </div>
          ) : (
            <p className="muted small">O caixa de hoje ainda não foi aberto.</p>
          )}
        </section>
        <section className="card">
          <div className="card-head"><h2>Tarefas e pendências</h2><a className="link small" href="#/fin/estrategia">ver todas</a></div>
          {tarefasPend.length ? (
            <ul className="mini-list">
              {tarefasPend.slice(0, 6).map((t) => (
                <li key={t.id}>
                  <CalendarClock size={14} />
                  <span className="grow ellipsis">{t.titulo}</span>
                  <Chip tone={PRIORIDADE[t.prioridade][1]}>{PRIORIDADE[t.prioridade][0]}</Chip>
                  <small className={t.vencimento && t.vencimento < hoje ? 'bad' : 'muted'}>{fmtDateBR(t.vencimento)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Nenhuma tarefa pendente.</p>
          )}
        </section>
      </div>
    </>
  );
}

function MiniLista({ itens, L, vazio }: { itens: import('../types').Lancamento[]; L: ReturnType<typeof useLookups>; vazio: string }) {
  if (!itens.length) return <p className="muted small">{vazio}</p>;
  return (
    <ul className="mini-list">
      {itens.slice(0, 6).map((l) => (
        <li key={l.id}>
          <span className="date-pill">
            <b>{parseDate(l.vencimento).getDate()}</b>
            <small>{parseDate(l.vencimento).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</small>
          </span>
          <span className="grow cell-main">
            <b className="ellipsis">{l.descricao}</b>
            <small className="muted ellipsis">{L.nomePessoa(l.pessoaTipo, l.pessoaId, l.pessoaNome) || L.nomeCat(l.categoriaId)}</small>
          </span>
          <span className="cell-main r">
            <b>{brl(restante(l))}</b>
            <StatusChip s={statusDe(l)} />
          </span>
        </li>
      ))}
      {itens.length > 6 && <li className="muted small">… e mais {itens.length - 6}</li>}
    </ul>
  );
}
