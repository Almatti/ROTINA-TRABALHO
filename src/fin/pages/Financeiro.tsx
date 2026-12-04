import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Copy, CheckCircle2, Download, Search, Pause, Play, Square, CalendarX } from 'lucide-react';
import { Tabs, Modal, Field } from '../../components/ui';
import { brl, downloadBlob, toCsv, today, fmtDateTime } from '../../lib/format';
import { atualizar, excluir, useEmp, useHistorico, useEmpresaAtiva } from '../db';
import { FREQ_LABEL, NATUREZA_LABEL, noPeriodo, restante, statusDe, valorPago, ultimaBaixa, r2, STATUS_INFO, type StatusExibicao } from '../calc';
import { encerrarRecorrencia, excluirComEscopo, gerarOcorrencias } from '../ops';
import { useLookups } from '../hooks';
import { DataTable, FinHeader, Money, PeriodoFiltro, StatusChip, Chip, confirmar, escolherEscopo, fmtDateBR, fmtPeriodo, toast, usePeriodo } from '../ui';
import { BaixaModal, LancForm, novoLanc } from './LancForm';
import { OfxPainel } from './Ofx';
import type { Lancamento } from '../types';

export default function Financeiro() {
  const [tab, setTab] = useState<'lanc' | 'rec' | 'ofx' | 'hist'>('lanc');
  return (
    <>
      <FinHeader title="Financeiro" subtitle="Receitas, despesas e transferências da empresa ativa." />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'lanc', label: 'Lançamentos' },
          { id: 'rec', label: 'Recorrências' },
          { id: 'ofx', label: 'Importar / exportar OFX' },
          { id: 'hist', label: 'Histórico' },
        ]}
      />
      <div className="mt">
        {tab === 'lanc' && <Lancamentos />}
        {tab === 'rec' && <Recorrencias />}
        {tab === 'ofx' && <OfxPainel />}
        {tab === 'hist' && <HistoricoLista />}
      </div>
    </>
  );
}

