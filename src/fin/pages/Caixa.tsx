import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, LockOpen, Plus, Trash2, Printer, Send, AlertTriangle } from 'lucide-react';
import { Field, Modal, NumInput, Tabs } from '../../components/ui';
import { addDays, brl, fmtDateLong, parseDate, today, fmtDateTime, downloadBlob, hospedadoNoClaude } from '../../lib/format';
import { atualizar, criar, excluir, log, setFinConfig, uid, usuarioAtual, useEmp, useEmpresaAtiva, useFinConfig } from '../db';
import { CLASSE_SAIDA, isDinheiro, r2, resumoCaixa } from '../calc';
import { lancarCaixaNoFinanceiro } from '../ops';
import { useLookups } from '../hooks';
import { Chip, DataTable, FinHeader, Kpi, Money, confirmar, fmtDateBR, pedirTexto, toast } from '../ui';
import type { Caixa, CaixaMov } from '../types';

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function CaixaPage() {
  const [tab, setTab] = useState<'dia' | 'hist'>('dia');
  const [data, setData] = useState(today());
  return (
    <>
      <FinHeader title="Caixa diário" subtitle="Abertura, entradas, saídas e fechamento do dia." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'dia', label: 'Caixa do dia' }, { id: 'hist', label: 'Fechamentos anteriores' }]} />
      <div className="mt">{tab === 'dia' ? <Dia data={data} setData={setData} /> : <Historico abrir={(d) => { setData(d); setTab('dia'); }} />}</div>
    </>
  );
}

function FaixaDatas({ data, setData, caixas }: { data: string; setData: (d: string) => void; caixas: Caixa[] }) {
  const ini = addDays(data, -3);
  const dias = Array.from({ length: 7 }, (_, i) => addDays(ini, i));
  return (
    <div className="datestrip">
      <button className="fx-round" onClick={() => setData(addDays(data, -7))} aria-label="Semana anterior"><ChevronLeft size={16} /></button>
      {dias.map((d) => {
        const c = caixas.find((x) => x.data === d);
        const dt = parseDate(d);
        return (
          <button key={d} className={`ds ${d === data ? 'on' : ''} ${d === today() ? 'hoje' : ''}`} onClick={() => setData(d)} aria-pressed={d === data}>
            <span>{DIAS[dt.getDay()]}</span>
            <b>{dt.getDate()}</b>
            {c && <i className={c.status === 'fechado' ? 'ok' : 'open'} title={c.status === 'fechado' ? 'Fechado' : 'Aberto'} />}
          </button>
        );
      })}
      <button className="fx-round" onClick={() => setData(addDays(data, 7))} aria-label="Próxima semana"><ChevronRight size={16} /></button>
      <input type="date" value={data} onChange={(e) => e.target.value && setData(e.target.value)} aria-label="Escolher data" />
    </div>
  );
}

function Dia({ data, setData }: { data: string; setData: (d: string) => void }) {
  const caixas = useEmp('caixas');
  const caixa = caixas.find((c) => c.data === data);
  const anterior = useMemo(() => [...caixas].filter((c) => c.data < data && c.status === 'fechado').sort((a, b) => b.data.localeCompare(a.data))[0], [caixas, data]);
  return (
    <>
      <FaixaDatas data={data} setData={setData} caixas={caixas} />
      <h2 className="mt mb">{fmtDateLong(data)}</h2>
      {!caixa ? <Abrir data={data} sugerido={anterior?.reservaProximo ?? 0} anterior={anterior} /> : caixa.status === 'aberto' ? <Aberto c={caixa} /> : <Fechado c={caixa} />}
    </>
  );
}

