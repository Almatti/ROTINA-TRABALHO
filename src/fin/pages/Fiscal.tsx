import { useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { Tabs } from '../../components/ui';
import { brl, fmtDateTime, fmtMonth, isoDate, parseDate, today, addDays } from '../../lib/format';
import { criar, useEmp, useEmpresaAtiva } from '../db';
import { addMeses } from '../calc';
import { Chip, CrudPage, FinHeader, Kpi, fmtDateBR, toast, type FieldDef } from '../ui';
import { fmtCnpj } from '../cnpj';
import type { Obrigacao } from '../types';

export const STATUS_OBR: Record<Obrigacao['status'], [string, string]> = {
  pendente: ['Pendente', 'brand'],
  preparacao: ['Em preparação', 'info'],
  enviado: ['Enviado', 'ok'],
  pago: ['Pago', 'ok'],
  dispensado: ['Dispensado', 'muted'],
};
export const obrVencida = (o: Obrigacao) => (o.status === 'pendente' || o.status === 'preparacao') && o.vencimento < today();
const REGIME: Record<string, string> = { '': 'Não informado', mei: 'MEI', simples: 'Simples Nacional', presumido: 'Lucro Presumido', real: 'Lucro Real', outro: 'Outro' };

export default function Fiscal() {
  const [tab, setTab] = useState<'dados' | 'obr' | 'cal' | 'docs'>('obr');
  return (
    <>
      <FinHeader title="Fiscal" subtitle="Organização de obrigações, guias e documentos. Não substitui a orientação do contador." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'obr', label: 'Obrigações e impostos' }, { id: 'cal', label: 'Calendário fiscal' }, { id: 'docs', label: 'Documentos fiscais' }, { id: 'dados', label: 'Dados fiscais' }]} />
      <div className="mt">
        {tab === 'dados' && <Dados />}
        {tab === 'obr' && <Obrigacoes />}
        {tab === 'cal' && <Calendario />}
        {tab === 'docs' && <Docs />}
      </div>
    </>
  );
}

function Dados() {
  const e = useEmpresaAtiva()!;
  const linhas: [string, string][] = [
    ['Razão social', e.razaoSocial], ['Nome fantasia', e.nomeFantasia], ['CNPJ', e.cnpj ? fmtCnpj(e.cnpj) : ''], ['Regime tributário', REGIME[e.regimeTributario]],
    ['Inscrição estadual', e.inscricaoEstadual], ['Inscrição municipal', e.inscricaoMunicipal], ['Situação cadastral', e.situacaoCadastral], ['Atividade principal (CNAE)', e.atividadePrincipal],
    ['Endereço', e.endereco], ['Contador / escritório', e.contador], ['Contato do contador', e.contadorContato],
  ];
  return (
    <section className="card">
      <table className="tbl mini">
        <tbody>{linhas.map(([k, v]) => <tr key={k}><td className="muted">{k}</td><td>{v || <span className="muted">não informado</span>}</td></tr>)}</tbody>
      </table>
      <p className="small muted mt">
        {e.consultaCnpj ? <>Dados cadastrais consultados em <b>{e.consultaCnpj.fonte}</b> em {fmtDateTime(e.consultaCnpj.em)} e revisados pelo usuário. </> : 'Dados informados manualmente. '}
        O regime tributário, impostos e alíquotas não são presumidos pelo sistema: confirme com o contador.
      </p>
      <a className="btn mt" href="#/fin/config">Editar dados da empresa</a>
    </section>
  );
}

