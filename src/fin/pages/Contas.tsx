import { useState } from 'react';
import { Tabs } from '../../components/ui';
import { brl, today } from '../../lib/format';
import { useEmp } from '../db';
import { NATUREZA_LABEL, saldoConta, saldoTotal } from '../calc';
import { CrudPage, Chip, FinHeader, Kpi, confirmar, fmtDateBR, type FieldDef } from '../ui';
import type { Conta, TipoConta } from '../types';

export const TIPO_CONTA: Record<TipoConta, string> = {
  corrente: 'Conta corrente',
  poupanca: 'Poupança',
  carteira: 'Carteira digital',
  caixa: 'Caixa físico',
  cartao: 'Cartão (pré-pago/benefício)',
  investimento: 'Aplicação',
  outro: 'Outro',
};

export default function ContasPage() {
  const [tab, setTab] = useState<'contas' | 'cats'>('contas');
  return (
    <>
      <FinHeader title="Contas bancárias e carteiras" subtitle="Onde o dinheiro da empresa fica, e como ele é classificado." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'contas', label: 'Contas e carteiras' }, { id: 'cats', label: 'Categorias' }]} />
      <div className="mt">{tab === 'contas' ? <Contas /> : <Categorias />}</div>
    </>
  );
}

function Contas() {
  const lancs = useEmp('lancamentos');
  const contas = useEmp('contas');
  const schema: FieldDef[] = [
    { k: 'nome', label: 'Nome', req: true },
    { k: 'tipo', label: 'Tipo', type: 'select', options: Object.entries(TIPO_CONTA) },
    { k: 'banco', label: 'Banco / instituição' },
    { k: 'agencia', label: 'Agência' },
    { k: 'numero', label: 'Número da conta' },
    { k: 'saldoInicial', label: 'Saldo inicial', type: 'money', hint: 'Pode ser zero.' },
    { k: 'dataSaldoInicial', label: 'Data do saldo inicial', type: 'date', req: true, hint: 'Movimentos anteriores a esta data não entram no saldo.' },
    { k: 'ativa', label: 'Ativa', type: 'bool' },
  ];
  return (
    <CrudPage
      embed
      col="contas"
      titulo=""
      schema={schema}
      rotuloNovo="Nova conta"
      nomeItem={(c) => c.nome}
      vazio={() => ({ nome: '', tipo: 'corrente', banco: '', agencia: '', numero: '', saldoInicial: 0, dataSaldoInicial: today(), ativa: true })}
      busca={(c) => `${c.nome} ${c.banco} ${c.numero}`}
      filtros={[{ label: 'Situação', options: [['1', 'Ativas'], ['0', 'Inativas']], test: (c, v) => c.ativa === (v === '1') }]}
      ordenar={(a, b) => Number(b.ativa) - Number(a.ativa) || a.nome.localeCompare(b.nome)}
      topo={() => (
        <div className="kpis mb">
          <Kpi label="Saldo disponível (contas ativas)" value={brl(saldoTotal(contas, lancs, today()))} natur="realizado" tone="brand" />
          <Kpi label="Contas ativas" value={contas.filter((c) => c.ativa).length} />
        </div>
      )}
      aoExcluir={async (c) => {
        const usados = lancs.filter((l) => l.contaId === c.id || l.contaDestinoId === c.id || l.pagamentos.some((p) => p.contaId === c.id)).length;
        return confirmar({
          titulo: 'Excluir conta',
          mensagem: usados
            ? <>A conta “{c.nome}” tem <b>{usados}</b> lançamento(s) vinculados. Eles NÃO serão excluídos, mas ficarão sem conta visível no saldo. Prefira desativar a conta. Continuar?</>
            : <>A conta “{c.nome}” irá para a lixeira.</>,
        });
      }}
      colunas={[
        { label: 'Conta', render: (c: Conta) => <div className="cell-main"><b>{c.nome}</b><small className="muted">{[TIPO_CONTA[c.tipo], c.banco, c.agencia && `ag. ${c.agencia}`, c.numero && `c/c ${c.numero}`].filter(Boolean).join(' · ')}</small></div> },
        { label: 'Saldo inicial', right: true, hideMobile: true, render: (c) => <div className="cell-main r">{brl(c.saldoInicial)}<small className="muted">em {fmtDateBR(c.dataSaldoInicial)}</small></div> },
        { label: 'Saldo atual', right: true, render: (c) => <b className={saldoConta(c, lancs, today()) < 0 ? 'neg' : ''}>{brl(saldoConta(c, lancs, today()))}</b> },
        { label: 'Situação', render: (c) => <Chip tone={c.ativa ? 'ok' : 'muted'}>{c.ativa ? 'Ativa' : 'Inativa'}</Chip> },
      ]}
    />
  );
}

