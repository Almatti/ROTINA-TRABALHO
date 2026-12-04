import { useMemo, useState } from 'react';
import { History, Send } from 'lucide-react';
import { Modal, Tabs } from '../../components/ui';
import { brl, monthKey, today, fmtMonth } from '../../lib/format';
import { atualizar, criar, useEmp } from '../db';
import { r2, restante, statusDe, valorPago } from '../calc';
import { lancVazio } from '../ops';
import { useLookups } from '../hooks';
import { Chip, CrudPage, DataTable, FinHeader, Kpi, StatusChip, confirmar, fmtDateBR, toast, useFinFileUrl, type FieldDef } from '../ui';
import type { Diaria, Fornecedor, Produto } from '../types';

// ---------- Fornecedores ----------
export function Fornecedores() {
  const lancs = useEmp('lancamentos');
  const [hist, setHist] = useState<Fornecedor | null>(null);
  const schema: FieldDef[] = [
    { k: 'nome', label: 'Nome', req: true },
    { k: 'razaoSocial', label: 'Razão social' },
    { k: 'documento', label: 'CPF ou CNPJ' },
    { k: 'contato', label: 'Pessoa de contato' },
    { k: 'telefone', label: 'Telefone', type: 'tel' },
    { k: 'email', label: 'E-mail', type: 'email' },
    { k: 'endereco', label: 'Endereço', full: true },
    { k: 'produtos', label: 'Produtos ou serviços fornecidos', type: 'textarea' },
    { k: 'condicoesPagamento', label: 'Condições de pagamento', placeholder: 'Ex.: 30/60 dias, boleto' },
    { k: 'prazoMedio', label: 'Prazo médio (dias)', type: 'number' },
    { k: 'ativo', label: 'Ativo', type: 'bool' },
    { k: 'observacoes', label: 'Observações', type: 'textarea' },
    { k: 'anexos', label: 'Documentos', type: 'files' },
  ];
  const doForn = (id: string) => lancs.filter((l) => l.pessoaTipo === 'fornecedor' && l.pessoaId === id && l.status !== 'cancelado');
  return (
    <>
      <CrudPage
        col="fornecedores"
        titulo="Fornecedores"
        subtitulo="Cadastro e histórico de compras e pagamentos."
        schema={schema}
        rotuloNovo="Novo fornecedor"
        nomeItem={(f) => f.nome}
        vazio={() => ({ nome: '', razaoSocial: '', documento: '', contato: '', telefone: '', email: '', endereco: '', produtos: '', condicoesPagamento: '', prazoMedio: 0, observacoes: '', anexos: [], ativo: true })}
        busca={(f) => `${f.nome} ${f.razaoSocial} ${f.documento} ${f.produtos}`}
        filtros={[{ label: 'Situação', options: [['1', 'Ativos'], ['0', 'Inativos']], test: (f, v) => f.ativo === (v === '1') }]}
        ordenar={(a, b) => a.nome.localeCompare(b.nome)}
        acoesLinha={(f) => <button className="icon-btn" title="Histórico financeiro" aria-label="Histórico financeiro" onClick={() => setHist(f)}><History size={15} /></button>}
        colunas={[
          { label: 'Fornecedor', render: (f) => <div className="cell-main"><b>{f.nome}</b><small className="muted">{[f.documento, f.telefone, f.email].filter(Boolean).join(' · ')}</small></div> },
          { label: 'Fornece', render: (f) => <span className="clamp">{f.produtos || '—'}</span>, hideMobile: true },
          { label: 'Pago no total', right: true, render: (f) => brl(doForn(f.id).reduce((s, l) => s + valorPago(l), 0)) },
          { label: 'Em aberto', right: true, render: (f) => { const v = r2(doForn(f.id).reduce((s, l) => s + restante(l), 0)); return <b className={v ? 'warn' : ''}>{brl(v)}</b>; } },
          { label: 'Situação', render: (f) => <Chip tone={f.ativo ? 'ok' : 'muted'}>{f.ativo ? 'Ativo' : 'Inativo'}</Chip> },
        ]}
      />
      <Modal open={!!hist} onClose={() => setHist(null)} title={`Histórico — ${hist?.nome}`} wide>
        {hist && (
          <DataTable
            rows={doForn(hist.id).sort((a, b) => b.vencimento.localeCompare(a.vencimento))}
            vazio="Nenhum lançamento vinculado a este fornecedor."
            colunas={[
              { label: 'Vencimento', render: (l) => fmtDateBR(l.vencimento) },
              { label: 'Descrição', render: (l) => l.descricao },
              { label: 'Valor', right: true, render: (l) => brl(l.valor) },
              { label: 'Pago', right: true, render: (l) => brl(valorPago(l)) },
              { label: 'Restante', right: true, render: (l) => brl(restante(l)) },
              { label: 'Situação', render: (l) => <StatusChip s={statusDe(l)} /> },
            ]}
          />
        )}
      </Modal>
    </>
  );
}