export function Lancamentos({ fixoTipo }: { fixoTipo?: 'receita' | 'despesa' }) {
  const lancs = useEmp('lancamentos');
  const L = useLookups();
  const emp = useEmpresaAtiva();
  const per = usePeriodo('mes');
  const [base, setBase] = useState<'vencimento' | 'competencia' | 'pagamento'>('vencimento');
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState<string>(fixoTipo ?? '');
  const [st, setSt] = useState<string>('');
  const [cat, setCat] = useState('');
  const [conta, setConta] = useState('');
  const [edit, setEdit] = useState<any>(null);
  const [baixa, setBaixa] = useState<Lancamento | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [excPeriodo, setExcPeriodo] = useState(false);

  const vis = useMemo(() => {
    const t = q.trim().toLowerCase();
    return lancs
      .filter((l) => {
        const d = base === 'vencimento' ? l.vencimento : base === 'competencia' ? l.competencia : '';
        if (base === 'pagamento' ? !l.pagamentos.some((p) => noPeriodo(p.data, per.periodo)) : !noPeriodo(d, per.periodo)) return false;
        if (tipo && l.tipo !== tipo) return false;
        if (st && statusDe(l) !== st) return false;
        if (cat && l.categoriaId !== cat && L.cat.get(l.categoriaId)?.paiId !== cat) return false;
        if (conta && l.contaId !== conta && l.contaDestinoId !== conta) return false;
        if (t && !`${l.descricao} ${l.documento} ${L.nomePessoa(l.pessoaTipo, l.pessoaId, l.pessoaNome)} ${l.observacoes} ${L.nomeCat(l.categoriaId)}`.toLowerCase().includes(t)) return false;
        return true;
      })
      .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao));
  }, [lancs, q, tipo, st, cat, conta, base, per.periodo, L]);

  const tot = useMemo(() => {
    let rec = 0, des = 0, pago = 0, aberto = 0;
    for (const l of vis) {
      if (l.status === 'cancelado' || l.tipo === 'transferencia') continue;
      if (l.tipo === 'receita') rec += l.valor;
      else des += l.valor;
      pago += valorPago(l) * (l.tipo === 'receita' ? 1 : -1);
      aberto += restante(l) * (l.tipo === 'receita' ? 1 : -1);
    }
    return { rec: r2(rec), des: r2(des), pago: r2(pago), aberto: r2(aberto) };
  }, [vis]);

  const remover = async (l: Lancamento) => {
    let escopo: 'esta' | 'futuras' | 'serie' = 'esta';
    if (l.recorrenciaId || l.parcela) {
      const e = await escolherEscopo('Excluir lançamento', 'Excluir');
      if (!e) return;
      escopo = e;
    } else if (!(await confirmar({ titulo: 'Excluir lançamento', mensagem: <>“{l.descricao}” ({brl(l.valor)}){l.pagamentos.length ? ', que já tem baixas registradas,' : ''} irá para a lixeira. Você pode restaurar em Configurações → Lixeira.</> }))) return;
    const n = excluirComEscopo(l, escopo);
    toast(`${n} lançamento(s) na lixeira`);
  };

  const excluirSel = async () => {
    const alvo = vis.filter((l) => sel.has(l.id));
    if (!alvo.length) return;
    const ok = await confirmar({
      titulo: `Excluir ${alvo.length} lançamento(s)`,
      mensagem: 'Os lançamentos abaixo irão para a lixeira (restauráveis).',
      itens: alvo.map((l) => `${fmtDateBR(l.vencimento)} · ${l.descricao} · ${brl(l.valor)}`),
      digitar: alvo.length >= 5 ? 'EXCLUIR' : undefined,
    });
    if (!ok) return;
    excluir('lancamentos', alvo.map((l) => l.id), `Excluiu ${alvo.length} lançamentos em massa`);
    setSel(new Set());
    toast('Enviados para a lixeira');
  };

  const conciliarSel = () => {
    const alvo = vis.filter((l) => sel.has(l.id) && restante(l) === 0 && l.pagamentos.length);
    if (!alvo.length) return toast('Só lançamentos quitados podem ser conciliados');
    alvo.forEach((l) => atualizar('lancamentos', l.id, { conciliado: true }, { silencioso: true }));
    toast(`${alvo.length} conciliado(s)`);
    setSel(new Set());
  };

  const exportar = () => {
    const rows: (string | number)[][] = [
      [`Empresa: ${emp?.nome}`, `Período (${base}): ${fmtPeriodo(per.periodo)}`, `Gerado em: ${fmtDateTime(new Date().toISOString())}`],
      ['Vencimento', 'Competência', 'Descrição', 'Tipo', 'Categoria', 'Conta', 'Pessoa', 'Documento', 'Valor', 'Pago/recebido', 'Restante', 'Situação', 'Natureza'],
      ...vis.map((l) => [
        fmtDateBR(l.vencimento), fmtDateBR(l.competencia), l.descricao, l.tipo, L.nomeCat(l.categoriaId), L.nomeConta(l.contaId),
        L.nomePessoa(l.pessoaTipo, l.pessoaId, l.pessoaNome), l.documento,
        l.valor.toFixed(2).replace('.', ','), valorPago(l).toFixed(2).replace('.', ','), restante(l).toFixed(2).replace('.', ','),
        STATUS_INFO[statusDe(l)].label, NATUREZA_LABEL[l.natureza],
      ]),
    ];
    downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv' }), `lancamentos-${emp?.nome}-${per.periodo.inicio}-a-${per.periodo.fim}.csv`);
  };

  const todosSel = vis.length > 0 && vis.every((l) => sel.has(l.id));

  return (
    <>
      <div className="filters card-soft">
        <div className="row gap-s wrap">
          <PeriodoFiltro p={per} presets={['hoje', 'mes', 'mes_anterior', 'ano', 'proximos30', 'personalizado']} />
          <select value={base} onChange={(e) => setBase(e.target.value as any)} aria-label="Data usada no filtro">
            <option value="vencimento">por vencimento</option>
            <option value="competencia">por competência</option>
            <option value="pagamento">por data de pagamento</option>
          </select>
        </div>
        <div className="toolbar">
          <div className="search"><Search size={16} /><input placeholder="Descrição, documento, pessoa…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {!fixoTipo && (
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo">
              <option value="">Todos os tipos</option><option value="receita">Receitas</option><option value="despesa">Despesas</option><option value="transferencia">Transferências</option>
            </select>
          )}
          <select value={st} onChange={(e) => setSt(e.target.value)} aria-label="Situação">
            <option value="">Todas as situações</option>
            {(Object.keys(STATUS_INFO) as StatusExibicao[]).map((k) => <option key={k} value={k}>{STATUS_INFO[k].label}</option>)}
          </select>
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
            {L.catOpts('todas', 'Todas as categorias').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={conta} onChange={(e) => setConta(e.target.value)} aria-label="Conta">
            {L.contaOpts('Todas as contas').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
      </div>

      <div className="toolbar mt">
        <button className="btn primary" onClick={() => setEdit(novoLanc(fixoTipo ?? 'despesa'))}><Plus size={16} /> Novo lançamento</button>
        <button className="btn" onClick={exportar}><Download size={16} /> Exportar CSV</button>
        {!fixoTipo && <button className="btn ghost" onClick={() => setExcPeriodo(true)}><CalendarX size={16} /> Excluir período</button>}
        {sel.size > 0 && (
          <>
            <span className="small muted">{sel.size} selecionado(s)</span>
            <button className="btn" onClick={conciliarSel}><CheckCircle2 size={16} /> Conciliar</button>
            <button className="btn danger" onClick={excluirSel}><Trash2 size={16} /> Excluir</button>
          </>
        )}
      </div>

      <div className="totals">
        <div><span>Receitas</span><b className="pos">{brl(tot.rec)}</b></div>
        <div><span>Despesas</span><b className="neg">{brl(tot.des)}</b></div>
        <div><span>Realizado (líquido)</span><b>{brl(tot.pago)}</b></div>
        <div><span>Pendente (líquido)</span><b>{brl(tot.aberto)}</b></div>
        <div><span>Registros</span><b>{vis.length}</b></div>
      </div>

      <DataTable
        rows={vis}
        vazio="Nenhum lançamento no período e filtros escolhidos."
        onRow={(l) => setEdit({ ...l })}
        colunas={[
          {
            label: '',
            render: (l) => (
              <input type="checkbox" checked={sel.has(l.id)} onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(l.id) : n.delete(l.id); setSel(n); }} aria-label="Selecionar" />
            ),
          },
          { label: 'Vencimento', render: (l) => fmtDateBR(l.vencimento) },
          {
            label: 'Descrição',
            render: (l) => (
              <div className="cell-main">
                <b>{l.descricao}</b>
                <small className="muted">
                  {l.tipo === 'transferencia' ? `${L.nomeConta(l.contaId)} → ${L.nomeConta(l.contaDestinoId)}` : L.nomeCat(l.categoriaId)}
                  {L.nomePessoa(l.pessoaTipo, l.pessoaId, l.pessoaNome) ? ` · ${L.nomePessoa(l.pessoaTipo, l.pessoaId, l.pessoaNome)}` : ''}
                  {l.natureza !== 'operacional' && l.tipo === 'despesa' ? ` · ${NATUREZA_LABEL[l.natureza]}` : ''}
                  {l.recorrenciaId ? ' · recorrente' : ''}
                  {l.origem === 'ofx' ? ' · OFX' : l.origem === 'caixa' ? ' · caixa' : ''}
                </small>
              </div>
            ),
          },
          { label: 'Conta', render: (l) => L.nomeConta(l.contaId), hideMobile: true },
          { label: 'Pago em', render: (l) => fmtDateBR(ultimaBaixa(l)) || '—', hideMobile: true },
          { label: 'Situação', render: (l) => <StatusChip s={statusDe(l)} /> },
          {
            label: 'Valor',
            right: true,
            render: (l) => (
              <div className="cell-main r">
                <Money v={l.tipo === 'receita' ? l.valor : l.tipo === 'despesa' ? -l.valor : l.valor} tone={l.tipo === 'transferencia' ? 'none' : 'auto'} />
                {valorPago(l) > 0 && restante(l) > 0 && <small className="muted">resta {brl(restante(l))}</small>}
              </div>
            ),
          },
        ]}
        acoes={(l) => (
          <>
            {restante(l) > 0 && l.status !== 'cancelado' && (
              <button className="btn xs" onClick={() => setBaixa(l)}>{l.tipo === 'receita' ? 'Receber' : l.tipo === 'despesa' ? 'Pagar' : 'Efetivar'}</button>
            )}
            {restante(l) === 0 && l.pagamentos.length > 0 && <button className="icon-btn" title="Baixas" aria-label="Ver baixas" onClick={() => setBaixa(l)}><CheckCircle2 size={15} /></button>}
            <button className="icon-btn" title="Editar" aria-label="Editar" onClick={() => setEdit({ ...l })}><Pencil size={15} /></button>
            <button
              className="icon-btn"
              title="Duplicar"
              aria-label="Duplicar"
              onClick={() => {
                const { id, createdAt, updatedAt, recorrenciaId, ocorrencia, parcela, importacaoId, fitid, caixaId, ...rest } = l;
                setEdit({ ...rest, descricao: `${l.descricao} (cópia)`, pagamentos: [], status: 'aberto', conciliado: false, anexos: [], origem: 'manual' });
              }}
            >
              <Copy size={15} />
            </button>
            <button className="icon-btn danger" title="Excluir" aria-label="Excluir" onClick={() => remover(l)}><Trash2 size={15} /></button>
          </>
        )}
        rodape={
          <tr>
            <td colSpan={8}>
              <label className="row gap-s small">
                <input type="checkbox" checked={todosSel} onChange={(e) => setSel(e.target.checked ? new Set(vis.map((l) => l.id)) : new Set())} /> Selecionar todos os {vis.length} filtrados
              </label>
            </td>
          </tr>
        }
      />

      <LancForm inicial={edit} onClose={() => setEdit(null)} />
      <BaixaModal lanc={baixa} onClose={() => setBaixa(null)} />
      {excPeriodo && <ExcluirPeriodo onClose={() => setExcPeriodo(false)} />}
    </>
  );
}