function Categorias() {
  const cats = useEmp('categorias');
  const lancs = useEmp('lancamentos');
  const schema: FieldDef[] = [
    { k: 'nome', label: 'Nome', req: true },
    { k: 'tipo', label: 'Tipo', type: 'select', options: [['receita', 'Receita'], ['despesa', 'Despesa']] },
    { k: 'paiId', label: 'Subcategoria de', type: 'select', options: () => [['', '— (categoria principal)'], ...cats.filter((c) => !c.paiId).map((c) => [c.id, `${c.nome} (${c.tipo})`] as [string, string])] },
    { k: 'natureza', label: 'Natureza (despesas)', type: 'select', options: Object.entries(NATUREZA_LABEL), show: (v) => v.tipo === 'despesa', hint: 'Define se entra nas despesas operacionais ou como retirada/pró-labore/pessoal.' },
    { k: 'ativa', label: 'Ativa', type: 'bool' },
  ];
  const nome = (id: string) => cats.find((c) => c.id === id)?.nome ?? '';
  const ordemArvore = (a: typeof cats[number], b: typeof cats[number]) => {
    const ka = `${a.tipo}|${a.paiId ? nome(a.paiId) + '|' + a.nome : a.nome}`;
    const kb = `${b.tipo}|${b.paiId ? nome(b.paiId) + '|' + b.nome : b.nome}`;
    return ka.localeCompare(kb);
  };
  return (
    <CrudPage
      embed
      col="categorias"
      titulo=""
      schema={schema}
      rotuloNovo="Nova categoria"
      nomeItem={(c) => c.nome}
      vazio={() => ({ nome: '', tipo: 'despesa', paiId: '', natureza: 'operacional', ativa: true })}
      busca={(c) => `${c.nome} ${nome(c.paiId)}`}
      validar={(v) => {
        const pai = cats.find((c) => c.id === v.paiId);
        if (pai && pai.tipo !== v.tipo) return 'A subcategoria deve ser do mesmo tipo da categoria principal.';
        if (v.paiId && v.paiId === v.id) return 'Uma categoria não pode ser subcategoria dela mesma.';
        if (v.id && v.paiId && cats.some((c) => c.paiId === v.id)) return 'Esta categoria tem subcategorias; ela não pode virar subcategoria.';
        return null;
      }}
      filtros={[
        { label: 'Tipo', options: [['receita', 'Receitas'], ['despesa', 'Despesas']], test: (c, v) => c.tipo === v },
        { label: 'Situação', options: [['1', 'Ativas'], ['0', 'Inativas']], test: (c, v) => c.ativa === (v === '1') },
      ]}
      ordenar={ordemArvore}
      aoExcluir={async (c) => {
        const usados = lancs.filter((l) => l.categoriaId === c.id).length;
        const subs = cats.filter((x) => x.paiId === c.id).length;
        return confirmar({
          titulo: 'Excluir categoria',
          mensagem: <>“{c.nome}” irá para a lixeira.{usados ? ` ${usados} lançamento(s) usam esta categoria e ficarão como “Sem categoria”.` : ''}{subs ? ` Ela tem ${subs} subcategoria(s), que continuarão existindo.` : ''} Se ainda usa, prefira desativar.</>,
        });
      }}
      colunas={[
        { label: 'Categoria', render: (c) => <span className={c.paiId ? 'sub-cat' : ''}>{c.paiId ? `› ${c.nome}` : <b>{c.nome}</b>}</span> },
        { label: 'Tipo', render: (c) => <Chip tone={c.tipo === 'receita' ? 'info' : 'brand'}>{c.tipo === 'receita' ? 'Receita' : 'Despesa'}</Chip> },
        { label: 'Natureza', render: (c) => (c.tipo === 'despesa' ? NATUREZA_LABEL[c.natureza] : '—'), hideMobile: true },
        { label: 'Uso', right: true, render: (c) => lancs.filter((l) => l.categoriaId === c.id).length },
        { label: 'Situação', render: (c) => <Chip tone={c.ativa ? 'ok' : 'muted'}>{c.ativa ? 'Ativa' : 'Inativa'}</Chip> },
      ]}
    />
  );
}
