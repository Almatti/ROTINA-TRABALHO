import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { Field, Tabs } from '../../components/ui';
import { brl, today } from '../../lib/format';
import { uid, useEmp } from '../db';
import { r2, realizado, saldoTotal } from '../calc';
import { Chip, CrudPage, FinHeader, ProgressBar, fmtDateBR, type FieldDef } from '../ui';
import type { AcaoPlano, Objetivo, Tarefa } from '../types';

export default function Estrategia() {
  const [tab, setTab] = useState<'obj' | 'tar'>('obj');
  return (
    <>
      <FinHeader title="Estratégia e planejamento" subtitle="Objetivos, metas ligadas aos resultados financeiros, planos de ação e tarefas." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'obj', label: 'Objetivos e metas' }, { id: 'tar', label: 'Tarefas e lembretes' }]} />
      <div className="mt">{tab === 'obj' ? <Objetivos /> : <Tarefas />}</div>
    </>
  );
}

const IND: Record<Objetivo['indicador'], string> = {
  manual: 'Valor informado manualmente',
  receita: 'Receitas realizadas no período',
  despesa: 'Despesas realizadas no período (meta = teto)',
  resultado: 'Resultado (receitas − despesas) no período',
  saldo: 'Saldo disponível em contas',
};

export function useValorObjetivo() {
  const lancs = useEmp('lancamentos');
  const contas = useEmp('contas');
  return (o: Objetivo) => {
    const p = { inicio: o.inicio || '0000-01-01', fim: o.prazo || today() };
    switch (o.indicador) {
      case 'receita': return realizado(lancs, p).receitas;
      case 'despesa': return realizado(lancs, p).despesas;
      case 'resultado': return realizado(lancs, p).resultado;
      case 'saldo': return saldoTotal(contas, lancs, today());
      default: return o.valorAtual;
    }
  };
}

export const progressoObj = (o: Objetivo, atual: number) => {
  if (!o.meta) return o.acoes.length ? (o.acoes.filter((a) => a.feito).length / o.acoes.length) * 100 : 0;
  if (o.indicador === 'despesa') return atual <= o.meta ? 100 : Math.max(0, 100 - ((atual - o.meta) / o.meta) * 100);
  return (atual / o.meta) * 100;
};

function Acoes({ v, set }: { v: Objetivo; set: (o: Objetivo) => void }) {
  const [n, setN] = useState<AcaoPlano>({ id: '', texto: '', responsavel: '', prazo: '', feito: false });
  const up = (id: string, p: Partial<AcaoPlano>) => set({ ...v, acoes: v.acoes.map((a) => (a.id === id ? { ...a, ...p } : a)) });
  return (
    <div className="sub-card mt">
      <strong>Plano de ação</strong>
      {v.acoes.map((a) => (
        <div key={a.id} className={`acao ${a.feito ? 'done' : ''}`}>
          <button className={`chk ${a.feito ? 'on' : ''}`} onClick={() => up(a.id, { feito: !a.feito })} aria-label="Concluir">{a.feito && <Check size={13} />}</button>
          <input value={a.texto} onChange={(e) => up(a.id, { texto: e.target.value })} />
          <input value={a.responsavel} placeholder="Responsável" onChange={(e) => up(a.id, { responsavel: e.target.value })} />
          <input type="date" value={a.prazo} onChange={(e) => up(a.id, { prazo: e.target.value })} />
          <button className="icon-btn" aria-label="Remover ação" onClick={() => set({ ...v, acoes: v.acoes.filter((x) => x.id !== a.id) })}><X size={14} /></button>
        </div>
      ))}
      <div className="acao">
        <span />
        <input value={n.texto} placeholder="Nova ação…" onChange={(e) => setN({ ...n, texto: e.target.value })} />
        <input value={n.responsavel} placeholder="Responsável" onChange={(e) => setN({ ...n, responsavel: e.target.value })} />
        <input type="date" value={n.prazo} onChange={(e) => setN({ ...n, prazo: e.target.value })} />
        <button className="icon-btn" aria-label="Adicionar ação" onClick={() => { if (!n.texto.trim()) return; set({ ...v, acoes: [...v.acoes, { ...n, id: uid() }] }); setN({ id: '', texto: '', responsavel: '', prazo: '', feito: false }); }}><Plus size={14} /></button>
      </div>
    </div>
  );
}

