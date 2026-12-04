import { useState } from 'react';
import { Tabs } from '../../components/ui';
import { brl, today } from '../../lib/format';
import { useEmp } from '../db';
import { r2, valorPago } from '../calc';
import { Chip, CrudPage, DataTable, FinHeader, Kpi, ProgressBar, fmtDateBR, type FieldDef } from '../ui';
import type { Campanha } from '../types';

const STATUS: Record<Campanha['status'], [string, string]> = { planejada: ['Planejada', 'info'], andamento: ['Em andamento', 'brand'], concluida: ['Concluída', 'ok'], cancelada: ['Cancelada', 'muted'] };

export default function Marketing() {
  const [tab, setTab] = useState<'camp' | 'cal'>('camp');
  const lancs = useEmp('lancamentos');
  const camps = useEmp('campanhas');
  const gasto = (c: Campanha) => r2(lancs.filter((l) => l.campanhaId === c.id && l.status !== 'cancelado').reduce((s, l) => s + valorPago(l), 0));
  const comprometido = (c: Campanha) => r2(lancs.filter((l) => l.campanhaId === c.id && l.status !== 'cancelado').reduce((s, l) => s + l.valor, 0));
  const ativas = camps.filter((c) => c.status !== 'cancelada');
  const schema: FieldDef[] = [
    { k: 'nome', label: 'Campanha / ação', req: true },
    { k: 'objetivo', label: 'Objetivo' },
    { k: 'canal', label: 'Canal', placeholder: 'Instagram, Google, panfleto, evento…' },
    { k: 'publico', label: 'Público / segmento' },
    { k: 'orcamento', label: 'Orçamento previsto', type: 'money' },
    { k: 'inicio', label: 'Início', type: 'date' },
    { k: 'fim', label: 'Término', type: 'date' },
    { k: 'responsavel', label: 'Responsável' },
    { k: 'status', label: 'Situação', type: 'select', options: Object.entries(STATUS).map(([k, v]) => [k, v[0]]) },
    { k: 'resultado', label: 'Resultado (registro manual)', type: 'textarea', placeholder: 'Alcance, cliques, vendas atribuídas…' },
    { k: 'observacoes', label: 'Observações', type: 'textarea' },
    { k: 'anexos', label: 'Peças e arquivos', type: 'files' },
  ];
  return (
    <>
      <FinHeader title="Marketing" subtitle="Campanhas, orçamento previsto e despesa efetiva (vinda do financeiro)." />
      <div className="kpis mb">
        <Kpi label="Orçamento previsto" value={brl(ativas.reduce((s, c) => s + c.orcamento, 0))} natur="previsto" />
        <Kpi label="Despesa efetiva" value={brl(ativas.reduce((s, c) => s + gasto(c), 0))} natur="realizado" tone="brand" />
        <Kpi label="Campanhas em andamento" value={camps.filter((c) => c.status === 'andamento').length} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'camp', label: 'Campanhas' }, { id: 'cal', label: 'Calendário' }]} />
      <div className="mt">
        {tab === 'camp' ? (
          <CrudPage
            embed
            col="campanhas"
            titulo=""
            schema={schema}
            rotuloNovo="Nova campanha"
            nomeItem={(c) => c.nome}
            vazio={() => ({ nome: '', objetivo: '', canal: '', publico: '', orcamento: 0, inicio: today(), fim: '', responsavel: '', status: 'planejada', resultado: '', observacoes: '', anexos: [] })}
            validar={(v) => (v.fim && v.inicio && v.fim < v.inicio ? 'O término é antes do início.' : null)}
            extraForm={(v) => v.id && <p className="small muted mt">Para registrar a despesa efetiva, crie a despesa no Financeiro e escolha esta campanha no campo “Campanha de marketing”. Gasto realizado até agora: <b>{brl(gasto(v))}</b> (comprometido: {brl(comprometido(v))}).</p>}
            busca={(c) => `${c.nome} ${c.canal} ${c.objetivo}`}
            filtros={[{ label: 'Situação', options: Object.entries(STATUS).map(([k, v]) => [k, v[0]]), test: (c, v) => c.status === v }]}
            ordenar={(a, b) => (b.inicio || '').localeCompare(a.inicio || '')}
            colunas={[
              { label: 'Campanha', render: (c) => <div className="cell-main"><b>{c.nome}</b><small className="muted">{[c.canal, c.objetivo, c.responsavel].filter(Boolean).join(' · ')}</small></div> },
              { label: 'Período', render: (c) => `${fmtDateBR(c.inicio)}${c.fim ? ' a ' + fmtDateBR(c.fim) : ''}`, hideMobile: true },
              { label: 'Previsto', right: true, render: (c) => brl(c.orcamento) },
              {
                label: 'Realizado',
                right: true,
                render: (c) => (
                  <div className="cell-main r">
                    <b className={c.orcamento && gasto(c) > c.orcamento ? 'bad' : ''}>{brl(gasto(c))}</b>
                    {c.orcamento > 0 && <ProgressBar v={(gasto(c) / c.orcamento) * 100} tone={gasto(c) > c.orcamento ? 'bad' : undefined} />}
                  </div>
                ),
              },
              { label: 'Situação', render: (c) => <Chip tone={STATUS[c.status][1]}>{STATUS[c.status][0]}</Chip> },
            ]}
          />
        ) : (
          <DataTable
            rows={[...camps].filter((c) => c.status !== 'cancelada').sort((a, b) => (a.inicio || '').localeCompare(b.inicio || ''))}
            vazio="Nenhuma campanha planejada."
            colunas={[
              { label: 'Início', render: (c) => fmtDateBR(c.inicio) },
              { label: 'Término', render: (c) => fmtDateBR(c.fim) },
              { label: 'Campanha', render: (c) => <b>{c.nome}</b> },
              { label: 'Canal', render: (c) => c.canal },
              { label: 'Situação', render: (c) => <Chip tone={STATUS[c.status][1]}>{STATUS[c.status][0]}</Chip> },
            ]}
          />
        )}
      </div>
    </>
  );
}