function ExcluirPeriodo({ onClose }: { onClose: () => void }) {
  const lancs = useEmp('lancamentos');
  const emp = useEmpresaAtiva();
  const [ini, setIni] = useState(today().slice(0, 8) + '01');
  const [fim, setFim] = useState(today());
  const [tipo, setTipo] = useState('');
  const [incluirPagos, setIncluirPagos] = useState(false);
  const alvo = lancs.filter((l) => noPeriodo(l.vencimento, { inicio: ini, fim }) && (!tipo || l.tipo === tipo) && (incluirPagos || valorPago(l) === 0));
  return (
    <Modal
      open
      title="Excluir lançamentos de um período"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button
            className="btn danger"
            disabled={!alvo.length}
            onClick={async () => {
              const ok = await confirmar({
                titulo: 'Confirmar exclusão do período',
                mensagem: <>Serão enviados para a lixeira <b>{alvo.length}</b> lançamento(s) da empresa <b>{emp?.nome}</b>, com vencimento entre {fmtDateBR(ini)} e {fmtDateBR(fim)}.</>,
                itens: alvo.map((l) => `${fmtDateBR(l.vencimento)} · ${l.descricao} · ${brl(l.valor)}`),
                digitar: 'EXCLUIR',
              });
              if (!ok) return;
              excluir('lancamentos', alvo.map((l) => l.id), `Excluiu o período ${fmtDateBR(ini)}–${fmtDateBR(fim)} (${alvo.length} lançamentos)`);
              toast('Período enviado para a lixeira');
              onClose();
            }}
          >
            Excluir {alvo.length}
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="De (vencimento)"><input type="date" value={ini} onChange={(e) => setIni(e.target.value)} /></Field>
        <Field label="Até"><input type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></Field>
        <Field label="Tipo">
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todos</option><option value="receita">Receitas</option><option value="despesa">Despesas</option><option value="transferencia">Transferências</option>
          </select>
        </Field>
        <label className="switch"><input type="checkbox" checked={incluirPagos} onChange={(e) => setIncluirPagos(e.target.checked)} /> <span>Incluir lançamentos já pagos/recebidos</span></label>
      </div>
      <p className="small muted mt">{alvo.length} lançamento(s) atendem aos critérios. Tudo vai para a lixeira e pode ser restaurado.</p>
    </Modal>
  );
}