function Objetivos() {
  const valor = useValorObjetivo();
  const schema: FieldDef[] = [
    { k: 'titulo', label: 'Objetivo', req: true, full: true },
    { k: 'descricao', label: 'Descrição', type: 'textarea' },
    { k: 'indicador', label: 'Indicador', type: 'select', options: Object.entries(IND) },
    { k: 'meta', label: 'Meta (valor)', type: 'money', hint: 'Deixe 0 para medir só pelas ações concluídas.' },
    { k: 'valorAtual', label: 'Valor atual', type: 'number', show: (v) => v.indicador === 'manual' },
    { k: 'inicio', label: 'Início', type: 'date' },
    { k: 'prazo', label: 'Prazo', type: 'date' },
    { k: 'responsavel', label: 'Responsável' },
    { k: 'status', label: 'Situação', type: 'select', options: [['ativo', 'Ativo'], ['concluido', 'Concluído'], ['pausado', 'Pausado'], ['cancelado', 'Cancelado']] },
  ];
  return (
    <CrudPage
      embed
      col="objetivos"
      titulo=""
      schema={schema}
      rotuloNovo="Novo objetivo"
      nomeItem={(o) => o.titulo}
      vazio={() => ({ titulo: '', descricao: '', indicador: 'receita', meta: 0, valorAtual: 0, inicio: today().slice(0, 8) + '01', prazo: '', responsavel: '', status: 'ativo', acoes: [] })}
      extraForm={(v, set) => (
        <>
          {v.indicador !== 'manual' && <p className="small muted mt">Valor atual calculado do financeiro: <b>{brl(valor(v))}</b> (período de {fmtDateBR(v.inicio)} a {fmtDateBR(v.prazo || today())}).</p>}
          <Acoes v={v} set={set} />
        </>
      )}
      busca={(o) => `${o.titulo} ${o.descricao} ${o.responsavel}`}
      filtros={[{ label: 'Situação', options: [['ativo', 'Ativos'], ['concluido', 'Concluídos'], ['pausado', 'Pausados'], ['cancelado', 'Cancelados']], test: (o, v) => o.status === v }]}
      ordenar={(a, b) => (a.prazo || '9').localeCompare(b.prazo || '9')}
      colunas={[
        { label: 'Objetivo', render: (o) => <div className="cell-main"><b>{o.titulo}</b><small className="muted">{IND[o.indicador]}{o.responsavel ? ` · ${o.responsavel}` : ''}</small></div> },
        { label: 'Atual / meta', right: true, render: (o) => <div className="cell-main r"><b>{o.indicador === 'manual' ? r2(valor(o)).toLocaleString('pt-BR') : brl(valor(o))}</b><small className="muted">{o.meta ? (o.indicador === 'manual' ? `meta ${o.meta.toLocaleString('pt-BR')}` : `meta ${brl(o.meta)}`) : 'sem meta numérica'}</small></div> },
        { label: 'Progresso', render: (o) => { const p = progressoObj(o, valor(o)); return <div style={{ minWidth: 110 }}><ProgressBar v={p} /><small className="muted">{Math.round(p)}% · {o.acoes.filter((a) => a.feito).length}/{o.acoes.length} ações</small></div>; } },
        { label: 'Prazo', render: (o) => <span className={o.prazo && o.prazo < today() && o.status === 'ativo' ? 'bad' : ''}>{fmtDateBR(o.prazo)}</span>, hideMobile: true },
        { label: 'Situação', render: (o) => <Chip tone={o.status === 'ativo' ? 'brand' : o.status === 'concluido' ? 'ok' : 'muted'}>{{ ativo: 'Ativo', concluido: 'Concluído', pausado: 'Pausado', cancelado: 'Cancelado' }[o.status]}</Chip> },
      ]}
    />
  );
}

export const PRIORIDADE: Record<Tarefa['prioridade'], [string, string]> = { baixa: ['Baixa', 'muted'], media: ['Média', 'info'], alta: ['Alta', 'bad'] };
export const STATUS_TAREFA: Record<Tarefa['status'], string> = { pendente: 'Pendente', andamento: 'Em andamento', concluida: 'Concluída', cancelada: 'Cancelada' };

