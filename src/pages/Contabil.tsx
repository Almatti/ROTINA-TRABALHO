import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Download, Plus, Trash2, Info } from 'lucide-react';
import { addItem, removeItem, setConfig, updateItem, useCol, useConfig } from '../data/store';
import type { Lancamento, Produto } from '../data/types';
import { CATEGORIAS_DESPESA, CATEGORIAS_RECEITA, CHECKLIST_CONTADOR, FORMAS_PAGAMENTO } from '../lib/constants';
import { brl, downloadBlob, fmtDate, fmtMonth, monthKey, num, pct, toCsv, today } from '../lib/format';
import { Badge, Bars, Card, Empty, Field, FileThumb, Modal, NumInput, PageHeader, Select, Stat, Tabs, UploadButton, confirmar, toast } from '../components/ui';

type Aba = 'resumo' | 'lancamentos' | 'contas' | 'fluxo' | 'dre' | 'precos' | 'mei' | 'fechamento';

/** Valores do DAS-MEI 2026 (salário mínimo R$ 1.621; INSS 5% = R$ 81,05 + ICMS R$ 1 e/ou ISS R$ 5). */
export const DAS_2026 = { comercio: 82.05, servicos: 86.05, ambos: 87.05 };

export const novoLanc = (p: Partial<Lancamento> = {}): Omit<Lancamento, 'id' | 'createdAt' | 'updatedAt'> => ({
  tipo: 'receita', descricao: '', categoria: CATEGORIAS_RECEITA[0], valor: 0, data: today(), pago: true, dataPagamento: today(),
  forma: 'Pix', contatoNome: '', observacao: '', ...p,
});

/** Data em que o dinheiro entrou/saiu (regime de caixa). */
const dataCaixa = (l: Lancamento) => l.dataPagamento ?? l.data;

export function LancModal({ l: inicial, onClose }: { l: Lancamento | null; onClose: () => void }) {
  const lancs = useCol('lancamentos');
  const l = inicial ? lancs.find((x) => x.id === inicial.id) ?? inicial : null;
  if (!l) return null;
  const up = (patch: Partial<Lancamento>) => updateItem('lancamentos', l.id, patch);
  const cats = l.tipo === 'receita' ? CATEGORIAS_RECEITA : Object.keys(CATEGORIAS_DESPESA);
  return (
    <Modal
      open
      title={l.tipo === 'receita' ? 'Entrada (receita)' : 'Saída (despesa)'}
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" onClick={() => confirmar() && (removeItem('lancamentos', l.id), onClose())}>
            <Trash2 size={16} /> Apagar
          </button>
          <button className="btn primary" onClick={onClose}>
            Pronto
          </button>
        </>
      }
    >
      <div className="row gap-s mb">
        {(['receita', 'despesa'] as const).map((t) => (
          <button
            key={t}
            className={`chip ${l.tipo === t ? 'active' : ''}`}
            onClick={() => up({ tipo: t, categoria: t === 'receita' ? CATEGORIAS_RECEITA[0] : Object.keys(CATEGORIAS_DESPESA)[0] })}
          >
            {t === 'receita' ? 'Entrada' : 'Saída'}
          </button>
        ))}
      </div>
      <div className="form">
        <Field label="Descrição" full>
          <input value={l.descricao} autoFocus={!l.descricao} onChange={(e) => up({ descricao: e.target.value })} placeholder={l.tipo === 'receita' ? 'Ex.: Venda 50 L Heineken — Bar do Zé' : 'Ex.: Compra de barris'} />
        </Field>
        <Field label="Valor (R$)">
          <NumInput prefix="R$" value={l.valor} onChange={(n) => up({ valor: n })} />
        </Field>
        <Field label="Categoria">
          <Select value={l.categoria} onChange={(v) => up({ categoria: v })} options={cats.map((c) => [c, c] as [string, string])} />
        </Field>
        <Field label="Data da venda/compra" hint="Usada na DRE e no limite do MEI">
          <input type="date" value={l.data} onChange={(e) => up({ data: e.target.value })} />
        </Field>
        <Field label="Forma de pagamento">
          <Select value={l.forma} onChange={(v) => up({ forma: v })} options={FORMAS_PAGAMENTO.map((f) => [f, f] as [string, string])} />
        </Field>
        <label className="row gap-s full">
          <input
            type="checkbox"
            checked={l.pago}
            onChange={(e) => up({ pago: e.target.checked, dataPagamento: e.target.checked ? l.dataPagamento ?? today() : undefined, vencimento: e.target.checked ? l.vencimento : l.vencimento ?? l.data })}
          />
          {l.tipo === 'receita' ? 'Já recebi' : 'Já paguei'}
        </label>
        {l.pago ? (
          <Field label={l.tipo === 'receita' ? 'Recebido em' : 'Pago em'}>
            <input type="date" value={l.dataPagamento ?? ''} onChange={(e) => up({ dataPagamento: e.target.value || undefined })} />
          </Field>
        ) : (
          <Field label="Vencimento">
            <input type="date" value={l.vencimento ?? ''} onChange={(e) => up({ vencimento: e.target.value || undefined })} />
          </Field>
        )}
        <Field label={l.tipo === 'receita' ? 'Cliente' : 'Fornecedor'}>
          <input value={l.contatoNome} onChange={(e) => up({ contatoNome: e.target.value })} />
        </Field>
        <Field label="Observação" full>
          <input value={l.observacao} onChange={(e) => up({ observacao: e.target.value })} />
        </Field>
        <Field label="Comprovante / nota" full>
          <div className="row gap-s">
            {l.comprovante && <FileThumb file={l.comprovante} className="att-thumb" />}
            <UploadButton multiple={false} accept="image/*,application/pdf" label={l.comprovante ? 'Trocar' : 'Anexar'} onFiles={([f]) => up({ comprovante: f })} />
          </div>
        </Field>
      </div>
    </Modal>
  );
}