// ---------- Freelancers ----------
export function Freelancers() {
  const [tab, setTab] = useState<'cad' | 'dia' | 'res'>('cad');
  return (
    <>
      <FinHeader title="Freelancers e diárias" subtitle="Cadastro, diárias/serviços, adiantamentos e pagamentos." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'cad', label: 'Cadastro' }, { id: 'dia', label: 'Diárias e serviços' }, { id: 'res', label: 'Resumo' }]} />
      <div className="mt">{tab === 'cad' ? <CadFreelas /> : tab === 'dia' ? <Diarias /> : <ResumoFreelas />}</div>
    </>
  );
}

function CadFreelas() {
  const diarias = useEmp('diarias');
  const schema: FieldDef[] = [
    { k: 'nome', label: 'Nome', req: true },
    { k: 'cpf', label: 'CPF', hint: 'Só se necessário.' },
    { k: 'telefone', label: 'Telefone', type: 'tel' },
    { k: 'contato', label: 'Outro contato' },
    { k: 'funcao', label: 'Serviço / função' },
    { k: 'valorDiaria', label: 'Valor da diária', type: 'money' },
    { k: 'outrasCobrancas', label: 'Outras formas de cobrança', placeholder: 'Ex.: R$ 40/hora; R$ 300 por evento' },
    { k: 'dadosPagamento', label: 'Dados de pagamento (Pix, banco)' },
    { k: 'ativo', label: 'Ativo', type: 'bool' },
    { k: 'observacoes', label: 'Observações', type: 'textarea' },
  ];
  return (
    <CrudPage
      embed
      col="freelancers"
      titulo=""
      schema={schema}
      rotuloNovo="Novo freelancer"
      nomeItem={(f) => f.nome}
      vazio={() => ({ nome: '', cpf: '', telefone: '', contato: '', funcao: '', valorDiaria: 0, outrasCobrancas: '', dadosPagamento: '', observacoes: '', ativo: true })}
      busca={(f) => `${f.nome} ${f.funcao} ${f.telefone}`}
      ordenar={(a, b) => a.nome.localeCompare(b.nome)}
      colunas={[
        { label: 'Nome', render: (f) => <div className="cell-main"><b>{f.nome}</b><small className="muted">{[f.funcao, f.telefone].filter(Boolean).join(' · ')}</small></div> },
        { label: 'Diária', right: true, render: (f) => brl(f.valorDiaria) },
        { label: 'A pagar', right: true, render: (f) => brl(diarias.filter((d) => d.freelancerId === f.id && (d.status === 'aberto' || d.status === 'previsto')).reduce((s, d) => s + valorFinal(d), 0)) },
        { label: 'Situação', render: (f) => <Chip tone={f.ativo ? 'ok' : 'muted'}>{f.ativo ? 'Ativo' : 'Inativo'}</Chip> },
      ]}
    />
  );
}

export const valorFinal = (d: Diaria) => r2(d.quantidade * d.valorUnitario - d.adiantamentos + d.reembolsos);
const UNIDADE = { diaria: 'Diária', hora: 'Hora', servico: 'Serviço' };

