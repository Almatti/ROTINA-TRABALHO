import { useMemo, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { NumInput, Tabs } from '../../components/ui';
import { addDays, brl, today } from '../../lib/format';
import { salvarEmpresa, useEmp, useEmpresaAtiva } from '../db';
import { NATUREZA_LABEL, NAO_OPERACIONAL, periodoPreset, r2, restante, saldoTotal, serieSaldo, statusDe, valorPago, ultimaBaixa } from '../calc';
import { useLookups } from '../hooks';
import { Chip, CrudPage, DataTable, FinHeader, Kpi, LinhaSaldo, ProgressBar, StatusChip, fmtDateBR, type FieldDef } from '../ui';
import { LancForm, novoLanc } from './LancForm';
import type { Investimento, Natureza } from '../types';

export default function Investimentos() {
  const [tab, setTab] = useState<'inv' | 'giro' | 'pro'>('inv');
  return (
    <>
      <FinHeader title="Investimentos e capital de giro" subtitle="Planejamento de investimentos, necessidade de caixa e retiradas dos sócios." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'inv', label: 'Investimentos' }, { id: 'giro', label: 'Capital de giro' }, { id: 'pro', label: 'Pró-labore e retiradas' }]} />
      <div className="mt">{tab === 'inv' ? <Invest /> : tab === 'giro' ? <Giro /> : <Retiradas />}</div>
    </>
  );
}

const ST: Record<Investimento['status'], [string, string]> = { planejado: ['Planejado', 'info'], andamento: ['Em andamento', 'brand'], concluido: ['Concluído', 'ok'], cancelado: ['Cancelado', 'muted'] };

function Invest() {
  const lancs = useEmp('lancamentos');
  const invs = useEmp('investimentos');
  const realizado = (i: Investimento) => r2(lancs.filter((l) => l.investimentoId === i.id && l.status !== 'cancelado').reduce((s, l) => s + valorPago(l), 0));
  const schema: FieldDef[] = [
    { k: 'nome', label: 'Investimento', req: true },
    { k: 'objetivo', label: 'Objetivo', full: true },
    { k: 'valorPrevisto', label: 'Valor previsto', type: 'money' },
    { k: 'data', label: 'Data planejada', type: 'date' },
    { k: 'responsavel', label: 'Responsável' },
    { k: 'prazo', label: 'Prazo esperado de retorno', placeholder: 'Ex.: 12 meses' },
    { k: 'retornoEsperado', label: 'Retorno esperado', placeholder: 'Ex.: +R$ 3.000/mês em vendas' },
    { k: 'status', label: 'Situação', type: 'select', options: Object.entries(ST).map(([k, v]) => [k, v[0]]) },
    { k: 'resultado', label: 'Resultado observado', type: 'textarea' },
    { k: 'observacoes', label: 'Observações', type: 'textarea' },
    { k: 'anexos', label: 'Documentos', type: 'files' },
  ];
  const ativos = invs.filter((i) => i.status !== 'cancelado');
  return (
    <CrudPage
      embed
      col="investimentos"
      titulo=""
      schema={schema}
      rotuloNovo="Novo investimento"
      nomeItem={(i) => i.nome}
      vazio={() => ({ nome: '', objetivo: '', valorPrevisto: 0, data: today(), responsavel: '', prazo: '', retornoEsperado: '', resultado: '', status: 'planejado', observacoes: '', anexos: [] })}
      extraForm={(v) => v.id && <p className="small muted mt">O valor realizado vem das despesas do Financeiro vinculadas a este investimento (campo “Investimento”). Realizado: <b>{brl(realizado(v))}</b>.</p>}
      topo={() => (
        <div className="kpis mb">
          <Kpi label="Planejado" value={brl(ativos.reduce((s, i) => s + i.valorPrevisto, 0))} natur="previsto" />
          <Kpi label="Realizado" value={brl(ativos.reduce((s, i) => s + realizado(i), 0))} natur="realizado" tone="brand" />
        </div>
      )}
      busca={(i) => `${i.nome} ${i.objetivo}`}
      filtros={[{ label: 'Situação', options: Object.entries(ST).map(([k, v]) => [k, v[0]]), test: (i, v) => i.status === v }]}
      ordenar={(a, b) => (a.data || '').localeCompare(b.data || '')}
      colunas={[
        { label: 'Investimento', render: (i) => <div className="cell-main"><b>{i.nome}</b><small className="muted">{[i.objetivo, i.responsavel].filter(Boolean).join(' · ')}</small></div> },
        { label: 'Data', render: (i) => fmtDateBR(i.data), hideMobile: true },
        { label: 'Previsto', right: true, render: (i) => brl(i.valorPrevisto) },
        { label: 'Realizado', right: true, render: (i) => <div className="cell-main r"><b>{brl(realizado(i))}</b>{i.valorPrevisto > 0 && <ProgressBar v={(realizado(i) / i.valorPrevisto) * 100} tone={realizado(i) > i.valorPrevisto ? 'bad' : undefined} />}</div> },
        { label: 'Retorno esperado', render: (i) => i.retornoEsperado || '—', hideMobile: true },
        { label: 'Situação', render: (i) => <Chip tone={ST[i.status][1]}>{ST[i.status][0]}</Chip> },
      ]}
    />
  );
}