function Recorrencias() {
  const recs = useEmp('recorrencias');
  const lancs = useEmp('lancamentos');
  const L = useLookups();
  return (
    <DataTable
      rows={[...recs].sort((a, b) => a.descricao.localeCompare(b.descricao))}
      vazio="Nenhuma recorrência. Crie um lançamento e escolha “Recorrente”."
      colunas={[
        { label: 'Descrição', render: (r) => <div className="cell-main"><b>{r.descricao}</b><small className="muted">{r.modelo.tipo === 'receita' ? 'Receita' : r.modelo.tipo === 'despesa' ? 'Despesa' : 'Transferência'} · {L.nomeCat(r.modelo.categoriaId ?? '')}</small></div> },
        { label: 'Frequência', render: (r) => (r.frequencia === 'personalizada' ? `A cada ${r.intervaloDias} dias` : FREQ_LABEL[r.frequencia]) },
        { label: 'Início', render: (r) => fmtDateBR(r.inicio) },
        { label: 'Término', render: (r) => (r.fim ? fmtDateBR(r.fim) : r.quantidade ? `${r.quantidade} vezes` : 'Sem término') },
        { label: 'Ocorrências', render: (r) => { const ls = lancs.filter((l) => l.recorrenciaId === r.id); return `${ls.filter((l) => restante(l) === 0 && l.pagamentos.length).length} quitadas / ${ls.length}`; } },
        { label: 'Valor', right: true, render: (r) => brl(r.modelo.valor ?? 0) },
        { label: 'Situação', render: (r) => <Chip tone={r.situacao === 'ativa' ? 'ok' : r.situacao === 'pausada' ? 'warn' : 'muted'}>{r.situacao === 'ativa' ? 'Ativa' : r.situacao === 'pausada' ? 'Pausada' : 'Encerrada'}</Chip> },
      ]}
      acoes={(r) => (
        <>
          {r.situacao === 'ativa' && <button className="icon-btn" title="Pausar" aria-label="Pausar" onClick={() => { atualizar('recorrencias', r.id, { situacao: 'pausada' }, { resumo: `Pausou a recorrência “${r.descricao}”` }); toast('Recorrência pausada: novas ocorrências não serão geradas'); }}><Pause size={15} /></button>}
          {r.situacao === 'pausada' && <button className="icon-btn" title="Retomar" aria-label="Retomar" onClick={() => { atualizar('recorrencias', r.id, { situacao: 'ativa' }, { resumo: `Retomou a recorrência “${r.descricao}”` }); const n = gerarOcorrencias(r.id); toast(`Retomada${n ? ` · ${n} ocorrência(s) geradas` : ''}`); }}><Play size={15} /></button>}
          {r.situacao !== 'encerrada' && (
            <button
              className="icon-btn danger"
              title="Encerrar"
              aria-label="Encerrar"
              onClick={async () => {
                const futuras = lancs.filter((l) => l.recorrenciaId === r.id && l.vencimento > today() && valorPago(l) === 0);
                const ok = await confirmar({ titulo: 'Encerrar recorrência', mensagem: <>A recorrência “{r.descricao}” deixa de gerar ocorrências. {futuras.length ? `As ${futuras.length} ocorrência(s) futura(s) em aberto irão para a lixeira.` : ''}</>, botao: 'Encerrar' });
                if (!ok) return;
                encerrarRecorrencia(r.id, true);
                toast('Recorrência encerrada');
              }}
            >
              <Square size={15} />
            </button>
          )}
        </>
      )}
    />
  );
}