function Diarias() {
  const freelas = useEmp('freelancers');
  const L = useLookups();
  const nome = (id: string) => freelas.find((f) => f.id === id)?.nome ?? '—';
  const schema: FieldDef[] = [
    { k: 'freelancerId', label: 'Freelancer', type: 'select', req: true, options: () => [['', 'Selecione…'], ...freelas.filter((f) => f.ativo).map((f) => [f.id, f.nome] as [string, string])] },
    { k: 'data', label: 'Data do trabalho', type: 'date', req: true },
    { k: 'evento', label: 'Evento / serviço' },
    { k: 'unidade', label: 'Cobrança por', type: 'select', options: Object.entries(UNIDADE) },
    { k: 'quantidade', label: 'Quantidade (diárias/horas)', type: 'number' },
    { k: 'valorUnitario', label: 'Valor combinado (unitário)', type: 'money', req: true },
    { k: 'adiantamentos', label: 'Adiantamentos já pagos', type: 'money' },
    { k: 'reembolsos', label: 'Despesas reembolsáveis', type: 'money' },
    { k: 'status', label: 'Situação', type: 'select', options: [['previsto', 'Previsto'], ['aberto', 'Em aberto'], ['pago', 'Pago'], ['cancelado', 'Cancelado']] },
    { k: 'dataPagamento', label: 'Data do pagamento', type: 'date' },
    { k: 'forma', label: 'Forma de pagamento' },
    { k: 'observacoes', label: 'Observações', type: 'textarea' },
    { k: 'anexos', label: 'Comprovantes', type: 'files' },
  ];
  const gerar = async (d: Diaria) => {
    const f = freelas.find((x) => x.id === d.freelancerId);
    const v = valorFinal(d);
    if (v <= 0) return toast('Valor final precisa ser maior que zero');
    const ok = await confirmar({ titulo: 'Gerar conta a pagar', perigo: false, botao: 'Gerar', mensagem: <>Cria uma despesa de <b>{brl(v)}</b> para <b>{f?.nome}</b> no financeiro{d.status === 'pago' ? ', já paga' : ''}.</> });
    if (!ok) return;
    const contaId = L.contas.find((c) => c.ativa)?.id ?? '';
    const cat = L.categorias.find((c) => /freelancer/i.test(c.nome))?.id ?? '';
    const l = criar('lancamentos', {
      ...lancVazio('despesa'),
      descricao: `Freelancer ${f?.nome} — ${d.evento || UNIDADE[d.unidade]} ${fmtDateBR(d.data)}`,
      valor: v,
      competencia: d.data,
      vencimento: d.dataPagamento || d.data,
      categoriaId: cat,
      contaId,
      pessoaTipo: 'freelancer',
      pessoaId: d.freelancerId,
      formaPagamento: d.forma,
      status: d.status === 'pago' ? 'pago' : d.status === 'previsto' ? 'previsto' : 'aberto',
      pagamentos: d.status === 'pago' && contaId ? [{ id: Math.random().toString(36).slice(2), data: d.dataPagamento || d.data, valor: v, contaId }] : [],
      origem: 'freelancer',
    });
    atualizar('diarias', d.id, { lancamentoId: l.id }, { silencioso: true });
    toast('Lançamento criado no financeiro');
  };
  return (
    <CrudPage
      embed
      col="diarias"
      titulo=""
      schema={schema}
      rotuloNovo="Lançar diária/serviço"
      nomeItem={(d) => `${nome(d.freelancerId)} ${fmtDateBR(d.data)}`}
      vazio={() => ({ freelancerId: '', data: today(), evento: '', unidade: 'diaria', quantidade: 1, valorUnitario: 0, adiantamentos: 0, reembolsos: 0, dataPagamento: '', forma: 'Pix', status: 'aberto', anexos: [], observacoes: '' })}
      extraForm={(v, set) => {
        const f = freelas.find((x) => x.id === v.freelancerId);
        return (
          <div className="calc-box mt">
            <div><span>Valor final devido</span><b>{brl(valorFinal(v))}</b><small>{v.quantidade} × {brl(v.valorUnitario)} − adiant. {brl(v.adiantamentos)} + reemb. {brl(v.reembolsos)}</small></div>
            {f && !v.valorUnitario && f.valorDiaria > 0 && <div><button className="btn xs" onClick={() => set({ ...v, valorUnitario: f.valorDiaria })}>Usar diária do cadastro ({brl(f.valorDiaria)})</button></div>}
          </div>
        );
      }}
      validar={(v) => (v.quantidade <= 0 ? 'Informe a quantidade.' : null)}
      busca={(d) => `${nome(d.freelancerId)} ${d.evento}`}
      filtros={[
        { label: 'Freelancer', options: freelas.map((f) => [f.id, f.nome]), test: (d, v) => d.freelancerId === v },
        { label: 'Situação', options: [['previsto', 'Previsto'], ['aberto', 'Em aberto'], ['pago', 'Pago'], ['cancelado', 'Cancelado']], test: (d, v) => d.status === v },
      ]}
      ordenar={(a, b) => b.data.localeCompare(a.data)}
      acoesLinha={(d) => (!d.lancamentoId && d.status !== 'cancelado' ? <button className="icon-btn" title="Gerar no financeiro" aria-label="Gerar no financeiro" onClick={() => gerar(d)}><Send size={15} /></button> : null)}
      colunas={[
        { label: 'Data', render: (d) => fmtDateBR(d.data) },
        { label: 'Freelancer', render: (d) => <div className="cell-main"><b>{nome(d.freelancerId)}</b><small className="muted">{d.evento}</small></div> },
        { label: 'Qtd.', render: (d) => `${d.quantidade} ${UNIDADE[d.unidade].toLowerCase()}${d.quantidade > 1 ? 's' : ''}`, hideMobile: true },
        { label: 'Valor final', right: true, render: (d) => <b>{brl(valorFinal(d))}</b> },
        { label: 'Situação', render: (d) => <Chip tone={d.status === 'pago' ? 'ok' : d.status === 'cancelado' ? 'muted' : d.status === 'previsto' ? 'info' : 'brand'}>{{ previsto: 'Previsto', aberto: 'Em aberto', pago: 'Pago', cancelado: 'Cancelado' }[d.status]}</Chip> },
        { label: 'Financeiro', render: (d) => (d.lancamentoId ? 'Vinculado' : '—'), hideMobile: true },
      ]}
    />
  );
}