function useAno(ano: string) {
  const lancs = useCol('lancamentos');
  return useMemo(() => {
    const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`);
    return meses.map((m) => {
      const caixa = lancs.filter((l) => l.pago && dataCaixa(l).startsWith(m));
      const comp = lancs.filter((l) => l.data.startsWith(m));
      const entr = caixa.filter((l) => l.tipo === 'receita').reduce((s, l) => s + l.valor, 0);
      const said = caixa.filter((l) => l.tipo === 'despesa').reduce((s, l) => s + l.valor, 0);
      const fat = comp.filter((l) => l.tipo === 'receita').reduce((s, l) => s + l.valor, 0);
      return { mes: m, entr, said, saldo: entr - said, fat };
    });
  }, [lancs, ano]);
}

function dre(lancs: Lancamento[]) {
  const rec = lancs.filter((l) => l.tipo === 'receita');
  const desp = lancs.filter((l) => l.tipo === 'despesa');
  const g = (grupo: string) => desp.filter((l) => (CATEGORIAS_DESPESA[l.categoria] ?? 'operacional') === grupo).reduce((s, l) => s + l.valor, 0);
  const bruta = rec.reduce((s, l) => s + l.valor, 0);
  const impostos = g('imposto');
  const liquida = bruta - impostos;
  const cmv = g('cmv');
  const lucroBruto = liquida - cmv;
  const operacionais = g('operacional');
  const financeiras = g('financeira');
  const resultado = lucroBruto - operacionais - financeiras;
  const porCat = (grupo: string) => {
    const m: Record<string, number> = {};
    desp.filter((l) => (CATEGORIAS_DESPESA[l.categoria] ?? 'operacional') === grupo).forEach((l) => (m[l.categoria] = (m[l.categoria] ?? 0) + l.valor));
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  };
  const recCat: Record<string, number> = {};
  rec.forEach((l) => (recCat[l.categoria] = (recCat[l.categoria] ?? 0) + l.valor));
  return { bruta, impostos, liquida, cmv, lucroBruto, operacionais, financeiras, resultado, investimento: g('investimento'), retirada: g('retirada'), porCat, recCat };
}

export default function Contabil() {
  const lancs = useCol('lancamentos');
  const cfg = useConfig();
  const [aba, setAba] = useState<Aba>('resumo');
  const [mes, setMes] = useState(monthKey());
  const [aberto, setAberto] = useState<Lancamento | null>(null);
  const ano = mes.slice(0, 4);
  const anual = useAno(ano);
  const novo = (tipo: 'receita' | 'despesa') =>
    setAberto(addItem('lancamentos', novoLanc({ tipo, categoria: tipo === 'receita' ? CATEGORIAS_RECEITA[0] : Object.keys(CATEGORIAS_DESPESA)[0], data: mes === monthKey() ? today() : mes + '-01' })));

  const doMes = anual.find((a) => a.mes === mes)!;
  const pendentes = lancs.filter((l) => !l.pago).sort((a, b) => (a.vencimento ?? a.data).localeCompare(b.vencimento ?? b.data));
  const aReceber = pendentes.filter((l) => l.tipo === 'receita').reduce((s, l) => s + l.valor, 0);
  const aPagar = pendentes.filter((l) => l.tipo === 'despesa').reduce((s, l) => s + l.valor, 0);
  const vencidas = pendentes.filter((l) => (l.vencimento ?? l.data) < today());
  const fatAno = anual.reduce((s, a) => s + a.fat, 0);
  const usoMei = cfg.limiteMei ? (fatAno / cfg.limiteMei) * 100 : 0;

  const exportar = (lista: Lancamento[], nome: string) => {
    const rows = [
      ['Tipo', 'Data', 'Descrição', 'Categoria', 'Valor', 'Pago', 'Data pagamento', 'Vencimento', 'Forma', 'Cliente/Fornecedor', 'Observação'],
      ...lista.map((l) => [l.tipo === 'receita' ? 'Receita' : 'Despesa', l.data, l.descricao, l.categoria, num(l.valor, 2), l.pago ? 'Sim' : 'Não', l.dataPagamento ?? '', l.vencimento ?? '', l.forma, l.contatoNome, l.observacao]),
    ];
    downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), nome);
  };

  return (
    <>
      <PageHeader
        title="Contábil"
        subtitle="Entradas e saídas, contas, fluxo de caixa, DRE, preços, MEI e o fechamento do mês para o contador."
        actions={
          <>
            <button className="btn" onClick={() => novo('despesa')}>
              <Plus size={16} /> Saída
            </button>
            <button className="btn primary" onClick={() => novo('receita')}>
              <Plus size={16} /> Entrada
            </button>
          </>
        }
      />
      <Tabs
        value={aba}
        onChange={setAba}
        tabs={[
          { id: 'resumo', label: 'Resumo' },
          { id: 'lancamentos', label: 'Lançamentos' },
          { id: 'contas', label: `Contas a pagar/receber${vencidas.length ? ` (${vencidas.length}!)` : ''}` },
          { id: 'fluxo', label: 'Fluxo de caixa' },
          { id: 'dre', label: 'DRE' },
          { id: 'precos', label: 'Precificação' },
          { id: 'mei', label: 'MEI e impostos' },
          { id: 'fechamento', label: 'Fechamento do mês' },
        ]}
      />
      {['resumo', 'lancamentos', 'dre', 'fechamento'].includes(aba) && (
        <div className="toolbar">
          <Field label="Mês">
            <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
          </Field>
        </div>
      )}
      {['fluxo', 'mei'].includes(aba) && (
        <div className="toolbar">
          <Field label="Ano">
            <input type="number" value={ano} onChange={(e) => e.target.value.length === 4 && setMes(e.target.value + mes.slice(4))} style={{ width: 110 }} />
          </Field>
        </div>
      )}

      {aba === 'resumo' && (
        <div className="col gap">
          {usoMei >= 80 && (
            <div className={`alert ${usoMei >= 100 ? 'danger' : ''}`}>
              <AlertTriangle size={18} />
              <span>
                Faturamento de {ano} já está em <b>{pct(usoMei, 0)}</b> do limite do MEI ({brl(cfg.limiteMei)}). Veja a aba “MEI e impostos” e converse com um contador.
              </span>
            </div>
          )}
          {vencidas.length > 0 && (
            <div className="alert danger">
              <AlertTriangle size={18} />
              <span>
                {vencidas.length} conta(s) vencida(s). Veja em “Contas a pagar/receber”.
              </span>
            </div>
          )}
          <div className="grid grid-4">
            <Stat label={`Entrou em ${fmtMonth(mes)}`} value={brl(doMes.entr)} />
            <Stat label="Saiu" value={brl(doMes.said)} />
            <Stat label="Sobrou no mês" value={brl(doMes.saldo)} tone={doMes.saldo >= 0 ? 'bom' : 'ruim'} />
            <Stat label="Vendas do mês (faturamento)" value={brl(doMes.fat)} hint="pela data da venda" />
          </div>
          <div className="grid grid-2">
            <Stat label="A receber (total)" value={brl(aReceber)} />
            <Stat label="A pagar (total)" value={brl(aPagar)} />
          </div>
          <Card title={`Entradas x saídas em ${ano}`}>
            <Bars
              height={200}
              format={brl}
              data={anual.map((a) => ({
                label: fmtMonth(a.mes).slice(0, 3),
                values: [
                  { v: a.entr, cor: '#3f8a35', nome: 'Entradas' },
                  { v: a.said, cor: '#c23b3b', nome: 'Saídas' },
                ],
              }))}
            />
            <div className="row gap small muted mt">
              <span className="row gap-s">
                <i className="dot" style={{ background: '#3f8a35' }} /> Entradas
              </span>
              <span className="row gap-s">
                <i className="dot" style={{ background: '#c23b3b' }} /> Saídas
              </span>
            </div>
          </Card>
        </div>
      )}

      {aba === 'lancamentos' && (
        <Lancamentos lancs={lancs.filter((l) => l.data.startsWith(mes))} onOpen={setAberto} onExport={(lst) => exportar(lst, `lancamentos-${mes}.csv`)} />
      )}

      {aba === 'contas' && (
        <div className="grid grid-2">
          {(['despesa', 'receita'] as const).map((tipo) => {
            const its = pendentes.filter((l) => l.tipo === tipo);
            return (
              <Card key={tipo} title={tipo === 'despesa' ? `A pagar (${brl(aPagar)})` : `A receber (${brl(aReceber)})`}>
                {its.length === 0 && <p className="muted">Nada pendente.</p>}
                {its.map((l) => {
                  const venc = l.vencimento ?? l.data;
                  const atras = venc < today();
                  return (
                    <div key={l.id} className="task">
                      <button
                        className="check round"
                        onClick={() => {
                          updateItem('lancamentos', l.id, { pago: true, dataPagamento: today() });
                          toast(tipo === 'despesa' ? 'Marcado como pago' : 'Marcado como recebido');
                        }}
                        aria-label="Marcar como pago"
                      />
                      <div className="task-body" onClick={() => setAberto(l)}>
                        <div className="task-title">{l.descricao || l.categoria}</div>
                        <div className="kcard-meta">
                          <span className={atras ? 'bad' : ''}>
                            {atras ? 'Venceu' : 'Vence'} {fmtDate(venc)}
                          </span>
                          {l.contatoNome && <span>{l.contatoNome}</span>}
                        </div>
                      </div>
                      <strong>{brl(l.valor)}</strong>
                    </div>
                  );
                })}
              </Card>
            );
          })}
        </div>
      )}

      {aba === 'fluxo' && <Fluxo anual={anual} lancs={lancs} />}
      {aba === 'dre' && <DRE mes={mes} />}
      {aba === 'precos' && <Precificacao />}
      {aba === 'mei' && <MEI ano={ano} anual={anual} />}
      {aba === 'fechamento' && <Fechamento mes={mes} onExport={() => exportar(lancs.filter((l) => l.data.startsWith(mes)), `contador-${mes}.csv`)} />}

      <LancModal l={aberto} onClose={() => setAberto(null)} />
    </>
  );
}

function Lancamentos({ lancs, onOpen, onExport }: { lancs: Lancamento[]; onOpen: (l: Lancamento) => void; onExport: (l: Lancamento[]) => void }) {
  const [tipo, setTipo] = useState('');
  const [busca, setBusca] = useState('');
  const lista = lancs
    .filter((l) => (!tipo || l.tipo === tipo) && (!busca || (l.descricao + l.categoria + l.contatoNome).toLowerCase().includes(busca.toLowerCase())))
    .sort((a, b) => b.data.localeCompare(a.data));
  const total = lista.reduce((s, l) => s + (l.tipo === 'receita' ? l.valor : -l.valor), 0);
  return (
    <div className="card">
      <div className="toolbar">
        <input type="search" className="search" placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        {[
          ['', 'Todos'],
          ['receita', 'Entradas'],
          ['despesa', 'Saídas'],
        ].map(([k, v]) => (
          <button key={k} className={`chip ${tipo === k ? 'active' : ''}`} onClick={() => setTipo(k)}>
            {v}
          </button>
        ))}
        <button className="btn small" onClick={() => onExport(lista)} style={{ marginLeft: 'auto' }}>
          <Download size={14} /> Exportar planilha (CSV)
        </button>
      </div>
      {lista.length === 0 ? (
        <Empty title="Nenhum lançamento neste mês" text="Use os botões Entrada e Saída lá em cima." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Categoria</th>
                <th>Situação</th>
                <th className="num">Valor</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((l) => (
                <tr key={l.id} className="click" onClick={() => onOpen(l)}>
                  <td>{fmtDate(l.data)}</td>
                  <td>
                    {l.descricao || '—'}
                    {l.contatoNome && <div className="small muted">{l.contatoNome}</div>}
                  </td>
                  <td>{l.categoria}</td>
                  <td>{l.pago ? <Badge cor="#3f8a35">{l.tipo === 'receita' ? 'Recebido' : 'Pago'}</Badge> : <Badge cor="#c77d22">Pendente</Badge>}</td>
                  <td className={`num ${l.tipo === 'receita' ? 'good' : 'bad'}`}>
                    {l.tipo === 'receita' ? '+' : '−'} {brl(l.valor)}
                  </td>
                </tr>
              ))}
              <tr className="total">
                <td colSpan={4}>Saldo dos lançamentos listados</td>
                <td className={`num ${total >= 0 ? 'good' : 'bad'}`}>{brl(total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Fluxo({ anual, lancs }: { anual: ReturnType<typeof useAno>; lancs: Lancamento[] }) {
  const ano = anual[0].mes.slice(0, 4);
  const anterior = lancs.filter((l) => l.pago && dataCaixa(l) < `${ano}-01-01`).reduce((s, l) => s + (l.tipo === 'receita' ? l.valor : -l.valor), 0);
  const [saldoInicial, setSaldoInicial] = useState(0);
  let acum = anterior + saldoInicial;
  const previstoMes = (m: string, tipo: string) => lancs.filter((l) => !l.pago && (l.vencimento ?? l.data).startsWith(m) && l.tipo === tipo).reduce((s, l) => s + l.valor, 0);
  return (
    <Card title={`Fluxo de caixa ${ano}`}>
      <p className="muted small mb">
        Mostra o dinheiro que realmente entrou e saiu em cada mês (pela data em que foi pago/recebido). As colunas “previsto” mostram o que ainda está pendente para aquele mês.
      </p>
      <div className="row gap-s mb small">
        <span className="muted">Saldo que você tinha no início (caixa + banco):</span>
        <div style={{ width: 140 }}>
          <NumInput prefix="R$" value={saldoInicial} onChange={setSaldoInicial} />
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mês</th>
              <th className="num">Entradas</th>
              <th className="num">Saídas</th>
              <th className="num">Resultado</th>
              <th className="num">Saldo acumulado</th>
              <th className="num">A receber (previsto)</th>
              <th className="num">A pagar (previsto)</th>
            </tr>
          </thead>
          <tbody>
            {anual.map((a) => {
              acum += a.saldo;
              return (
                <tr key={a.mes}>
                  <td>{fmtMonth(a.mes)}</td>
                  <td className="num good">{brl(a.entr)}</td>
                  <td className="num bad">{brl(a.said)}</td>
                  <td className={`num ${a.saldo >= 0 ? 'good' : 'bad'}`}>{brl(a.saldo)}</td>
                  <td className="num">{brl(acum)}</td>
                  <td className="num muted">{brl(previstoMes(a.mes, 'receita'))}</td>
                  <td className="num muted">{brl(previstoMes(a.mes, 'despesa'))}</td>
                </tr>
              );
            })}
            <tr className="total">
              <td>Total</td>
              <td className="num">{brl(anual.reduce((s, a) => s + a.entr, 0))}</td>
              <td className="num">{brl(anual.reduce((s, a) => s + a.said, 0))}</td>
              <td className="num">{brl(anual.reduce((s, a) => s + a.saldo, 0))}</td>
              <td colSpan={3} />
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function DRE({ mes }: { mes: string }) {
  const lancs = useCol('lancamentos');
  const [periodo, setPeriodo] = useState<'mes' | 'ano'>('mes');
  const filtro = periodo === 'mes' ? mes : mes.slice(0, 4);
  const d = dre(lancs.filter((l) => l.data.startsWith(filtro)));
  const p = (v: number) => (d.bruta ? pct((v / d.bruta) * 100, 1) : '—');
  const Linha = ({ label, v, forte, neg, sub }: { label: string; v: number; forte?: boolean; neg?: boolean; sub?: boolean }) => (
    <tr className={forte ? 'total' : ''}>
      <td style={sub ? { paddingLeft: 28, color: 'var(--muted)' } : undefined}>{label}</td>
      <td className={`num ${forte ? (v >= 0 ? 'good' : 'bad') : ''}`}>
        {neg && v ? '− ' : ''}
        {brl(v)}
      </td>
      <td className="num muted">{p(v)}</td>
    </tr>
  );
  return (
    <div className="grid grid-2">
      <Card
        title={`DRE — ${periodo === 'mes' ? fmtMonth(mes) : mes.slice(0, 4)}`}
        actions={
          <div className="row gap-s">
            <button className={`chip ${periodo === 'mes' ? 'active' : ''}`} onClick={() => setPeriodo('mes')}>
              Mês
            </button>
            <button className={`chip ${periodo === 'ano' ? 'active' : ''}`} onClick={() => setPeriodo('ano')}>
              Ano
            </button>
          </div>
        }
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th />
                <th className="num">Valor</th>
                <th className="num">% da receita</th>
              </tr>
            </thead>
            <tbody>
              <Linha label="Receita bruta (vendas)" v={d.bruta} />
              {Object.entries(d.recCat).map(([c, v]) => (
                <Linha key={c} label={c} v={v} sub />
              ))}
              <Linha label="(−) Impostos (DAS)" v={d.impostos} neg />
              <Linha label="= Receita líquida" v={d.liquida} forte />
              <Linha label="(−) Custo do que foi vendido (chopp, insumos)" v={d.cmv} neg />
              {d.porCat('cmv').map(([c, v]) => (
                <Linha key={c} label={c} v={v} sub />
              ))}
              <Linha label="= Lucro bruto" v={d.lucroBruto} forte />
              <Linha label="(−) Despesas operacionais" v={d.operacionais} neg />
              {d.porCat('operacional').map(([c, v]) => (
                <Linha key={c} label={c} v={v} sub />
              ))}
              <Linha label="(−) Despesas financeiras (taxas, juros)" v={d.financeiras} neg />
              <Linha label="= Resultado (lucro ou prejuízo)" v={d.resultado} forte />
            </tbody>
          </table>
        </div>
        <p className="muted small mt">
          Fora da DRE (não são despesas do negócio): compras de equipamentos {brl(d.investimento)} · retiradas/pró-labore {brl(d.retirada)}.
        </p>
      </Card>
      <Card title="Como ler">
        <ul className="small" style={{ paddingLeft: 18, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <li>
            <b>DRE</b> (Demonstração do Resultado) mostra se o negócio deu lucro no período, pela data da venda/compra, mesmo que o dinheiro ainda não tenha entrado.
          </li>
          <li>
            <b>Lucro bruto</b> = o que sobra das vendas depois de pagar o chopp e os insumos. Margem bruta: <b>{p(d.lucroBruto)}</b>.
          </li>
          <li>
            <b>Resultado</b> = o que sobra depois de todas as despesas. Margem líquida: <b>{p(d.resultado)}</b>.
          </li>
          <li>
            O <b>fluxo de caixa</b> é diferente: olha a data em que o dinheiro entrou ou saiu. Dá para ter lucro na DRE e faltar dinheiro no caixa (vendas a receber).
          </li>
          <li>Retiradas para você não entram como despesa: são parte do lucro que você leva para casa.</li>
        </ul>
      </Card>
    </div>
  );
}

function Precificacao() {
  const produtos = useCol('produtos');
  const cfg = useConfig();
  const [calc, setCalc] = useState({ custo: 15.1, preco: 20 });
  const extra = cfg.custoExtraUnidade;
  const taxa = cfg.taxaMaquininha / 100;
  const min = cfg.margemMinima / 100;
  const analisar = (p: { custo: number; preco: number }, comTaxa = false) => {
    const custoTotal = p.custo + extra + (comTaxa ? p.preco * taxa : 0);
    const lucro = p.preco - custoTotal;
    const margem = p.preco ? (lucro / p.preco) * 100 : 0;
    const markup = custoTotal ? (lucro / custoTotal) * 100 : 0;
    const precoMin = (p.custo + extra) / (1 - min - (comTaxa ? taxa : 0));
    return { custoTotal, lucro, margem, markup, precoMin };
  };
  const c = analisar(calc);
  const upP = (p: Produto, patch: Partial<Produto>) => updateItem('produtos', p.id, patch);

  return (
    <div className="col gap">
      <div className="grid grid-3">
        <Card>
          <Field label="Custo extra por litro (combustível, gás, MEI…)" hint="Pela sua conta: ~R$ 3.800/mês ÷ 3.000 L ≈ R$ 1,20/L">
            <NumInput prefix="R$" value={cfg.custoExtraUnidade} onChange={(n) => setConfig({ custoExtraUnidade: n })} />
          </Field>
        </Card>
        <Card>
          <Field label="Margem mínima desejada (%)">
            <NumInput value={cfg.margemMinima} onChange={(n) => setConfig({ margemMinima: n })} />
          </Field>
        </Card>
        <Card>
          <Field label="Taxa da maquininha (%)" hint="Só quando o cliente paga no cartão">
            <NumInput value={cfg.taxaMaquininha} onChange={(n) => setConfig({ taxaMaquininha: n })} />
          </Field>
        </Card>
      </div>

      <Card
        title="Tabela de preços"
        actions={
          <button className="btn small" onClick={() => addItem('produtos', { nome: 'Novo produto', unidade: 'litro', custo: 0, preco: 0 })}>
            <Plus size={14} /> Produto
          </button>
        }
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Produto</th>
                <th>Custo/L</th>
                <th>Preço/L</th>
                <th className="num">Custo total</th>
                <th className="num">Lucro/L</th>
                <th className="num">Margem</th>
                <th className="num">Markup</th>
                <th className="num">Preço mínimo ({cfg.margemMinima}%)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {produtos.map((p) => {
                const a = analisar(p);
                const ruim = a.margem < cfg.margemMinima;
                return (
                  <tr key={p.id}>
                    <td style={{ minWidth: 150 }}>
                      <input value={p.nome} onChange={(e) => upP(p, { nome: e.target.value })} />
                    </td>
                    <td style={{ width: 100 }}>
                      <NumInput value={p.custo} onChange={(n) => upP(p, { custo: n })} />
                    </td>
                    <td style={{ width: 100 }}>
                      <NumInput value={p.preco} onChange={(n) => upP(p, { preco: n })} />
                    </td>
                    <td className="num">{brl(a.custoTotal)}</td>
                    <td className="num">{brl(a.lucro)}</td>
                    <td className={`num ${ruim ? 'bad' : 'good'}`}>
                      {pct(a.margem)} {ruim && <AlertTriangle size={12} />}
                    </td>
                    <td className="num">{pct(a.markup)}</td>
                    <td className="num">{brl(a.precoMin)}</td>
                    <td>
                      <button className="icon-btn subtle" onClick={() => confirmar() && removeItem('produtos', p.id)} aria-label="Apagar">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted small mt">Custo total = custo do litro + custo extra por litro. Recebimentos por Pix e dinheiro, sem taxa. Confirme os custos com o fornecedor antes de mudar preços.</p>
      </Card>

      <div className="grid grid-2">
        <Card title="Calculadora: margem x markup">
          <div className="form">
            <Field label="Custo (R$)">
              <NumInput prefix="R$" value={calc.custo} onChange={(n) => setCalc({ ...calc, custo: n })} />
            </Field>
            <Field label="Preço de venda (R$)">
              <NumInput prefix="R$" value={calc.preco} onChange={(n) => setCalc({ ...calc, preco: n })} />
            </Field>
          </div>
          <div className="grid grid-2 mt">
            <Stat label="Margem" value={pct(c.margem)} tone={c.margem >= cfg.margemMinima ? 'bom' : 'ruim'} hint="lucro ÷ preço de venda" />
            <Stat label="Markup" value={pct(c.markup)} hint="lucro ÷ custo" />
            <Stat label="Lucro por unidade" value={brl(c.lucro)} />
            <Stat label={`Preço mínimo p/ ${cfg.margemMinima}% de margem`} value={brl(c.precoMin)} />
          </div>
        </Card>
        <Card title="Entenda a diferença">
          <div className="small col gap-s">
            <p>
              <b>Margem</b> olha para o <b>preço de venda</b>: de cada R$ 100 vendidos, quanto é lucro. É a que importa para a meta de {cfg.margemMinima}%.
            </p>
            <p>
              <b>Markup</b> olha para o <b>custo</b>: quanto você somou em cima do que pagou.
            </p>
            <p className="alert info">
              <Info size={16} />
              <span>
                Exemplo: custo {brl(16)}, venda {brl(20)}. Lucro {brl(4)}. Markup = 4 ÷ 16 = <b>25%</b>. Margem = 4 ÷ 20 = <b>20%</b>. Por isso, colocar “20% em cima do custo” dá só 16,7% de margem.
              </span>
            </p>
            <p>
              Fórmula do preço mínimo: <b>custo ÷ (1 − margem desejada)</b>. Ex.: 16 ÷ 0,80 = {brl(20)}.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

function MEI({ ano, anual }: { ano: string; anual: ReturnType<typeof useAno> }) {
  const cfg = useConfig();
  const fat = anual.reduce((s, a) => s + a.fat, 0);
  const mesesComDados = anual.filter((a) => a.fat > 0).length;
  const anoAtual = ano === today().slice(0, 4);
  const mesesPassados = anoAtual ? Number(today().slice(5, 7)) : 12;
  const projecao = mesesPassados ? (fat / mesesPassados) * 12 : 0;
  const uso = cfg.limiteMei ? (fat / cfg.limiteMei) * 100 : 0;
  const limite20 = cfg.limiteMei * 1.2;
  const das = DAS_2026[cfg.atividadeMei];
  const toggleDas = (m: string) => setConfig({ dasPagos: cfg.dasPagos.includes(m) ? cfg.dasPagos.filter((x) => x !== m) : [...cfg.dasPagos, m] });

  return (
    <div className="col gap">
      <div className="grid grid-4">
        <Stat label={`Faturamento ${ano}`} value={brl(fat)} hint={`${mesesComDados} mês(es) com vendas lançadas`} />
        <Stat label="Limite MEI" value={brl(cfg.limiteMei)} hint={`${brl(cfg.limiteMei / 12)} por mês, em média`} />
        <Stat label="Usado do limite" value={pct(uso, 0)} tone={uso >= 100 ? 'ruim' : uso >= 80 ? 'alerta' : 'bom'} />
        <Stat label="Projeção para o ano" value={brl(projecao)} hint="média mensal × 12" tone={projecao > cfg.limiteMei ? 'ruim' : undefined} />
      </div>

      {(uso >= 80 || projecao > cfg.limiteMei) && (
        <div className={`alert ${fat > limite20 || projecao > limite20 ? 'danger' : ''}`}>
          <AlertTriangle size={18} />
          <div className="col gap-s">
            <b>Atenção ao limite do MEI</b>
            <span>
              Se o faturamento do ano passar de {brl(cfg.limiteMei)} em até 20% (até {brl(limite20)}): paga um DAS complementar sobre o que passou e vira ME no ano seguinte.
            </span>
            <span>Se passar de 20% (acima de {brl(limite20)}): o desenquadramento é retroativo a 1º de janeiro, com impostos como ME sobre o ano todo.</span>
            <span>Com esse volume, vale conversar com um contador já para planejar a mudança para ME (Simples Nacional). Não é uma decisão para fazer sozinha.</span>
          </div>
        </div>
      )}

      <div className="grid grid-2">
        <Card title={`DAS ${ano}`}>
          <div className="row gap-s mb">
            <Field label="Atividade do MEI">
              <Select
                value={cfg.atividadeMei}
                onChange={(v) => setConfig({ atividadeMei: v })}
                options={{ comercio: `Comércio/indústria — ${brl(DAS_2026.comercio)}`, servicos: `Serviços — ${brl(DAS_2026.servicos)}`, ambos: `Comércio e serviços — ${brl(DAS_2026.ambos)}` }}
              />
            </Field>
          </div>
          <p className="muted small mb">Vence todo dia 20. Marque quando pagar. Valor de 2026: {brl(das)}/mês.</p>
          <div className="grid" style={{ gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(74px, 1fr))' }}>
            {anual.map((a) => {
              const ok = cfg.dasPagos.includes(a.mes);
              const atrasado = !ok && `${a.mes}-20` < today();
              return (
                <button key={a.mes} className={`chip ${ok ? 'active' : ''}`} onClick={() => toggleDas(a.mes)} style={{ borderRadius: 10, padding: 8, borderColor: atrasado ? 'var(--danger)' : undefined }}>
                  {ok && <Check size={12} />} {fmtMonth(a.mes).slice(0, 3)} {atrasado && <span className="bad">!</span>}
                </button>
              );
            })}
          </div>
          <p className="small mt">
            Pagos: {cfg.dasPagos.filter((m) => m.startsWith(ano)).length}/12 · Total no ano: {brl(das * 12)}
          </p>
        </Card>
        <Card title="Obrigações do MEI">
          <ul className="small" style={{ paddingLeft: 18, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <li>
              <b>DAS mensal</b>: até o dia 20 de cada mês.
            </li>
            <li>
              <b>Declaração anual (DASN-SIMEI)</b>: até 31 de maio, informando o faturamento do ano anterior ({brl(fat)} em {ano}, pelo que está lançado aqui).
            </li>
            <li>
              <b>Relatório mensal de receitas brutas</b>: preencher até o dia 20 com o total vendido no mês anterior e guardar com as notas.
            </li>
            <li>Nota fiscal: obrigatória quando vender para empresas (CNPJ).</li>
            <li>Funcionário: o MEI pode ter registro de empregado dentro do limite permitido pelas regras atuais. Confirme no portal antes de contratar.</li>
            <li>
              Regras e valores podem mudar. Há um projeto de lei (PLP 186/2026) que propõe aumentar o teto, mas ainda não está em vigor. Fonte:{' '}
              <a href="https://www.gov.br/memp/pt-br/teto-do-mei" target="_blank" rel="noreferrer">
                gov.br — Teto do MEI
              </a>
              .
            </li>
          </ul>
          <Field label="Limite anual usado nos cálculos (R$)">
            <NumInput prefix="R$" value={cfg.limiteMei} onChange={(n) => setConfig({ limiteMei: n })} />
          </Field>
        </Card>
      </div>

      <Card title="Faturamento por mês">
        <Bars
          height={170}
          format={brl}
          data={anual.map((a) => ({
            label: fmtMonth(a.mes).slice(0, 3),
            values: [{ v: a.fat, cor: a.fat > cfg.limiteMei / 12 ? '#c77d22' : 'var(--primary)' }],
          }))}
        />
        <p className="muted small mt">Laranja: mês acima da média permitida ({brl(cfg.limiteMei / 12)}).</p>
      </Card>
    </div>
  );
}

function Fechamento({ mes, onExport }: { mes: string; onExport: () => void }) {
  const cfg = useConfig();
  const lancs = useCol('lancamentos').filter((l) => l.data.startsWith(mes));
  const feitos = cfg.checklistContador[mes] ?? [];
  const toggle = (id: string) =>
    setConfig({ checklistContador: { ...cfg.checklistContador, [mes]: feitos.includes(id) ? feitos.filter((x) => x !== id) : [...feitos, id] } });
  const semComprovante = lancs.filter((l) => l.tipo === 'despesa' && !l.comprovante).length;
  const d = dre(lancs);
  return (
    <div className="grid grid-2">
      <Card title={`Checklist de fechamento — ${fmtMonth(mes)}`} actions={<Badge>{feitos.length}/{CHECKLIST_CONTADOR.length}</Badge>}>
        {CHECKLIST_CONTADOR.map((c) => {
          const ok = feitos.includes(c.id);
          return (
            <div key={c.id} className={`task ${ok ? 'done' : ''}`}>
              <button className={`check ${ok ? 'on' : ''}`} onClick={() => toggle(c.id)} aria-label="Marcar">
                {ok && <Check size={14} />}
              </button>
              <div className="task-body" onClick={() => toggle(c.id)}>
                <span className="task-title">{c.texto}</span>
              </div>
            </div>
          );
        })}
      </Card>
      <Card title="Pacote para o contador">
        <div className="col gap-s small">
          <div className="row between">
            <span>Lançamentos no mês</span>
            <b>{lancs.length}</b>
          </div>
          <div className="row between">
            <span>Receita bruta</span>
            <b>{brl(d.bruta)}</b>
          </div>
          <div className="row between">
            <span>Despesas totais</span>
            <b>{brl(d.impostos + d.cmv + d.operacionais + d.financeiras)}</b>
          </div>
          <div className="row between">
            <span>Resultado</span>
            <b className={d.resultado >= 0 ? 'good' : 'bad'}>{brl(d.resultado)}</b>
          </div>
          <div className="row between">
            <span>Despesas sem comprovante</span>
            <b className={semComprovante ? 'warn' : 'good'}>{semComprovante}</b>
          </div>
        </div>
        <button className="btn primary mt" onClick={onExport}>
          <Download size={16} /> Baixar planilha do mês (CSV)
        </button>
        <p className="muted small mt">A planilha abre no Excel ou Google Planilhas. Os comprovantes ficam anexados em cada lançamento.</p>
      </Card>
    </div>
  );
}