export function useCapitalGiro(horizonte = 90) {
  const lancs = useEmp('lancamentos');
  const contas = useEmp('contas');
  const emp = useEmpresaAtiva();
  return useMemo(() => {
    const hoje = today();
    const saldo = saldoTotal(contas, lancs, hoje);
    const abertos = lancs.filter((l) => l.tipo !== 'transferencia' && l.status !== 'cancelado' && restante(l) > 0);
    const ate = (d: string, tipo: 'receita' | 'despesa') => r2(abertos.filter((l) => l.tipo === tipo && l.vencimento <= d).reduce((s, l) => s + restante(l), 0));
    const semanas = Array.from({ length: Math.ceil(horizonte / 7) }, (_, i) => {
      const ini = addDays(hoje, i * 7), fim = addDays(hoje, i * 7 + 6);
      const ent = r2(abertos.filter((l) => l.tipo === 'receita' && (i === 0 ? l.vencimento <= fim : l.vencimento >= ini && l.vencimento <= fim)).reduce((s, l) => s + restante(l), 0));
      const sai = r2(abertos.filter((l) => l.tipo === 'despesa' && (i === 0 ? l.vencimento <= fim : l.vencimento >= ini && l.vencimento <= fim)).reduce((s, l) => s + restante(l), 0));
      return { ini, fim, ent, sai };
    });
    let acc = saldo;
    const proj = semanas.map((s) => ({ ...s, saldo: (acc = r2(acc + s.ent - s.sai)) }));
    const reserva = emp?.reservaMinima ?? 0;
    const primeiraFalta = proj.find((p) => p.saldo < reserva);
    const atrasadosPagar = r2(abertos.filter((l) => l.tipo === 'despesa' && l.vencimento < hoje).reduce((s, l) => s + restante(l), 0));
    return {
      saldo,
      pagar30: ate(addDays(hoje, 30), 'despesa'),
      receber30: ate(addDays(hoje, 30), 'receita'),
      atrasadosPagar,
      comprometido: ate(addDays(hoje, horizonte), 'despesa'),
      proj,
      reserva,
      primeiraFalta,
      necessidade: primeiraFalta ? r2(reserva - Math.min(...proj.map((p) => p.saldo))) : 0,
      serie: serieSaldo(contas, lancs, { inicio: hoje, fim: addDays(hoje, horizonte) }),
    };
  }, [lancs, contas, emp?.reservaMinima, horizonte]);
}