export function Tarefas() {
  const lancs = useEmp('lancamentos');
  const forns = useEmp('fornecedores');
  const obrs = useEmp('obrigacoes');
  const camps = useEmp('campanhas');
  const invs = useEmp('investimentos');
  const opcoesVinculo = (tipo: string): [string, string][] => {
    const m: Record<string, [string, string][]> = {
      lancamento: lancs.filter((l) => l.status !== 'cancelado').slice(-300).map((l) => [l.id, `${fmtDateBR(l.vencimento)} · ${l.descricao}`]),
      fornecedor: forns.map((f) => [f.id, f.nome]),
      obrigacao: obrs.map((o) => [o.id, `${o.nome} (${fmtDateBR(o.vencimento)})`]),
      campanha: camps.map((c) => [c.id, c.nome]),
      investimento: invs.map((i) => [i.id, i.nome]),
    };
    return [['', '—'], ...(m[tipo] ?? [])];
  };
  const nomeVinculo = (t: Tarefa) => opcoesVinculo(t.vinculoTipo).find((x) => x[0] === t.vinculoId)?.[1];
  const schema: FieldDef[] = [
    { k: 'titulo', label: 'Título', req: true, full: true },
    { k: 'descricao', label: 'Descrição', type: 'textarea' },
    { k: 'vencimento', label: 'Vencimento', type: 'date' },
    { k: 'lembrete', label: 'Lembrar em', type: 'date', hint: 'Aparece nos alertas do painel a partir desta data.' },
    { k: 'responsavel', label: 'Responsável' },
    { k: 'prioridade', label: 'Prioridade', type: 'select', options: Object.entries(PRIORIDADE).map(([k, v]) => [k, v[0]]) },
    { k: 'status', label: 'Situação', type: 'select', options: Object.entries(STATUS_TAREFA) },
    { k: 'categoria', label: 'Categoria', placeholder: 'Financeiro, fiscal, compras…' },
    { k: 'vinculoTipo', label: 'Vincular a', type: 'select', options: [['', 'Nada'], ['lancamento', 'Lançamento'], ['fornecedor', 'Fornecedor'], ['obrigacao', 'Obrigação fiscal'], ['campanha', 'Campanha'], ['investimento', 'Investimento']] },
  ];
  return (
    <CrudPage
      embed
      col="tarefas"
      titulo=""
      schema={schema}
      extraForm={(v, set) =>
        v.vinculoTipo ? (
          <div className="form mt">
            <Field label="Item vinculado">
              <select value={v.vinculoId} onChange={(e) => set({ ...v, vinculoId: e.target.value })}>
                {opcoesVinculo(v.vinculoTipo).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
          </div>
        ) : null
      }
      rotuloNovo="Nova tarefa"
      nomeItem={(t) => t.titulo}
      vazio={() => ({ titulo: '', descricao: '', vencimento: today(), lembrete: '', responsavel: '', prioridade: 'media', status: 'pendente', categoria: '', vinculoTipo: '', vinculoId: '' })}
      busca={(t) => `${t.titulo} ${t.descricao} ${t.responsavel} ${t.categoria}`}
      filtros={[
        { label: 'Situação', options: Object.entries(STATUS_TAREFA), test: (t, v) => t.status === v },
        { label: 'Prioridade', options: Object.entries(PRIORIDADE).map(([k, v]) => [k, v[0]]), test: (t, v) => t.prioridade === v },
      ]}
      ordenar={(a, b) => Number(a.status === 'concluida' || a.status === 'cancelada') - Number(b.status === 'concluida' || b.status === 'cancelada') || (a.vencimento || '9').localeCompare(b.vencimento || '9')}
      colunas={[
        { label: 'Tarefa', render: (t) => <div className="cell-main"><b className={t.status === 'concluida' ? 'strike' : ''}>{t.titulo}</b><small className="muted">{[t.categoria, t.responsavel, nomeVinculo(t)].filter(Boolean).join(' · ')}</small></div> },
        { label: 'Vencimento', render: (t) => <span className={t.vencimento && t.vencimento < today() && (t.status === 'pendente' || t.status === 'andamento') ? 'bad' : ''}>{fmtDateBR(t.vencimento)}</span> },
        { label: 'Prioridade', render: (t) => <Chip tone={PRIORIDADE[t.prioridade][1]}>{PRIORIDADE[t.prioridade][0]}</Chip>, hideMobile: true },
        { label: 'Situação', render: (t) => <Chip tone={t.status === 'concluida' ? 'ok' : t.status === 'cancelada' ? 'muted' : 'brand'}>{STATUS_TAREFA[t.status]}</Chip> },
      ]}
    />
  );
}
