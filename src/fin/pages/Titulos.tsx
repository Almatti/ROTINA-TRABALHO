// Contas a pagar e a receber.
import { useMemo, useState } from 'react';
import { Plus, Search, Download } from 'lucide-react';
import { brl, downloadBlob, toCsv, today, addDays } from '../../lib/format';
import { useEmp, useEmpresaAtiva } from '../db';
import { r2, restante, statusDe, valorPago, ultimaBaixa, STATUS_INFO } from '../calc';
import { useLookups } from '../hooks';
import { DataTable, FinHeader, Kpi, StatusChip, fmtDateBR, ProgressBar } from '../ui';
import { BaixaModal, LancForm, novoLanc } from './LancForm';
import type { Lancamento } from '../types';

type Filtro = 'abertas' | 'atrasadas' | 'proximas' | 'quitadas' | 'canceladas' | 'todas';

export default function Titulos({ tipo }: { tipo: 'receita' | 'despesa' }) {
  const lancs = useEmp('lancamentos');
  const L = useLookups();
  const emp = useEmpresaAtiva();
  const [f, setF] = useState<Filtro>('abertas');
  const [q, setQ] = useState('');
  const [pessoa, setPessoa] = useState('');
  const [edit, setEdit] = useState<any>(null);
  const [baixa, setBaixa] = useState<Lancamento | null>(null);
  const hoje = today();
  const pagar = tipo === 'despesa';

  const doTipo = useMemo(() => lancs.filter((l) => l.tipo === tipo), [lancs, tipo]);
  const k = useMemo(() => {
    const abertos = doTipo.filter((l) => l.status !== 'cancelado' && restante(l) > 0);
    const atras = abertos.filter((l) => l.vencimento < hoje);
    const prox = abertos.filter((l) => l.vencimento >= hoje && l.vencimento <= addDays(hoje, 7));
    return {
      aberto: r2(abertos.reduce((s, l) => s + restante(l), 0)),
      atrasado: r2(atras.reduce((s, l) => s + restante(l), 0)),
      nAtras: atras.length,
      prox: r2(prox.reduce((s, l) => s + restante(l), 0)),
      nProx: prox.length,
      parcial: abertos.filter((l) => valorPago(l) > 0).length,
    };
  }, [doTipo, hoje]);

  const vis = useMemo(() => {
    const t = q.toLowerCase();
    return doTipo
      .filter((l) => {
        const st = statusDe(l);
        const ab = l.status !== 'cancelado' && restante(l) > 0;
        if (f === 'abertas' && !ab) return false;
        if (f === 'atrasadas' && st !== 'vencido') return false;
        if (f === 'proximas' && !(ab && l.vencimento >= hoje && l.vencimento <= addDays(hoje, 7))) return false;
        if (f === 'quitadas' && !(restante(l) === 0 && l.status !== 'cancelado')) return false;
        if (f === 'canceladas' && l.status !== 'cancelado') return false;
        if (pessoa && `${l.pessoaTipo}:${l.pessoaId}` !== pessoa) return false;
        if (t && !`${l.descricao} ${l.documento} ${L.nomePessoa(l.pessoaTipo, l.pessoaId, l.pessoaNome)}`.toLowerCase().includes(t)) return false;
        return true;
      })
      .sort((a, b) => (f === 'quitadas' ? b.vencimento.localeCompare(a.vencimento) : a.vencimento.localeCompare(b.vencimento)));
  }, [doTipo, f, q, pessoa, hoje, L]);

  const pessoas = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of doTipo) if (l.pessoaTipo && l.pessoaTipo !== 'outro' && l.pessoaId) m.set(`${l.pessoaTipo}:${l.pessoaId}`, L.nomePessoa(l.pessoaTipo, l.pessoaId));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [doTipo, L]);

  const filtros: [Filtro, string][] = [['abertas', 'Em aberto'], ['atrasadas', 'Atrasadas'], ['proximas', 'Próximos 7 dias'], ['quitadas', pagar ? 'Pagas' : 'Recebidas'], ['canceladas', 'Canceladas'], ['todas', 'Todas']];

  return (
    <>
      <FinHeader title={pagar ? 'Contas a pagar' : 'Contas a receber'} subtitle={pagar ? 'Compromissos da empresa, com vencimentos, baixas parciais e saldo restante.' : 'Valores a receber de clientes e outras origens.'} />
      <div className="kpis">
        <Kpi label={`Total ${pagar ? 'a pagar' : 'a receber'}`} value={brl(k.aberto)} natur="pendente" tone="brand" />
        <Kpi label="Em atraso" value={brl(k.atrasado)} hint={`${k.nAtras} título(s)`} tone={k.nAtras ? 'bad' : undefined} natur="pendente" />
        <Kpi label="Vencem em 7 dias" value={brl(k.prox)} hint={`${k.nProx} título(s)`} natur="previsto" />
        <Kpi label="Com baixa parcial" value={k.parcial} />
      </div>
      <div className="seg mt">
        {filtros.map(([id, l]) => <button key={id} className={f === id ? 'on' : ''} onClick={() => setF(id)}>{l}</button>)}
      </div>
      <div className="toolbar mt">
        <div className="search"><Search size={16} /><input placeholder="Pesquisar…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select value={pessoa} onChange={(e) => setPessoa(e.target.value)} aria-label="Pessoa">
          <option value="">Todas as pessoas</option>
          {pessoas.map(([k2, n]) => <option key={k2} value={k2}>{n}</option>)}
        </select>
        <button className="btn primary" onClick={() => setEdit(novoLanc(tipo))}><Plus size={16} /> {pagar ? 'Nova conta a pagar' : 'Nova conta a receber'}</button>
        <button
          className="btn"
          onClick={() =>
            downloadBlob(
              new Blob([toCsv([
                [`Empresa: ${emp?.nome}`, pagar ? 'Contas a pagar' : 'Contas a receber', `Filtro: ${filtros.find((x) => x[0] === f)?.[1]}`, `Gerado em ${new Date().toLocaleString('pt-BR')}`],
                ['Vencimento', 'Descrição', 'Pessoa', 'Categoria', 'Valor original', 'Pago/recebido', 'Restante', 'Situação'],
                ...vis.map((l) => [fmtDateBR(l.vencimento), l.descricao, L.nomePessoa(l.pessoaTipo, l.pessoaId, l.pessoaNome), L.nomeCat(l.categoriaId), l.valor.toFixed(2).replace('.', ','), valorPago(l).toFixed(2).replace('.', ','), restante(l).toFixed(2).replace('.', ','), STATUS_INFO[statusDe(l)].label]),
              ])], { type: 'text/csv' }),
              `${pagar ? 'contas-a-pagar' : 'contas-a-receber'}-${emp?.nome}.csv`,
            )
          }
        >
          <Download size={16} /> CSV
        </button>
      </div>
      <DataTable
        rows={vis}
        vazio="Nada por aqui com este filtro."
        onRow={(l) => setEdit({ ...l })}
        colunas={[
          { label: 'Vencimento', render: (l) => <span className={statusDe(l) === 'vencido' ? 'bad' : ''}>{fmtDateBR(l.vencimento)}</span> },
          {
            label: 'Descrição',
            render: (l) => (
              <div className="cell-main">
                <b>{l.descricao}</b>
                <small className="muted">{[L.nomePessoa(l.pessoaTipo, l.pessoaId, l.pessoaNome), L.nomeCat(l.categoriaId), l.parcela && `parcela ${l.parcela.n}/${l.parcela.total}`, l.documento && `doc. ${l.documento}`].filter(Boolean).join(' · ')}</small>
              </div>
            ),
          },
          { label: 'Conta', render: (l) => L.nomeConta(l.contaId), hideMobile: true },
          { label: 'Original', right: true, render: (l) => brl(l.valor), hideMobile: true },
          {
            label: pagar ? 'Pago' : 'Recebido',
            right: true,
            hideMobile: true,
            render: (l) => (
              <div className="cell-main r">
                {brl(valorPago(l))}
                {valorPago(l) > 0 && <ProgressBar v={(valorPago(l) / l.valor) * 100} tone="ok" />}
                {ultimaBaixa(l) && <small className="muted">{fmtDateBR(ultimaBaixa(l))}</small>}
              </div>
            ),
          },
          { label: 'Restante', right: true, render: (l) => <b>{brl(restante(l))}</b> },
          { label: 'Situação', render: (l) => <StatusChip s={statusDe(l)} /> },
        ]}
        acoes={(l) =>
          restante(l) > 0 && l.status !== 'cancelado' ? (
            <button className="btn xs primary" onClick={() => setBaixa(l)}>{pagar ? 'Pagar' : 'Receber'}</button>
          ) : l.pagamentos.length ? (
            <button className="btn xs" onClick={() => setBaixa(l)}>Baixas</button>
          ) : null
        }
      />
      <LancForm inicial={edit} onClose={() => setEdit(null)} />
      <BaixaModal lanc={baixa} onClose={() => setBaixa(null)} />
    </>
  );
}