function ResumoFreelas() {
  const diarias = useEmp('diarias');
  const freelas = useEmp('freelancers');
  const [por, setPor] = useState<'freelancer' | 'mes' | 'evento'>('freelancer');
  const grupos = useMemo(() => {
    const m = new Map<string, { qtd: number; total: number; pago: number; aberto: number }>();
    for (const d of diarias) {
      if (d.status === 'cancelado') continue;
      const k = por === 'freelancer' ? freelas.find((f) => f.id === d.freelancerId)?.nome ?? '—' : por === 'mes' ? fmtMonth(monthKey(d.data)) : d.evento || '(sem evento)';
      const g = m.get(k) ?? { qtd: 0, total: 0, pago: 0, aberto: 0 };
      const v = valorFinal(d);
      g.qtd += d.quantidade;
      g.total += v;
      if (d.status === 'pago') g.pago += v;
      else g.aberto += v;
      m.set(k, g);
    }
    return [...m.entries()].map(([id, g]) => ({ id, ...g }));
  }, [diarias, freelas, por]);
  return (
    <>
      <div className="seg mb">
        <button className={por === 'freelancer' ? 'on' : ''} onClick={() => setPor('freelancer')}>Por freelancer</button>
        <button className={por === 'mes' ? 'on' : ''} onClick={() => setPor('mes')}>Por mês</button>
        <button className={por === 'evento' ? 'on' : ''} onClick={() => setPor('evento')}>Por evento</button>
      </div>
      <div className="kpis mb">
        <Kpi label="Total devido (não cancelado)" value={brl(grupos.reduce((s, g) => s + g.total, 0))} />
        <Kpi label="Pago" value={brl(grupos.reduce((s, g) => s + g.pago, 0))} natur="realizado" />
        <Kpi label="Em aberto/previsto" value={brl(grupos.reduce((s, g) => s + g.aberto, 0))} natur="pendente" tone="brand" />
      </div>
      <DataTable
        rows={grupos}
        vazio="Nenhuma diária lançada."
        colunas={[
          { label: por === 'freelancer' ? 'Freelancer' : por === 'mes' ? 'Mês' : 'Evento', render: (g) => <b>{g.id}</b> },
          { label: 'Diárias/horas', right: true, render: (g) => g.qtd },
          { label: 'Total', right: true, render: (g) => brl(g.total) },
          { label: 'Pago', right: true, render: (g) => brl(g.pago) },
          { label: 'Em aberto', right: true, render: (g) => brl(g.aberto) },
        ]}
      />
    </>
  );
}