export function HistoricoLista() {
  const h = useHistorico();
  const [q, setQ] = useState('');
  const [acao, setAcao] = useState('');
  const vis = h.filter((x) => (!acao || x.acao === acao) && (!q || `${x.resumo} ${x.usuario} ${x.entidade}`.toLowerCase().includes(q.toLowerCase())));
  const nomes: Record<string, string> = { criar: 'Criação', editar: 'Edição', excluir: 'Exclusão', restaurar: 'Restauração', importar: 'Importação', desfazer: 'Desfazer', exportar: 'Exportação', fechar: 'Fechamento', reabrir: 'Reabertura', outro: 'Outro' };
  return (
    <>
      <div className="toolbar">
        <div className="search"><Search size={16} /><input placeholder="Pesquisar no histórico…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select value={acao} onChange={(e) => setAcao(e.target.value)} aria-label="Ação">
          <option value="">Todas as ações</option>
          {Object.entries(nomes).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <DataTable
        rows={vis}
        vazio="Nenhum registro no histórico."
        colunas={[
          { label: 'Quando', render: (x) => fmtDateTime(x.em) },
          { label: 'Quem', render: (x) => x.usuario },
          { label: 'Ação', render: (x) => <Chip tone={x.acao === 'excluir' ? 'bad' : x.acao === 'criar' ? 'ok' : x.acao === 'reabrir' ? 'warn' : 'muted'}>{nomes[x.acao]}</Chip> },
          { label: 'Área', render: (x) => x.entidade, hideMobile: true },
          { label: 'O que foi feito', render: (x) => <HistDetalhe x={x} /> },
        ]}
      />
    </>
  );
}

function HistDetalhe({ x }: { x: { resumo: string; antes?: unknown; depois?: unknown } }) {
  const [open, setOpen] = useState(false);
  const diffs: string[] = [];
  if (x.antes && x.depois && typeof x.antes === 'object' && typeof x.depois === 'object') {
    const a = x.antes as Record<string, unknown>, d = x.depois as Record<string, unknown>;
    for (const k of Object.keys(d)) {
      if (['updatedAt', 'createdAt'].includes(k)) continue;
      if (JSON.stringify(a[k]) !== JSON.stringify(d[k])) diffs.push(`${k}: ${fmtV(a[k])} → ${fmtV(d[k])}`);
    }
  }
  return (
    <div>
      <span>{x.resumo}</span>
      {diffs.length > 0 && (
        <>
          {' '}<button className="link small" onClick={() => setOpen(!open)}>{open ? 'ocultar' : `${diffs.length} alteração(ões)`}</button>
          {open && <ul className="diff">{diffs.map((d, i) => <li key={i}>{d}</li>)}</ul>}
        </>
      )}
    </div>
  );
}
const fmtV = (v: unknown) => (v === undefined || v === '' ? '∅' : typeof v === 'object' ? (Array.isArray(v) ? `[${v.length} itens]` : '{…}') : String(v).slice(0, 60));
