import { useRef, useState } from 'react';
import { AlertTriangle, Download, FileUp, Plus, Trash2, ShieldCheck } from 'lucide-react';
import { Field, NumInput } from '../../components/ui';
import { brl, downloadBlob } from '../../lib/format';
import { criar, log, saveFinFile, uid, useEmpresaAtiva } from '../db';
import { r2 } from '../calc';
import { gerarOfx } from '../ofx';
import { extrairPdf, PdfSenhaError, type LinhaExtraida } from '../pdf';
import { useLookups } from '../hooks';
import { Chip, FinHeader, pedirTexto, toast } from '../ui';

export default function Conversor() {
  const emp = useEmpresaAtiva()!;
  const L = useLookups();
  const ref = useRef<HTMLInputElement>(null);
  const [contaId, setContaId] = useState('');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [linhas, setLinhas] = useState<LinhaExtraida[] | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [guardar, setGuardar] = useState(false);
  const [baixado, setBaixado] = useState(false);

  const ler = async (f: File, senha?: string) => {
    setErro('');
    setBusy(true);
    setBaixado(false);
    try {
      const res = await extrairPdf(await f.arrayBuffer(), senha);
      setArquivo(f);
      setLinhas(res.linhas);
      setAvisos([`${res.paginas} página(s) lida(s); ${res.linhas.length} linha(s) com valor encontradas.`, ...res.avisos]);
    } catch (e) {
      if (e instanceof PdfSenhaError) {
        const s = await pedirTexto(e.message, 'Senha do PDF (não é armazenada)');
        if (s) return ler(f, s);
        setErro('O PDF está protegido por senha e não foi lido.');
      } else setErro((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const up = (id: string, p: Partial<LinhaExtraida>) => setLinhas((ls) => ls!.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const sel = (linhas ?? []).filter((l) => l.incluir);
  const problemas = sel.filter((l) => !l.data || l.valor === null || !l.tipo || !l.descricao.trim());
  const cred = r2(sel.filter((l) => l.tipo === 'credito').reduce((s, l) => s + Math.abs(l.valor ?? 0), 0));
  const deb = r2(sel.filter((l) => l.tipo === 'debito').reduce((s, l) => s + Math.abs(l.valor ?? 0), 0));

  const gerar = async () => {
    if (!sel.length) return setErro('Selecione ao menos uma linha.');
    if (problemas.length) return setErro(`${problemas.length} linha(s) selecionada(s) estão incompletas (data, valor, crédito/débito ou descrição). Corrija ou desmarque.`);
    const datas = sel.map((l) => l.data).sort();
    const conta = L.contas.find((c) => c.id === contaId);
    const txt = gerarOfx({
      conta: conta?.numero || conta?.nome || 'extrato-pdf',
      agencia: conta?.agencia,
      inicio: datas[0],
      fim: datas[datas.length - 1],
      transacoes: sel.map((l, i) => ({ fitid: `pdf-${datas[0]}-${i}-${Math.abs(l.valor!).toFixed(2)}`, data: l.data, valor: l.tipo === 'debito' ? -Math.abs(l.valor!) : Math.abs(l.valor!), descricao: l.descricao })),
    });
    const nome = (arquivo?.name ?? 'extrato').replace(/\.pdf$/i, '') + '.ofx';
    downloadBlob(new Blob([txt], { type: 'application/x-ofx' }), nome);
    let original;
    if (guardar && arquivo) original = await saveFinFile(arquivo);
    criar('importacoes', { tipo: 'pdf', arquivoNome: arquivo?.name ?? 'PDF', contaId, quantidade: 0, lancamentoIds: [], original }, { silencioso: true });
    log('exportar', 'Conversor PDF → OFX', '', `Converteu ${arquivo?.name} em OFX (${sel.length} lançamentos revisados)${guardar ? ', PDF original guardado' : ''}`);
    setBaixado(true);
    toast('OFX gerado');
  };

  return (
    <>
      <FinHeader title="Conversor de PDF para OFX" subtitle="Ferramenta de apoio: extrai lançamentos de extratos em PDF para revisão antes de gerar o OFX." />
      <div className="alert alert-info">
        <ShieldCheck size={18} />
        <div>
          A leitura automática varia conforme o banco e <b>não é infalível</b>. Linhas com dúvida ficam destacadas e desmarcadas. Nada é inventado: o que não foi identificado fica em branco para você preencher. O arquivo é processado neste navegador, sem envio para servidores.
        </div>
      </div>

      <section className="card mt">
        <div className="steps">
          <span className={!linhas ? 'on' : 'done'}>1. Empresa e conta</span>
          <span className={!linhas ? 'on' : 'done'}>2. Enviar PDF</span>
          <span className={linhas && !baixado ? 'on' : baixado ? 'done' : ''}>3. Revisar</span>
          <span className={baixado ? 'done' : ''}>4. Gerar OFX</span>
          <span className={baixado ? 'on' : ''}>5. Importar no financeiro</span>
        </div>
        <div className="form mt">
          <Field label="Empresa"><input value={emp.nome} disabled /></Field>
          <Field label="Conta relacionada (opcional)">
            <select value={contaId} onChange={(e) => setContaId(e.target.value)}>
              {L.contaOpts('Nenhuma').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Extrato em PDF">
            <button className="btn" disabled={busy} onClick={() => ref.current?.click()}><FileUp size={16} /> {busy ? 'Lendo…' : arquivo?.name ?? 'Escolher PDF'}</button>
            <input ref={ref} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) ler(f); }} />
          </Field>
          <label className="switch">
            <input type="checkbox" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} />
            <span>Guardar o PDF original como referência (autorizo)</span>
          </label>
        </div>
        {erro && <p className="bad small mt-xs" role="alert">{erro}</p>}
        {avisos.length > 0 && <ul className="small muted info-list">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>}
      </section>

      {linhas && (
        <section className="card mt">
          <div className="card-head">
            <h2>Revisão</h2>
            <button className="btn" onClick={() => setLinhas([...linhas, { id: uid(), incluir: true, data: '', descricao: '', valor: null, saldo: null, tipo: '', confianca: 'baixa', motivos: ['Linha adicionada manualmente.'], textoOriginal: '', pagina: 0 }])}><Plus size={16} /> Adicionar linha</button>
          </div>
          <div className="totals">
            <div><span>Linhas</span><b>{linhas.length}</b></div>
            <div><span>Selecionadas</span><b>{sel.length}</b></div>
            <div><span>Baixa confiança</span><b className="warn">{linhas.filter((l) => l.confianca === 'baixa').length}</b></div>
            <div><span>Créditos</span><b className="pos">{brl(cred)}</b></div>
            <div><span>Débitos</span><b className="neg">{brl(deb)}</b></div>
          </div>
          <div className="table-wrap">
            <table className="tbl tbl-edit">
              <thead><tr><th>Incluir</th><th>Data</th><th>Descrição</th><th>Tipo</th><th className="r">Valor</th><th className="r">Saldo lido</th><th>Confiança</th><th></th></tr></thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.id} className={l.confianca === 'baixa' ? 'row-bad' : l.confianca === 'media' ? 'row-warn' : ''}>
                    <td><input type="checkbox" checked={l.incluir} onChange={(e) => up(l.id, { incluir: e.target.checked })} aria-label="Incluir" /></td>
                    <td><input type="date" value={l.data} onChange={(e) => up(l.id, { data: e.target.value })} className={!l.data ? 'invalid' : ''} /></td>
                    <td>
                      <input value={l.descricao} onChange={(e) => up(l.id, { descricao: e.target.value })} className={!l.descricao ? 'invalid' : ''} />
                      {l.textoOriginal && <small className="muted orig" title={l.textoOriginal}>p.{l.pagina}: {l.textoOriginal}</small>}
                    </td>
                    <td>
                      <select value={l.tipo} onChange={(e) => up(l.id, { tipo: e.target.value as LinhaExtraida['tipo'] })} className={!l.tipo ? 'invalid' : ''}>
                        <option value="">?</option><option value="credito">Crédito</option><option value="debito">Débito</option>
                      </select>
                    </td>
                    <td className="r" style={{ minWidth: 130 }}>
                      <div className={l.valor === null ? 'invalid-wrap' : ''}>
                        <NumInput prefix="R$" value={Math.abs(l.valor ?? 0)} onChange={(n) => up(l.id, { valor: n || null })} />
                      </div>
                    </td>
                    <td className="r small muted">{l.saldo === null ? '—' : brl(l.saldo)}</td>
                    <td>
                      <Chip tone={l.confianca === 'alta' ? 'ok' : l.confianca === 'media' ? 'warn' : 'bad'}>{l.confianca === 'alta' ? 'Alta' : l.confianca === 'media' ? 'Média' : 'Baixa'}</Chip>
                      {l.motivos.length > 0 && <small className="muted block-s">{l.motivos.join(' ')}</small>}
                    </td>
                    <td><button className="icon-btn danger" aria-label="Excluir linha" onClick={() => setLinhas(linhas.filter((x) => x.id !== l.id))}><Trash2 size={15} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {problemas.length > 0 && <p className="warn small mt-xs"><AlertTriangle size={13} /> {problemas.length} linha(s) selecionada(s) incompleta(s).</p>}
          <div className="row gap-s mt wrap">
            <button className="btn primary" onClick={gerar}><Download size={16} /> Confirmar e gerar OFX</button>
            {baixado && <a className="btn" href="#/fin/financeiro">Ir para Financeiro → Importar OFX</a>}
          </div>
          {baixado && <p className="small muted mt-xs">Arquivo baixado. Para lançar no financeiro, abra Financeiro → “Importar / exportar OFX” e envie o arquivo gerado — ele passará por nova revisão e verificação de duplicidades.</p>}
        </section>
      )}
    </>
  );
}
