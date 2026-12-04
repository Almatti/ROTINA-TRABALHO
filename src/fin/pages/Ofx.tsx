import { useMemo, useRef, useState } from 'react';
import { Upload, Download, Undo2, AlertTriangle, FileUp } from 'lucide-react';
import { Field } from '../../components/ui';
import { brl, downloadBlob, fmtDateTime, today } from '../../lib/format';
import { atualizar, criar, criarVarios, excluir, getEmp, log, uid, useEmp, useEmpresaAtiva } from '../db';
import { noPeriodo, periodoPreset, r2, restante, saldoConta, valorPago } from '../calc';
import { lancVazio, possivelDuplicado, type LancNovo } from '../ops';
import { gerarOfx, lerOfx } from '../ofx';
import { useLookups } from '../hooks';
import { Chip, DataTable, confirmar, fmtDateBR, toast } from '../ui';
import type { Lancamento } from '../types';

export interface LinhaRevisao {
  id: string;
  incluir: boolean;
  data: string;
  descricao: string;
  valor: number; // com sinal
  categoriaId: string;
  fitid: string;
  duplicado?: string;
  aviso?: string;
}

/** Revisão de linhas antes de gravar (usada pela importação OFX). */
export function RevisaoImportacao({ linhas, setLinhas, contaId }: { linhas: LinhaRevisao[]; setLinhas: (l: LinhaRevisao[]) => void; contaId: string }) {
  const L = useLookups();
  const up = (id: string, p: Partial<LinhaRevisao>) => setLinhas(linhas.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const sel = linhas.filter((l) => l.incluir);
  const cred = r2(sel.filter((l) => l.valor > 0).reduce((s, l) => s + l.valor, 0));
  const deb = r2(sel.filter((l) => l.valor < 0).reduce((s, l) => s - l.valor, 0));
  return (
    <>
      <div className="totals">
        <div><span>Linhas</span><b>{linhas.length}</b></div>
        <div><span>Selecionadas</span><b>{sel.length}</b></div>
        <div><span>Créditos</span><b className="pos">{brl(cred)}</b></div>
        <div><span>Débitos</span><b className="neg">{brl(deb)}</b></div>
        <div><span>Possíveis duplicados</span><b className={linhas.some((l) => l.duplicado) ? 'warn' : ''}>{linhas.filter((l) => l.duplicado).length}</b></div>
      </div>
      <div className="table-wrap">
        <table className="tbl tbl-edit">
          <thead>
            <tr><th>Importar</th><th>Data</th><th>Descrição</th><th>Categoria</th><th className="r">Valor</th><th>Observação</th></tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className={l.duplicado ? 'row-warn' : ''}>
                <td><input type="checkbox" checked={l.incluir} onChange={(e) => up(l.id, { incluir: e.target.checked })} aria-label="Importar linha" /></td>
                <td><input type="date" value={l.data} onChange={(e) => up(l.id, { data: e.target.value })} /></td>
                <td><input value={l.descricao} onChange={(e) => up(l.id, { descricao: e.target.value })} /></td>
                <td>
                  <select value={l.categoriaId} onChange={(e) => up(l.id, { categoriaId: e.target.value })}>
                    {L.catOpts(l.valor >= 0 ? 'receita' : 'despesa').map(([k, x]) => <option key={k} value={k}>{x}</option>)}
                  </select>
                </td>
                <td className={`r ${l.valor >= 0 ? 'pos' : 'neg'}`}>{brl(l.valor)}</td>
                <td className="small">
                  {l.duplicado && <span className="warn"><AlertTriangle size={13} /> {l.duplicado}</span>}
                  {l.aviso && <span className="muted">{l.aviso}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!contaId && <p className="bad small mt-xs">Escolha a conta de destino.</p>}
    </>
  );
}

export function OfxPainel() {
  return (
    <div className="grid-2">
      <ImportarOfx />
      <ExportarOfx />
      <div className="span-2"><Importacoes /></div>
    </div>
  );
}

function ImportarOfx() {
  const L = useLookups();
  const emp = useEmpresaAtiva();
  const ref = useRef<HTMLInputElement>(null);
  const [contaId, setContaId] = useState('');
  const [arquivo, setArquivo] = useState('');
  const [linhas, setLinhas] = useState<LinhaRevisao[] | null>(null);
  const [info, setInfo] = useState<string[]>([]);
  const [erro, setErro] = useState('');

  const carregar = async (f: File) => {
    setErro('');
    try {
      const txt = await f.text();
      const o = lerOfx(txt);
      const existentes = getEmp('lancamentos');
      const vistos = new Set<string>();
      setArquivo(f.name);
      setInfo([
        `Banco ${o.bancoId || '—'} · conta ${o.contaId || '—'} · ${o.transacoes.length} transações`,
        o.inicio ? `Período do arquivo: ${fmtDateBR(o.inicio)} a ${fmtDateBR(o.fim)}` : '',
        o.saldo ? `Saldo informado pelo banco: ${brl(o.saldo.valor)} em ${fmtDateBR(o.saldo.data)}` : '',
        ...o.avisos,
      ].filter(Boolean));
      setLinhas(
        o.transacoes.map((t) => {
          const descricao = [t.nome, t.memo].filter((x, i, a) => x && a.indexOf(x) === i).join(' — ') || 'Sem descrição';
          const chave = t.fitid || `${t.data}|${t.valor}|${descricao}`;
          const repetidoNoArquivo = vistos.has(chave);
          vistos.add(chave);
          const dup = contaId ? possivelDuplicado(existentes, { fitid: t.fitid, data: t.data, valor: t.valor, descricao }, contaId) : undefined;
          return {
            id: uid(),
            incluir: !dup && !repetidoNoArquivo,
            data: t.data,
            descricao,
            valor: t.valor,
            categoriaId: '',
            fitid: t.fitid,
            duplicado: repetidoNoArquivo ? 'Repetida no próprio arquivo' : dup ? `${dup.motivo}: “${dup.lanc.descricao}”` : undefined,
            aviso: t.tipoOfx ? `Tipo ${t.tipoOfx}` : '',
          };
        }),
      );
    } catch (e) {
      setErro((e as Error).message);
      setLinhas(null);
    }
  };

  // ao trocar a conta, recalcula duplicidades
  const reavaliar = (cid: string) => {
    setContaId(cid);
    if (!linhas) return;
    const existentes = getEmp('lancamentos');
    setLinhas(linhas.map((l) => {
      const dup = cid ? possivelDuplicado(existentes, { fitid: l.fitid, data: l.data, valor: l.valor, descricao: l.descricao }, cid) : undefined;
      const noArq = l.duplicado === 'Repetida no próprio arquivo';
      return { ...l, duplicado: noArq ? l.duplicado : dup ? `${dup.motivo}: “${dup.lanc.descricao}”` : undefined, incluir: noArq ? l.incluir : !dup };
    }));
  };

  const confirmarImport = async () => {
    if (!linhas || !contaId) return setErro('Escolha a conta de destino.');
    const sel = linhas.filter((l) => l.incluir);
    if (!sel.length) return setErro('Nenhuma linha selecionada.');
    if (sel.some((l) => !l.data)) return setErro('Há linhas selecionadas sem data.');
    const dups = sel.filter((l) => l.duplicado).length;
    const ok = await confirmar({
      titulo: 'Confirmar importação',
      perigo: false,
      botao: 'Importar',
      mensagem: <>Serão criados <b>{sel.length}</b> lançamentos já realizados na conta <b>{L.nomeConta(contaId)}</b> da empresa <b>{emp?.nome}</b>.{dups ? ` Atenção: ${dups} marcado(s) como possível duplicado.` : ''} Você poderá desfazer esta importação depois.</>,
    });
    if (!ok) return;
    const impId = uid();
    const novos: LancNovo[] = sel.map((l) => ({
      ...lancVazio(l.valor >= 0 ? 'receita' : 'despesa'),
      descricao: l.descricao,
      valor: Math.abs(l.valor),
      competencia: l.data,
      vencimento: l.data,
      categoriaId: l.categoriaId,
      contaId,
      natureza: (l.categoriaId && L.cat.get(l.categoriaId)?.natureza) || 'operacional',
      status: 'pago',
      pagamentos: [{ id: uid(), data: l.data, valor: Math.abs(l.valor), contaId }],
      origem: 'ofx',
      importacaoId: impId,
      fitid: l.fitid,
    }));
    const criados = criarVarios('lancamentos', novos);
    criar('importacoes', { id: impId, tipo: 'ofx', arquivoNome: arquivo, contaId, quantidade: criados.length, lancamentoIds: criados.map((c) => c.id) }, { silencioso: true });
    log('importar', 'Importação OFX', impId, `Importou ${criados.length} lançamentos do arquivo ${arquivo} para ${L.nomeConta(contaId)}`);
    toast(`${criados.length} lançamentos importados`);
    setLinhas(null);
    setArquivo('');
  };

  return (
    <section className="card">
      <div className="card-head"><h2>Importar OFX</h2></div>
      <p className="small muted mb">O arquivo é lido e mostrado para revisão. Nada é gravado antes da sua confirmação.</p>
      <div className="form">
        <Field label="Conta de destino *">
          <select value={contaId} onChange={(e) => reavaliar(e.target.value)}>
            {L.contaOpts().map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Arquivo">
          <button className="btn" onClick={() => ref.current?.click()}><Upload size={16} /> {arquivo || 'Escolher arquivo .ofx'}</button>
          <input ref={ref} type="file" accept=".ofx,.OFX,application/x-ofx,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) carregar(f); }} />
        </Field>
      </div>
      {erro && <p className="bad small mt-xs" role="alert">{erro}</p>}
      {info.length > 0 && <ul className="small muted info-list">{info.map((i, k) => <li key={k}>{i}</li>)}</ul>}
      {linhas && (
        <div className="mt">
          <RevisaoImportacao linhas={linhas} setLinhas={setLinhas} contaId={contaId} />
          <div className="row gap-s mt">
            <button className="btn primary" onClick={confirmarImport}><FileUp size={16} /> Confirmar importação</button>
            <button className="btn" onClick={() => { setLinhas(null); setArquivo(''); }}>Cancelar</button>
          </div>
        </div>
      )}
    </section>
  );
}

function ExportarOfx() {
  const L = useLookups();
  const lancs = useEmp('lancamentos');
  const emp = useEmpresaAtiva();
  const p0 = periodoPreset('mes');
  const [contaId, setContaId] = useState('');
  const [ini, setIni] = useState(p0.inicio);
  const [fim, setFim] = useState(p0.fim);
  const conta = L.contas.find((c) => c.id === contaId);

  const trs = useMemo(() => {
    if (!contaId) return [];
    const out: { fitid: string; data: string; valor: number; descricao: string }[] = [];
    for (const l of lancs) {
      if (l.status === 'cancelado') continue;
      for (const pg of l.pagamentos) {
        if (!noPeriodo(pg.data, { inicio: ini, fim })) continue;
        let v = 0;
        if (l.tipo === 'receita' && pg.contaId === contaId) v = pg.valor;
        else if (l.tipo === 'despesa' && pg.contaId === contaId) v = -pg.valor;
        else if (l.tipo === 'transferencia' && pg.contaId === contaId) v = -pg.valor;
        else if (l.tipo === 'transferencia' && l.contaDestinoId === contaId) v = pg.valor;
        if (v) out.push({ fitid: `${l.id}-${pg.id}${v > 0 && l.tipo === 'transferencia' ? '-in' : ''}`, data: pg.data, valor: v, descricao: l.descricao });
      }
    }
    return out.sort((a, b) => a.data.localeCompare(b.data));
  }, [lancs, contaId, ini, fim]);

  return (
    <section className="card">
      <div className="card-head"><h2>Exportar OFX</h2></div>
      <p className="small muted mb">Gera um OFX com os pagamentos e recebimentos <b>realizados</b> na conta, no período escolhido.</p>
      <div className="form">
        <Field label="Conta">
          <select value={contaId} onChange={(e) => setContaId(e.target.value)}>
            {L.contaOpts().map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="De"><input type="date" value={ini} onChange={(e) => setIni(e.target.value)} /></Field>
        <Field label="Até"><input type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></Field>
      </div>
      {contaId && (
        <>
          <p className="small mt">
            <b>{trs.length}</b> movimentações serão exportadas · créditos {brl(trs.filter((t) => t.valor > 0).reduce((s, t) => s + t.valor, 0))} · débitos {brl(-trs.filter((t) => t.valor < 0).reduce((s, t) => s + t.valor, 0))}
          </p>
          {trs.length > 0 && (
            <ul className="small muted info-list scroll-list">
              {trs.slice(0, 50).map((t) => <li key={t.fitid}>{fmtDateBR(t.data)} · {t.descricao} · {brl(t.valor)}</li>)}
              {trs.length > 50 && <li>… e mais {trs.length - 50}</li>}
            </ul>
          )}
          <button
            className="btn primary mt"
            disabled={!trs.length}
            onClick={() => {
              const txt = gerarOfx({ conta: conta?.numero || conta?.nome || 'conta', agencia: conta?.agencia, inicio: ini, fim, saldoFinal: conta ? saldoConta(conta, lancs, fim) : 0, transacoes: trs });
              downloadBlob(new Blob([txt], { type: 'application/x-ofx' }), `${emp?.nome}-${conta?.nome}-${ini}-a-${fim}.ofx`.replace(/\s+/g, '_'));
              log('exportar', 'Exportação OFX', contaId, `Exportou OFX de ${conta?.nome} (${fmtDateBR(ini)}–${fmtDateBR(fim)}, ${trs.length} movimentações)`);
            }}
          >
            <Download size={16} /> Baixar OFX
          </button>
        </>
      )}
    </section>
  );
}

function Importacoes() {
  const imps = useEmp('importacoes');
  const lancs = useEmp('lancamentos');
  const L = useLookups();
  return (
    <section className="card">
      <div className="card-head"><h2>Importações realizadas</h2></div>
      <DataTable
        rows={[...imps].sort((a, b) => b.createdAt.localeCompare(a.createdAt))}
        vazio="Nenhuma importação ainda."
        colunas={[
          { label: 'Data', render: (i) => fmtDateTime(i.createdAt) },
          { label: 'Tipo', render: (i) => i.tipo.toUpperCase() },
          { label: 'Arquivo', render: (i) => i.arquivoNome },
          { label: 'Conta', render: (i) => L.nomeConta(i.contaId) },
          { label: 'Lançamentos', render: (i) => i.quantidade },
          { label: 'Situação', render: (i) => (i.desfeitaEm ? <Chip tone="muted">Desfeita em {fmtDateTime(i.desfeitaEm)}</Chip> : <Chip tone="ok">Ativa</Chip>) },
        ]}
        acoes={(i) =>
          !i.desfeitaEm && i.lancamentoIds.length > 0 ? (
            <button
              className="btn xs"
              onClick={async () => {
                const alvo = lancs.filter((l) => i.lancamentoIds.includes(l.id));
                const alterados = alvo.filter((l: Lancamento) => l.conciliado || restante(l) > 0 || valorPago(l) !== l.valor);
                const ok = await confirmar({
                  titulo: 'Desfazer importação',
                  mensagem: <>Os {alvo.length} lançamentos criados por “{i.arquivoNome}” irão para a lixeira (restauráveis).{alterados.length ? ` ${alterados.length} deles foram alterados depois da importação.` : ''}</>,
                  botao: 'Desfazer',
                });
                if (!ok) return;
                excluir('lancamentos', alvo.map((l) => l.id), `Desfez a importação ${i.arquivoNome} (${alvo.length} lançamentos)`);
                atualizar('importacoes', i.id, { desfeitaEm: new Date().toISOString() }, { silencioso: true });
                log('desfazer', 'Importação', i.id, `Desfez a importação do arquivo ${i.arquivoNome}`);
                toast('Importação desfeita');
              }}
            >
              <Undo2 size={14} /> Desfazer
            </button>
          ) : null
        }
      />
    </section>
  );
}