const schemaObr: FieldDef[] = [
  { k: 'nome', label: 'Obrigação / imposto', req: true, placeholder: 'Ex.: DAS, FGTS, DCTFWeb, alvará…' },
  { k: 'tipo', label: 'Tipo', type: 'select', options: [['imposto', 'Imposto / guia'], ['acessoria', 'Obrigação acessória'], ['declaracao', 'Declaração'], ['taxa', 'Taxa / licença'], ['outro', 'Outro']] },
  { k: 'competencia', label: 'Competência', type: 'month' },
  { k: 'vencimento', label: 'Vencimento', type: 'date', req: true },
  { k: 'valor', label: 'Valor (se houver)', type: 'money', hint: 'Informe o valor da guia emitida; o sistema não calcula impostos.' },
  { k: 'status', label: 'Situação', type: 'select', options: Object.entries(STATUS_OBR).map(([k, v]) => [k, v[0]]) },
  { k: 'responsavel', label: 'Responsável' },
  { k: 'repetir', label: 'Repete', type: 'select', options: [['nao', 'Não'], ['mensal', 'Todo mês'], ['trimestral', 'A cada trimestre'], ['anual', 'Todo ano']] },
  { k: 'observacoes', label: 'Observações', type: 'textarea' },
  { k: 'anexos', label: 'Guias e comprovantes', type: 'files' },
];

function Obrigacoes() {
  const obrs = useEmp('obrigacoes');
  const proximaDe = (o: Obrigacao) => {
    const m = o.repetir === 'mensal' ? 1 : o.repetir === 'trimestral' ? 3 : 12;
    const venc = addMeses(o.vencimento, m);
    return { venc, comp: o.competencia ? addMeses(o.competencia + '-01', m).slice(0, 7) : '' };
  };
  const gerarProxima = (o: Obrigacao) => {
    const { venc, comp } = proximaDe(o);
    if (obrs.some((x) => x.nome === o.nome && x.vencimento === venc)) return toast('A próxima já existe');
    criar('obrigacoes', { nome: o.nome, tipo: o.tipo, competencia: comp, vencimento: venc, valor: 0, status: 'pendente', responsavel: o.responsavel, repetir: o.repetir, observacoes: '', anexos: [] });
    toast(`Criada para ${fmtDateBR(venc)}`);
  };
  const ab = obrs.filter((o) => o.status === 'pendente' || o.status === 'preparacao');
  return (
    <CrudPage
      embed
      col="obrigacoes"
      titulo=""
      schema={schemaObr}
      rotuloNovo="Nova obrigação"
      nomeItem={(o) => o.nome}
      vazio={() => ({ nome: '', tipo: 'imposto', competencia: today().slice(0, 7), vencimento: '', valor: 0, status: 'pendente', responsavel: '', repetir: 'nao', observacoes: '', anexos: [] })}
      busca={(o) => `${o.nome} ${o.responsavel}`}
      filtros={[{ label: 'Situação', options: [...Object.entries(STATUS_OBR).map(([k, v]) => [k, v[0]] as [string, string]), ['vencida', 'Vencidas']], test: (o, v) => (v === 'vencida' ? obrVencida(o) : o.status === v) }]}
      ordenar={(a, b) => a.vencimento.localeCompare(b.vencimento)}
      topo={() => (
        <div className="kpis mb">
          <Kpi label="Pendentes" value={ab.length} />
          <Kpi label="Vencidas" value={ab.filter(obrVencida).length} tone={ab.some(obrVencida) ? 'bad' : undefined} />
          <Kpi label="Vencem em 15 dias" value={ab.filter((o) => o.vencimento >= today() && o.vencimento <= addDays(today(), 15)).length} />
          <Kpi label="Valor das guias pendentes" value={brl(ab.reduce((s, o) => s + o.valor, 0))} natur="previsto" />
        </div>
      )}
      acoesLinha={(o) => (o.repetir !== 'nao' ? <button className="icon-btn" title="Criar a próxima" aria-label="Criar a próxima" onClick={() => gerarProxima(o)}><RefreshCw size={15} /></button> : null)}
      colunas={[
        { label: 'Vencimento', render: (o) => <span className={obrVencida(o) ? 'bad' : ''}>{fmtDateBR(o.vencimento)}</span> },
        { label: 'Obrigação', render: (o) => <div className="cell-main"><b>{o.nome}</b><small className="muted">{[o.competencia && `comp. ${o.competencia.split('-').reverse().join('/')}`, o.responsavel, o.repetir !== 'nao' && 'recorrente'].filter(Boolean).join(' · ')}</small></div> },
        { label: 'Valor', right: true, render: (o) => (o.valor ? brl(o.valor) : '—') },
        { label: 'Situação', render: (o) => (obrVencida(o) ? <Chip tone="bad">Vencida</Chip> : <Chip tone={STATUS_OBR[o.status][1]}>{STATUS_OBR[o.status][0]}</Chip>) },
        { label: 'Anexos', render: (o) => o.anexos.length || '—', hideMobile: true },
      ]}
    />
  );
}