function Abrir({ data, sugerido, anterior }: { data: string; sugerido: number; anterior?: Caixa }) {
  const [v, setV] = useState({ responsavel: usuarioAtual()?.nome ?? '', abertura: sugerido, obsAbertura: '' });
  return (
    <section className="card hero-card">
      <div className="card-head"><h2>Abrir caixa</h2></div>
      {anterior && <p className="small muted mb">No fechamento de {fmtDateBR(anterior.data)} ficaram reservados {brl(anterior.reservaProximo)} para este caixa.</p>}
      <div className="form">
        <Field label="Responsável *"><input value={v.responsavel} onChange={(e) => setV({ ...v, responsavel: e.target.value })} /></Field>
        <Field label="Valor deixado para abertura (dinheiro)"><NumInput prefix="R$" value={v.abertura} onChange={(n) => setV({ ...v, abertura: n })} /></Field>
        <Field label="Observações" full><textarea rows={2} value={v.obsAbertura} onChange={(e) => setV({ ...v, obsAbertura: e.target.value })} /></Field>
      </div>
      <button
        className="btn primary mt"
        onClick={() => {
          if (!v.responsavel.trim()) return toast('Informe o responsável');
          criar('caixas', {
            data, responsavel: v.responsavel, abertura: r2(v.abertura), obsAbertura: v.obsAbertura, movs: [], status: 'aberto',
            contadoDinheiro: 0, reservaProximo: 0, conferencia: {}, obsFechamento: '', responsavelFechamento: '', justificativaDiferenca: '', reaberturas: [], lancamentoIds: [],
          });
          toast('Caixa aberto');
        }}
      >
        <LockOpen size={16} /> Abrir caixa
      </button>
    </section>
  );
}