function Giro() {
  const emp = useEmpresaAtiva()!;
  const g = useCapitalGiro(90);
  return (
    <>
      <div className="kpis">
        <Kpi label="Saldo disponível hoje" value={brl(g.saldo)} natur="realizado" tone="brand" />
        <Kpi label="A pagar em 30 dias" value={brl(g.pagar30)} hint={g.atrasadosPagar ? `inclui ${brl(g.atrasadosPagar)} em atraso` : undefined} natur="pendente" />
        <Kpi label="A receber em 30 dias" value={brl(g.receber30)} natur="previsto" />
        <Kpi label="Saldo projetado em 30 dias" value={brl(r2(g.saldo + g.receber30 - g.pagar30))} natur="previsto" tone={g.saldo + g.receber30 - g.pagar30 < g.reserva ? 'bad' : undefined} />
      </div>
      {g.primeiraFalta ? (
        <div className="alert alert-bad mt">
          <AlertTriangle size={18} />
          <div>
            <b>Possível falta de caixa</b>: na semana de {fmtDateBR(g.primeiraFalta.ini)} o saldo projetado ({brl(g.primeiraFalta.saldo)}) fica abaixo da reserva mínima ({brl(g.reserva)}). Necessidade estimada: <b>{brl(g.necessidade)}</b>. Projeção baseada apenas nos lançamentos cadastrados.
          </div>
        </div>
      ) : (
        <div className="alert alert-ok mt">Sem falta de caixa prevista nos próximos 90 dias com os lançamentos cadastrados.</div>
      )}
      <div className="grid-2 mt">
        <section className="card">
          <div className="card-head"><h2>Reserva mínima de caixa</h2></div>
          <p className="small muted mb">Valor que a empresa deve manter disponível. Usado nos alertas.</p>
          <NumInput prefix="R$" value={emp.reservaMinima} onChange={(n) => salvarEmpresa({ ...emp, reservaMinima: n })} />
        </section>
        <section className="card">
          <div className="card-head"><h2>Saldo projetado — 90 dias</h2></div>
          <LinhaSaldo pts={g.serie} height={160} />
        </section>
      </div>
      <section className="card mt">
        <div className="card-head"><h2>Projeção semanal de entradas e saídas</h2></div>
        <DataTable
          rows={g.proj.map((p) => ({ ...p, id: p.ini }))}
          vazio=""
          colunas={[
            { label: 'Semana', render: (p) => `${fmtDateBR(p.ini)} a ${fmtDateBR(p.fim)}` },
            { label: 'Entradas previstas', right: true, render: (p) => <span className="pos">{brl(p.ent)}</span> },
            { label: 'Saídas previstas', right: true, render: (p) => <span className="neg">{brl(p.sai)}</span> },
            { label: 'Saldo projetado', right: true, render: (p) => <b className={p.saldo < g.reserva ? 'bad' : ''}>{brl(p.saldo)}</b> },
          ]}
        />
        <p className="small muted mt-xs">A primeira semana inclui valores já vencidos e ainda não quitados.</p>
      </section>
    </>
  );
}

const NAT_SOCIO: Natureza[] = ['prolabore', 'retirada', 'distribuicao', 'reembolso', 'adiantamento_socio', 'pessoal'];