// ---------- Produtos ----------
function Thumb({ p }: { p: Produto }) {
  const url = useFinFileUrl(p.imagem?.[0]);
  return url ? <img className="prod-thumb" src={url} alt="" /> : <div className="prod-thumb ph">{p.nome.slice(0, 1)}</div>;
}

export const margem = (p: { preco: number; custo: number }) => (p.preco > 0 && p.custo > 0 ? ((p.preco - p.custo) / p.preco) * 100 : null);

export function Produtos() {
  const schema: FieldDef[] = [
    { k: 'nome', label: 'Nome', req: true },
    { k: 'sku', label: 'Código interno / SKU' },
    { k: 'categoria', label: 'Categoria' },
    { k: 'unidade', label: 'Unidade', placeholder: 'un, kg, L, h, serviço…' },
    { k: 'preco', label: 'Preço de venda', type: 'money' },
    { k: 'custo', label: 'Custo (se souber)', type: 'money' },
    { k: 'ativo', label: 'Ativo', type: 'bool' },
    { k: 'descricao', label: 'Descrição', type: 'textarea' },
    { k: 'observacoes', label: 'Observações', type: 'textarea' },
    { k: 'imagem', label: 'Imagem (opcional)', type: 'files' },
  ];
  const lista = useEmp('produtos');
  const cats = [...new Set(lista.map((p) => p.categoria).filter(Boolean))].sort();
  return (
    <CrudPage
      col="produtos"
      titulo="Produtos e catálogo"
      subtitulo="Referência de preços, custos e margens. Não é controle de estoque."
      schema={schema}
      rotuloNovo="Novo produto/serviço"
      nomeItem={(p) => p.nome}
      vazio={() => ({ nome: '', sku: '', descricao: '', categoria: '', unidade: 'un', preco: 0, custo: 0, ativo: true, observacoes: '', imagem: [] })}
      validar={(v) => (lista.some((p) => p.sku && p.sku === v.sku && p.id !== v.id) ? 'Já existe um produto com este código/SKU.' : null)}
      extraForm={(v) => {
        const m = margem(v);
        return (
          <div className="calc-box mt">
            <div><span>Margem sobre o preço</span><b>{m === null ? '—' : `${m.toFixed(1).replace('.', ',')}%`}</b><small>{m === null ? 'Informe preço e custo' : `lucro bruto de ${brl(v.preco - v.custo)} por ${v.unidade || 'unidade'}`}</small></div>
            <div><span>Markup</span><b>{v.custo > 0 && v.preco > 0 ? `${(v.preco / v.custo).toFixed(2).replace('.', ',')}×` : '—'}</b></div>
          </div>
        );
      }}
      busca={(p) => `${p.nome} ${p.sku} ${p.categoria} ${p.descricao}`}
      filtros={[
        { label: 'Categoria', options: cats.map((c) => [c, c]), test: (p, v) => p.categoria === v },
        { label: 'Situação', options: [['1', 'Ativos'], ['0', 'Inativos']], test: (p, v) => p.ativo === (v === '1') },
      ]}
      ordenar={(a, b) => a.nome.localeCompare(b.nome)}
      colunas={[
        { label: '', render: (p) => <Thumb p={p} /> },
        { label: 'Produto/serviço', render: (p) => <div className="cell-main"><b>{p.nome}</b><small className="muted">{[p.sku, p.categoria, p.unidade].filter(Boolean).join(' · ')}</small></div> },
        { label: 'Preço', right: true, render: (p) => brl(p.preco) },
        { label: 'Custo', right: true, render: (p) => (p.custo ? brl(p.custo) : '—'), hideMobile: true },
        { label: 'Margem', right: true, render: (p) => { const m = margem(p); return m === null ? '—' : <b className={m < 0 ? 'bad' : ''}>{m.toFixed(1).replace('.', ',')}%</b>; } },
        { label: 'Situação', render: (p) => <Chip tone={p.ativo ? 'ok' : 'muted'}>{p.ativo ? 'Ativo' : 'Inativo'}</Chip> },
      ]}
    />
  );
}