function NovoMov({ c, tipo }: { c: Caixa; tipo: 'entrada' | 'saida' }) {
  const cfg = useFinConfig();
  const L = useLookups();
  const vazio = (): CaixaMov => ({ id: '', tipo, forma: tipo === 'entrada' ? cfg.formasPagamento[0] ?? 'Pix' : cfg.formasPagamento.find(isDinheiro) ?? 'Dinheiro', valor: 0, hora: new Date().toTimeString().slice(0, 5), descricao: '', categoriaId: '', classe: tipo === 'saida' ? 'despesa' : '', pessoaId: '', referencia: '' });
  const [m, setM] = useState<CaixaMov>(vazio);
  const add = () => {
    if (!(m.valor > 0)) return toast('Informe o valor');
    if (tipo === 'saida' && !m.descricao.trim()) return toast('Descreva a saída');
    atualizar('caixas', c.id, { movs: [...c.movs, { ...m, id: uid(), valor: r2(m.valor) }] }, { resumo: `${tipo === 'entrada' ? 'Entrada' : 'Saída'} de ${brl(m.valor)} (${m.forma}) no caixa de ${fmtDateBR(c.data)}` });
    setM({ ...vazio(), forma: m.forma, classe: m.classe });
  };
  const pessoas = m.classe === 'fornecedor' ? L.fornecedores : m.classe === 'freelancer' ? L.freelancers : [];
  return (
    <div className="form compact">
      {tipo === 'saida' && (
        <Field label="Tipo de saída">
          <select value={m.classe} onChange={(e) => setM({ ...m, classe: e.target.value as CaixaMov['classe'], pessoaId: '' })}>
            {Object.entries(CLASSE_SAIDA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      )}
      <Field label="Forma">
        <select value={m.forma} onChange={(e) => setM({ ...m, forma: e.target.value })}>
          {cfg.formasPagamento.map((f) => <option key={f}>{f}</option>)}
        </select>
      </Field>
      <Field label="Valor *"><NumInput prefix="R$" value={m.valor} onChange={(n) => setM({ ...m, valor: n })} /></Field>
      <Field label="Horário"><input type="time" value={m.hora} onChange={(e) => setM({ ...m, hora: e.target.value })} /></Field>
      <Field label={tipo === 'entrada' ? 'Descrição (venda / recebimento)' : 'Descrição *'}><input value={m.descricao} onChange={(e) => setM({ ...m, descricao: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} /></Field>
      {pessoas.length > 0 && (
        <Field label={m.classe === 'fornecedor' ? 'Fornecedor' : 'Freelancer'}>
          <select value={m.pessoaId} onChange={(e) => setM({ ...m, pessoaId: e.target.value })}>
            <option value="">—</option>
            {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </Field>
      )}
      <Field label="Categoria">
        <select value={m.categoriaId} onChange={(e) => setM({ ...m, categoriaId: e.target.value })}>
          {L.catOpts(tipo === 'entrada' ? 'receita' : 'despesa').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <Field label="Referência"><input value={m.referencia} onChange={(e) => setM({ ...m, referencia: e.target.value })} /></Field>
      <div className="field"><span>&nbsp;</span><button className="btn primary" onClick={add}><Plus size={16} /> Adicionar</button></div>
      {tipo === 'saida' && m.classe === 'pessoal' && <p className="small warn full">Despesas pessoais pagas com dinheiro da empresa ficam separadas das despesas operacionais.</p>}
    </div>
  );
}

function ListaMovs({ c, tipo, editavel }: { c: Caixa; tipo: 'entrada' | 'saida'; editavel: boolean }) {
  const L = useLookups();
  const movs = c.movs.filter((m) => m.tipo === tipo).sort((a, b) => a.hora.localeCompare(b.hora));
  return (
    <DataTable
      rows={movs}
      vazio={tipo === 'entrada' ? 'Nenhuma entrada registrada.' : 'Nenhuma saída registrada.'}
      colunas={[
        { label: 'Hora', render: (m) => m.hora },
        { label: 'Descrição', render: (m) => <div className="cell-main"><b>{m.descricao || (tipo === 'entrada' ? 'Venda' : '—')}</b><small className="muted">{[m.categoriaId && L.nomeCat(m.categoriaId), m.classe && CLASSE_SAIDA[m.classe], m.pessoaId && L.nomePessoa(m.classe, m.pessoaId), m.referencia].filter(Boolean).join(' · ')}</small></div> },
        { label: 'Forma', render: (m) => <Chip tone={isDinheiro(m.forma) ? 'brand' : 'muted'}>{m.forma}</Chip> },
        { label: 'Valor', right: true, render: (m) => <Money v={tipo === 'entrada' ? m.valor : -m.valor} tone="auto" /> },
      ]}
      acoes={
        editavel
          ? (m) => (
              <button
                className="icon-btn danger"
                aria-label="Remover"
                onClick={async () => {
                  if (!(await confirmar({ titulo: 'Remover movimentação', mensagem: `${m.descricao || m.forma} — ${brl(m.valor)} será removida deste caixa (fica registrada no histórico).`, botao: 'Remover' }))) return;
                  atualizar('caixas', c.id, { movs: c.movs.filter((x) => x.id !== m.id) }, { resumo: `Removeu ${tipo} de ${brl(m.valor)} (${m.forma}) do caixa de ${fmtDateBR(c.data)}` });
                }}
              >
                <Trash2 size={15} />
              </button>
            )
          : undefined
      }
    />
  );
}

function Resumo({ c }: { c: Caixa }) {
  const r = resumoCaixa(c);
  const cfg = useFinConfig();
  const formas = [...new Set([...cfg.formasPagamento, ...Object.keys(r.porForma)])].filter((f) => r.porForma[f]);
  return (
    <div className="grid-2">
      <section className="card">
        <div className="card-head"><h2>Recebimentos por forma</h2></div>
        {formas.length ? (
          <table className="tbl mini">
            <tbody>
              {formas.map((f) => (
                <tr key={f}>
                  <td>{f}</td>
                  <td className="r"><b>{brl(r.porForma[f])}</b></td>
                  {c.status === 'fechado' && c.conferencia[f] !== undefined && !isDinheiro(f) && (
                    <td className={`r small ${r2(c.conferencia[f] - r.porForma[f]) ? 'bad' : 'good'}`}>conferido {brl(c.conferencia[f])}</td>
                  )}
                </tr>
              ))}
              <tr className="tot"><td>Total do dia</td><td className="r"><b>{brl(r.entradas)}</b></td></tr>
            </tbody>
          </table>
        ) : <p className="muted small">Sem recebimentos.</p>}
      </section>
      <section className="card">
        <div className="card-head"><h2>Dinheiro em espécie</h2></div>
        <table className="tbl mini">
          <tbody>
            <tr><td>Abertura</td><td className="r">{brl(c.abertura)}</td></tr>
            <tr><td>+ Entradas em dinheiro</td><td className="r pos">{brl(r.entradasDinheiro)}</td></tr>
            <tr><td>− Saídas pagas em dinheiro</td><td className="r neg">{brl(r.saidasDinheiro)}</td></tr>
            <tr className="tot"><td>= Esperado na gaveta</td><td className="r"><b>{brl(r.esperadoDinheiro)}</b></td></tr>
            {c.status === 'fechado' && (
              <>
                <tr><td>Contado</td><td className="r">{brl(r.contado)}</td></tr>
                <tr className={r.diferenca ? 'row-bad' : ''}><td>Diferença (contado − esperado)</td><td className="r"><b className={r.diferenca ? 'bad' : 'good'}>{brl(r.diferenca)}</b></td></tr>
                <tr><td>Retirado / transferido no fechamento</td><td className="r">{brl(r.retiradoNoFechamento)}</td></tr>
                <tr><td>Reservado para o próximo dia</td><td className="r">{brl(r.reservaProximo)}</td></tr>
              </>
            )}
          </tbody>
        </table>
        <p className="small muted mt-xs">Pix e cartões não entram no dinheiro físico.</p>
      </section>
      {r.saidas > 0 && (
        <section className="card span-2">
          <div className="card-head"><h2>Saídas por tipo</h2></div>
          <div className="totals">
            {Object.entries(r.saidasPorClasse).map(([k, v]) => <div key={k}><span>{CLASSE_SAIDA[k]}</span><b className={k === 'pessoal' ? 'warn' : ''}>{brl(v)}</b></div>)}
            <div><span>Total de saídas</span><b className="neg">{brl(r.saidas)}</b></div>
          </div>
        </section>
      )}
    </div>
  );
}

function Aberto({ c }: { c: Caixa }) {
  const r = resumoCaixa(c);
  const [fechar, setFechar] = useState(false);
  return (
    <>
      <div className="kpis">
        <Kpi label="Abertura" value={brl(c.abertura)} hint={`por ${c.responsavel}`} />
        <Kpi label="Entradas do dia" value={brl(r.entradas)} natur="realizado" />
        <Kpi label="Saídas do dia" value={brl(r.saidas)} natur="realizado" />
        <Kpi label="Dinheiro esperado" value={brl(r.esperadoDinheiro)} hint="na gaveta agora" tone="brand" />
      </div>
      <div className="grid-2 mt">
        <section className="card">
          <div className="card-head"><h2>Entradas</h2></div>
          <NovoMov c={c} tipo="entrada" />
          <div className="mt"><ListaMovs c={c} tipo="entrada" editavel /></div>
        </section>
        <section className="card">
          <div className="card-head"><h2>Saídas e retiradas</h2></div>
          <NovoMov c={c} tipo="saida" />
          <div className="mt"><ListaMovs c={c} tipo="saida" editavel /></div>
        </section>
      </div>
      <div className="mt"><Resumo c={c} /></div>
      <div className="row gap-s mt">
        <button className="btn primary" onClick={() => setFechar(true)}><Lock size={16} /> Fechar caixa</button>
        <button
          className="btn ghost danger-text"
          onClick={async () => {
            if (!(await confirmar({ titulo: 'Excluir caixa do dia', mensagem: `O caixa de ${fmtDateBR(c.data)} e suas ${c.movs.length} movimentações irão para a lixeira.` }))) return;
            excluir('caixas', c.id);
          }}
        >
          <Trash2 size={16} /> Excluir caixa
        </button>
      </div>
      {fechar && <Fechamento c={c} onClose={() => setFechar(false)} />}
    </>
  );
}

function Fechamento({ c, onClose }: { c: Caixa; onClose: () => void }) {
  const cfg = useFinConfig();
  const r0 = resumoCaixa(c);
  const [v, setV] = useState({
    contadoDinheiro: r0.esperadoDinheiro,
    reservaProximo: c.abertura,
    conferencia: { ...c.conferencia } as Record<string, number>,
    obsFechamento: '',
    responsavelFechamento: usuarioAtual()?.nome ?? c.responsavel,
    justificativaDiferenca: '',
  });
  const sim = resumoCaixa({ ...c, ...v });
  const formasCartao = Object.keys(r0.porForma).filter((f) => !isDinheiro(f));
  const [erro, setErro] = useState('');
  return (
    <Modal
      open
      wide
      title={`Fechar caixa de ${fmtDateBR(c.data)}`}
      onClose={onClose}
      footer={
        <>
          {erro && <span className="bad small grow">{erro}</span>}
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button
            className="btn primary"
            onClick={() => {
              if (!v.responsavelFechamento.trim()) return setErro('Informe o responsável pelo fechamento.');
              if (v.reservaProximo > v.contadoDinheiro + 0.005) return setErro('A reserva não pode ser maior que o valor contado.');
              if (sim.diferenca !== 0 && !v.justificativaDiferenca.trim()) return setErro('Há diferença de caixa: registre uma justificativa.');
              atualizar('caixas', c.id, { ...v, contadoDinheiro: r2(v.contadoDinheiro), reservaProximo: r2(v.reservaProximo), status: 'fechado', fechadoEm: new Date().toISOString() }, { silencioso: true });
              log('fechar', 'Caixa diário', c.id, `Fechou o caixa de ${fmtDateBR(c.data)} · esperado ${brl(sim.esperadoDinheiro)}, contado ${brl(sim.contado)}, diferença ${brl(sim.diferenca)}`);
              toast('Caixa fechado');
              onClose();
            }}
          >
            <Lock size={16} /> Confirmar fechamento
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Dinheiro contado na gaveta *"><NumInput prefix="R$" value={v.contadoDinheiro} onChange={(n) => setV({ ...v, contadoDinheiro: n })} /></Field>
        <Field label="Valor que fica para o próximo dia"><NumInput prefix="R$" value={v.reservaProximo} onChange={(n) => setV({ ...v, reservaProximo: n })} /></Field>
        {formasCartao.map((f) => (
          <Field key={f} label={`Conferência ${f} (registrado ${brl(r0.porForma[f])})`} hint="Opcional: valor conferido na maquininha/extrato.">
            <NumInput prefix="R$" value={v.conferencia[f] ?? 0} onChange={(n) => setV({ ...v, conferencia: { ...v.conferencia, [f]: n } })} />
          </Field>
        ))}
        <Field label="Responsável pelo fechamento *"><input value={v.responsavelFechamento} onChange={(e) => setV({ ...v, responsavelFechamento: e.target.value })} /></Field>
        <Field label="Observações" full><textarea rows={2} value={v.obsFechamento} onChange={(e) => setV({ ...v, obsFechamento: e.target.value })} /></Field>
      </div>
      <div className="calc-box mt">
        <div><span>Esperado em dinheiro</span><b>{brl(sim.esperadoDinheiro)}</b><small>abertura {brl(c.abertura)} + entradas {brl(sim.entradasDinheiro)} − saídas {brl(sim.saidasDinheiro)}</small></div>
        <div><span>Contado</span><b>{brl(sim.contado)}</b></div>
        <div className={sim.diferenca ? 'bad-box' : 'ok-box'}><span>Diferença</span><b>{brl(sim.diferenca)}</b><small>{sim.diferenca > 0 ? 'sobra' : sim.diferenca < 0 ? 'falta' : 'caixa confere'}</small></div>
        <div><span>Retirado / transferido</span><b>{brl(sim.retiradoNoFechamento)}</b><small>contado − reserva</small></div>
        <div><span>Total de vendas do dia</span><b>{brl(sim.entradas)}</b></div>
        <div><span>Despesas e retiradas</span><b>{brl(sim.saidas)}</b></div>
      </div>
      {sim.diferenca !== 0 && (
        <Field label="Justificativa da diferença *" full>
          <textarea rows={2} value={v.justificativaDiferenca} onChange={(e) => setV({ ...v, justificativaDiferenca: e.target.value })} />
        </Field>
      )}
      {cfg.formasPagamento.length === 0 && <p className="warn small">Nenhuma forma de pagamento configurada.</p>}
    </Modal>
  );
}

function Fechado({ c }: { c: Caixa }) {
  const r = resumoCaixa(c);
  const cfg = useFinConfig();
  const emp = useEmpresaAtiva();
  const [lancar, setLancar] = useState(false);
  const lancs = useEmp('lancamentos');
  const admin = usuarioAtual()?.papel === 'admin';
  return (
    <>
      <div className="kpis">
        <Kpi label="Vendas do dia" value={brl(r.entradas)} natur="realizado" />
        <Kpi label="Saídas" value={brl(r.saidas)} natur="realizado" />
        <Kpi label="Diferença de caixa" value={brl(r.diferenca)} tone={r.diferenca ? 'bad' : 'ok'} hint={r.diferenca ? 'contado ≠ esperado' : 'confere'} />
        <Kpi label="Fica para amanhã" value={brl(r.reservaProximo)} hint={`retirado ${brl(r.retiradoNoFechamento)}`} />
      </div>
      {r.diferenca !== 0 && (
        <div className="alert alert-bad mt"><AlertTriangle size={18} /><div><b>Diferença de {brl(r.diferenca)}</b> — {c.justificativaDiferenca || 'sem justificativa'}</div></div>
      )}
      <div className="mt"><Resumo c={c} /></div>
      <div className="grid-2 mt">
        <section className="card"><div className="card-head"><h2>Entradas</h2></div><ListaMovs c={c} tipo="entrada" editavel={false} /></section>
        <section className="card"><div className="card-head"><h2>Saídas</h2></div><ListaMovs c={c} tipo="saida" editavel={false} /></section>
      </div>
      <section className="card mt">
        <p className="small">
          Aberto por <b>{c.responsavel}</b> · fechado por <b>{c.responsavelFechamento}</b> em {c.fechadoEm ? fmtDateTime(c.fechadoEm) : '—'}
          {c.obsFechamento && <> · {c.obsFechamento}</>}
        </p>
        {c.reaberturas.length > 0 && (
          <ul className="small muted info-list">{c.reaberturas.map((x, i) => <li key={i}>Reaberto em {fmtDateTime(x.em)} por {x.por}: {x.justificativa}</li>)}</ul>
        )}
        <p className="small mt-xs">
          {c.lancamentoIds.length ? <Chip tone="ok">Lançado no financeiro ({lancs.filter((l) => c.lancamentoIds.includes(l.id)).length} lançamentos)</Chip> : <Chip tone="warn">Ainda não lançado no financeiro</Chip>}
        </p>
        <div className="row gap-s wrap mt">
          {!c.lancamentoIds.length && <button className="btn primary" onClick={() => setLancar(true)}><Send size={16} /> Lançar no financeiro</button>}
          <button className="btn" onClick={() => imprimirCaixa(c, emp?.nome ?? '', cfg.formasPagamento)}><Printer size={16} /> Imprimir / PDF</button>
          <button
            className="btn ghost"
            disabled={!admin}
            title={admin ? 'Reabrir o caixa' : 'Somente administradores podem reabrir'}
            onClick={async () => {
              const j = await pedirTexto('Reabrir caixa', 'Justificativa (obrigatória, fica no histórico)');
              if (!j) return;
              let apagarLanc = false;
              if (c.lancamentoIds.length)
                apagarLanc = await confirmar({ titulo: 'Lançamentos gerados', mensagem: `Este caixa gerou ${c.lancamentoIds.length} lançamentos no financeiro. Enviá-los para a lixeira para lançar de novo depois do novo fechamento?`, botao: 'Sim, enviar para a lixeira' });
              if (apagarLanc) excluir('lancamentos', c.lancamentoIds, `Excluiu lançamentos do caixa de ${fmtDateBR(c.data)} (reabertura)`);
              atualizar('caixas', c.id, { status: 'aberto', reaberturas: [...c.reaberturas, { em: new Date().toISOString(), por: usuarioAtual()?.nome ?? '—', justificativa: j }], lancamentoIds: apagarLanc ? [] : c.lancamentoIds }, { silencioso: true });
              log('reabrir', 'Caixa diário', c.id, `Reabriu o caixa de ${fmtDateBR(c.data)}: ${j}`);
              toast('Caixa reaberto');
            }}
          >
            <LockOpen size={16} /> Reabrir {admin ? '' : '(somente admin)'}
          </button>
        </div>
      </section>
      {lancar && <LancarModal c={c} onClose={() => setLancar(false)} />}
    </>
  );
}

function LancarModal({ c, onClose }: { c: Caixa; onClose: () => void }) {
  const L = useLookups();
  const cfg = useFinConfig();
  const emp = useEmpresaAtiva()!;
  const formas = [...new Set(c.movs.map((m) => m.forma))];
  const r = resumoCaixa(c);
  const salvo = cfg.mapaFormas[emp.id] ?? {};
  const [mapa, setMapa] = useState<Record<string, string>>(() => ({ ...salvo }));
  const [cats, setCats] = useState({ receita: '', despesa: '' });
  const [erro, setErro] = useState('');
  const temDinheiro = formas.some(isDinheiro);
  return (
    <Modal
      open
      title="Lançar caixa no financeiro"
      onClose={onClose}
      footer={
        <>
          {erro && <span className="bad small grow">{erro}</span>}
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button
            className="btn primary"
            onClick={() => {
              try {
                const n = lancarCaixaNoFinanceiro(c, mapa, cats);
                setFinConfig({ mapaFormas: { ...cfg.mapaFormas, [emp.id]: mapa } });
                toast(`${n} lançamentos criados como realizados`);
                onClose();
              } catch (e) {
                setErro((e as Error).message);
              }
            }}
          >
            Lançar
          </button>
        </>
      }
    >
      <p className="small muted mb">Cada movimentação vira um lançamento já realizado na conta escolhida para a forma de pagamento. A escolha fica salva para os próximos dias.</p>
      <div className="form">
        {formas.map((f) => (
          <Field key={f} label={`Conta para ${f}`}>
            <select value={mapa[f] ?? ''} onChange={(e) => setMapa({ ...mapa, [f]: e.target.value })}>
              {L.contaOpts().map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
        ))}
        {temDinheiro && r.retiradoNoFechamento > 0 && (
          <Field label={`Destino do valor retirado (${brl(r.retiradoNoFechamento)})`} hint="Opcional: gera uma transferência da conta do dinheiro para esta conta.">
            <select value={mapa.__retirada ?? ''} onChange={(e) => setMapa({ ...mapa, __retirada: e.target.value })}>
              {L.contaOpts('Não lançar transferência').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
        )}
        <Field label="Categoria para entradas sem categoria">
          <select value={cats.receita} onChange={(e) => setCats({ ...cats, receita: e.target.value })}>
            {L.catOpts('receita').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Categoria para saídas sem categoria">
          <select value={cats.despesa} onChange={(e) => setCats({ ...cats, despesa: e.target.value })}>
            {L.catOpts('despesa').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      </div>
    </Modal>
  );
}

function Historico({ abrir }: { abrir: (d: string) => void }) {
  const caixas = useEmp('caixas');
  const lista = [...caixas].sort((a, b) => b.data.localeCompare(a.data));
  return (
    <DataTable
      rows={lista}
      vazio="Nenhum caixa registrado."
      onRow={(c) => abrir(c.data)}
      colunas={[
        { label: 'Data', render: (c) => fmtDateBR(c.data) },
        { label: 'Situação', render: (c) => <Chip tone={c.status === 'fechado' ? 'ok' : 'brand'}>{c.status === 'fechado' ? 'Fechado' : 'Aberto'}</Chip> },
        { label: 'Responsável', render: (c) => c.responsavel, hideMobile: true },
        { label: 'Vendas', right: true, render: (c) => brl(resumoCaixa(c).entradas) },
        { label: 'Saídas', right: true, render: (c) => brl(resumoCaixa(c).saidas) },
        { label: 'Diferença', right: true, render: (c) => { if (c.status !== 'fechado') return '—'; const d = resumoCaixa(c).diferenca; return <b className={d ? 'bad' : 'good'}>{brl(d)}</b>; } },
        { label: 'Financeiro', render: (c) => (c.lancamentoIds.length ? 'Lançado' : '—'), hideMobile: true },
      ]}
    />
  );
}

export function imprimirCaixa(c: Caixa, empresa: string, _formas: string[]) {
  const r = resumoCaixa(c);
  const linhas = (t: 'entrada' | 'saida') =>
    c.movs.filter((m) => m.tipo === t).map((m) => `<tr><td>${m.hora}</td><td>${esc(m.descricao || '')}</td><td>${esc(m.forma)}</td><td style="text-align:right">${brl(m.valor)}</td></tr>`).join('');
  const html = `<html><head><title>Caixa ${fmtDateBR(c.data)} — ${esc(empresa)}</title><style>body{font:13px Inter,Arial,sans-serif;padding:24px;color:#111}h1{font-size:18px;margin:0}table{width:100%;border-collapse:collapse;margin:8px 0 18px}td,th{border-bottom:1px solid #ddd;padding:5px;text-align:left}.m{color:#666}</style></head><body>
  <h1>Fechamento de caixa — ${esc(empresa)}</h1><p class="m">Data do caixa: ${fmtDateBR(c.data)} · gerado em ${new Date().toLocaleString('pt-BR')}</p>
  <table><tr><td>Abertura</td><td>${brl(c.abertura)} (${esc(c.responsavel)})</td></tr>
  ${Object.entries(r.porForma).map(([f, v]) => `<tr><td>Recebido em ${esc(f)}</td><td>${brl(v)}</td></tr>`).join('')}
  <tr><td>Total de vendas/recebimentos</td><td><b>${brl(r.entradas)}</b></td></tr><tr><td>Total de saídas</td><td>${brl(r.saidas)}</td></tr>
  <tr><td>Dinheiro esperado</td><td>${brl(r.esperadoDinheiro)}</td></tr><tr><td>Dinheiro contado</td><td>${brl(r.contado)}</td></tr>
  <tr><td>Diferença</td><td><b>${brl(r.diferenca)}</b> ${esc(c.justificativaDiferenca || '')}</td></tr>
  <tr><td>Retirado no fechamento</td><td>${brl(r.retiradoNoFechamento)}</td></tr><tr><td>Reservado para o próximo dia</td><td>${brl(r.reservaProximo)}</td></tr>
  <tr><td>Fechado por</td><td>${esc(c.responsavelFechamento)}</td></tr></table>
  <h3>Entradas</h3><table><tr><th>Hora</th><th>Descrição</th><th>Forma</th><th>Valor</th></tr>${linhas('entrada')}</table>
  <h3>Saídas</h3><table><tr><th>Hora</th><th>Descrição</th><th>Forma</th><th>Valor</th></tr>${linhas('saida')}</table>
  <script>window.onload=()=>window.print()</script></body></html>`;
  const w = hospedadoNoClaude() ? null : window.open('', '_blank');
  if (!w) {
    downloadBlob(new Blob([html], { type: 'text/html' }), `caixa-${c.data}.html`);
    return toast('Abra o arquivo salvo no navegador para imprimir ou salvar em PDF');
  }
  w.document.write(html);
  w.document.close();
}
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