function Calendario() {
  const obrs = useEmp('obrigacoes');
  const [mes, setMes] = useState(today().slice(0, 7));
  const [y, m] = mes.split('-').map(Number);
  const primeiro = new Date(y, m - 1, 1);
  const inicio = addDays(isoDate(primeiro), -primeiro.getDay());
  const dias = Array.from({ length: 42 }, (_, i) => addDays(inicio, i));
  return (
    <section className="card">
      <div className="row between mb">
        <button className="fx-round" onClick={() => setMes(addMeses(mes + '-01', -1).slice(0, 7))} aria-label="Mês anterior"><ChevronLeft size={16} /></button>
        <h2>{fmtMonth(mes)}</h2>
        <button className="fx-round" onClick={() => setMes(addMeses(mes + '-01', 1).slice(0, 7))} aria-label="Próximo mês"><ChevronRight size={16} /></button>
      </div>
      <div className="cal">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => <div key={d} className="cal-h">{d}</div>)}
        {dias.map((d) => {
          const doDia = obrs.filter((o) => o.vencimento === d);
          return (
            <div key={d} className={`cal-d ${d.slice(0, 7) !== mes ? 'out' : ''} ${d === today() ? 'hoje' : ''}`}>
              <span>{parseDate(d).getDate()}</span>
              {doDia.map((o) => <i key={o.id} className={`cal-ev ${obrVencida(o) ? 'bad' : o.status === 'pago' || o.status === 'enviado' ? 'ok' : ''}`} title={`${o.nome} — ${STATUS_OBR[o.status][0]}`}>{o.nome}</i>)}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Docs() {
  const schema: FieldDef[] = [
    { k: 'tipo', label: 'Tipo', req: true, placeholder: 'NF-e, NFS-e, recibo, guia, contrato…' },
    { k: 'numero', label: 'Número' },
    { k: 'data', label: 'Data', type: 'date' },
    { k: 'valor', label: 'Valor', type: 'money' },
    { k: 'parte', label: 'Emitente / destinatário' },
    { k: 'observacoes', label: 'Observações', type: 'textarea' },
    { k: 'anexos', label: 'Arquivos', type: 'files' },
  ];
  return (
    <CrudPage
      embed
      col="docsFiscais"
      titulo=""
      schema={schema}
      rotuloNovo="Novo documento"
      nomeItem={(d) => `${d.tipo} ${d.numero}`}
      vazio={() => ({ tipo: '', numero: '', data: today(), valor: 0, parte: '', observacoes: '', anexos: [] })}
      busca={(d) => `${d.tipo} ${d.numero} ${d.parte}`}
      ordenar={(a, b) => b.data.localeCompare(a.data)}
      colunas={[
        { label: 'Data', render: (d) => fmtDateBR(d.data) },
        { label: 'Documento', render: (d) => <div className="cell-main"><b>{d.tipo} {d.numero}</b><small className="muted">{d.parte}</small></div> },
        { label: 'Valor', right: true, render: (d) => (d.valor ? brl(d.valor) : '—') },
        { label: 'Arquivos', render: (d) => d.anexos.length || '—' },
      ]}
    />
  );
}