function Retiradas() {
  const lancs = useEmp('lancamentos');
  const planos = useEmp('planosRetirada');
  const L = useLookups();
  const [edit, setEdit] = useState<any>(null);
  const mes = periodoPreset('mes');
  const doMes = lancs.filter((l) => l.tipo === 'despesa' && NAT_SOCIO.includes(l.natureza) && l.status !== 'cancelado' && l.pagamentos.some((p) => p.data >= mes.inicio && p.data <= mes.fim));
  const efetivoMes = (t: Natureza) => r2(doMes.filter((l) => l.natureza === t).reduce((s, l) => s + l.pagamentos.filter((p) => p.data >= mes.inicio && p.data <= mes.fim).reduce((a, p) => a + p.valor, 0), 0));
  const fator = { mensal: 1, quinzenal: 2, semanal: 4.33, anual: 1 / 12, eventual: 0 };
  const schema: FieldDef[] = [
    { k: 'tipo', label: 'Tipo', type: 'select', options: NAT_SOCIO.map((n) => [n, NATUREZA_LABEL[n]]) },
    { k: 'descricao', label: 'Descrição', req: true, placeholder: 'Ex.: Pró-labore João' },
    { k: 'beneficiario', label: 'Beneficiário' },
    { k: 'valorPrevisto', label: 'Valor previsto', type: 'money', req: true },
    { k: 'frequencia', label: 'Frequência', type: 'select', options: [['mensal', 'Mensal'], ['quinzenal', 'Quinzenal'], ['semanal', 'Semanal'], ['anual', 'Anual'], ['eventual', 'Eventual']] },
    { k: 'dia', label: 'Dia previsto da retirada', type: 'number' },
    { k: 'contaId', label: 'Conta de origem', type: 'select', options: () => L.contaOpts() },
    { k: 'ativo', label: 'Ativo', type: 'bool' },
  ];
  const historico = lancs.filter((l) => l.tipo === 'despesa' && NAT_SOCIO.includes(l.natureza)).sort((a, b) => b.vencimento.localeCompare(a.vencimento));
  return (
    <>
      <p className="small muted mb">Pró-labore, retiradas, distribuição de lucros, reembolsos e despesas pessoais são classificados pela natureza escolhida e ficam fora das despesas operacionais. O sistema não reclassifica automaticamente.</p>
      <div className="kpis mb">
        {(['prolabore', 'retirada', 'distribuicao', 'pessoal'] as Natureza[]).map((n) => (
          <Kpi key={n} label={`${NATUREZA_LABEL[n]} no mês`} value={brl(efetivoMes(n))} natur="realizado" hint={`previsto ${brl(r2(planos.filter((p) => p.ativo && p.tipo === n).reduce((s, p) => s + p.valorPrevisto * fator[p.frequencia], 0)))}`} />
        ))}
      </div>
      <h2 className="mb">Planos de retirada</h2>
      <CrudPage
        embed
        col="planosRetirada"
        titulo=""
        schema={schema}
        rotuloNovo="Novo plano"
        nomeItem={(p) => p.descricao}
        vazio={() => ({ tipo: 'prolabore', descricao: '', beneficiario: '', valorPrevisto: 0, frequencia: 'mensal', dia: 5, contaId: '', ativo: true })}
        busca={(p) => `${p.descricao} ${p.beneficiario}`}
        acoesLinha={(p) => (
          <button
            className="btn xs"
            onClick={() => {
              const cat = L.categorias.find((c) => c.tipo === 'despesa' && c.natureza === p.tipo && !c.paiId);
              setEdit(novoLanc('despesa', { descricao: p.descricao, valor: p.valorPrevisto, natureza: p.tipo, contaId: p.contaId, categoriaId: cat?.id ?? '', origem: 'retirada' }));
            }}
          >
            Registrar
          </button>
        )}
        colunas={[
          { label: 'Plano', render: (p) => <div className="cell-main"><b>{p.descricao}</b><small className="muted">{NATUREZA_LABEL[p.tipo]}{p.beneficiario ? ` · ${p.beneficiario}` : ''}</small></div> },
          { label: 'Previsto', right: true, render: (p) => brl(p.valorPrevisto) },
          { label: 'Frequência', render: (p) => `${p.frequencia}${p.dia ? `, dia ${p.dia}` : ''}` },
          { label: 'Conta', render: (p) => L.nomeConta(p.contaId), hideMobile: true },
          { label: 'Situação', render: (p) => <Chip tone={p.ativo ? 'ok' : 'muted'}>{p.ativo ? 'Ativo' : 'Inativo'}</Chip> },
        ]}
      />
      <div className="row between mt mb">
        <h2>Histórico de retiradas</h2>
        <button className="btn primary" onClick={() => setEdit(novoLanc('despesa', { natureza: 'retirada', descricao: 'Retirada', origem: 'retirada' }))}><Plus size={16} /> Registrar retirada</button>
      </div>
      <DataTable
        rows={historico}
        vazio="Nenhuma retirada registrada."
        onRow={(l) => setEdit({ ...l })}
        colunas={[
          { label: 'Vencimento', render: (l) => fmtDateBR(l.vencimento) },
          { label: 'Descrição', render: (l) => <div className="cell-main"><b>{l.descricao}</b><small className="muted">{NATUREZA_LABEL[l.natureza]} · {L.nomeConta(l.contaId)}</small></div> },
          { label: 'Retirado em', render: (l) => fmtDateBR(ultimaBaixa(l)) },
          { label: 'Valor', right: true, render: (l) => brl(l.valor) },
          { label: 'Efetivo', right: true, render: (l) => brl(valorPago(l)) },
          { label: 'Situação', render: (l) => <StatusChip s={statusDe(l)} /> },
        ]}
      />
      <LancForm inicial={edit} onClose={() => setEdit(null)} />
    </>
  );
}

