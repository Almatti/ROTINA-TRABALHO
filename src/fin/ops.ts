// Operações de negócio que envolvem mais de um registro (parcelas, recorrências,
// baixas, caixa → financeiro, importações). Tudo passa pela camada db.ts,
// que garante a empresa ativa e grava o histórico.
import { atualizar, atualizarVarios, criar, criarVarios, excluir, getEmp, log, uid, getState } from './db';
import { datasRecorrencia, dividirParcelas, naturezaDaClasse, r2, resumoCaixa, statusAposBaixas, valorPago, isDinheiro } from './calc';
import type { Caixa, Categoria, Lancamento, Natureza, Pagamento, Recorrencia } from './types';
import { addDays, today } from '../lib/format';
import { normTxt } from './ofx';
import { addMeses } from './calc';

export type LancNovo = Omit<Lancamento, 'id' | 'empresaId' | 'createdAt' | 'updatedAt'>;

export const lancVazio = (tipo: Lancamento['tipo'] = 'despesa'): LancNovo => ({
  descricao: '',
  tipo,
  valor: 0,
  competencia: today(),
  vencimento: today(),
  categoriaId: '',
  contaId: '',
  contaDestinoId: '',
  formaPagamento: '',
  natureza: 'operacional',
  pessoaTipo: '',
  pessoaId: '',
  pessoaNome: '',
  documento: '',
  observacoes: '',
  anexos: [],
  status: 'aberto',
  pagamentos: [],
  conciliado: false,
  origem: 'manual',
});

/** Cria lançamento simples, parcelado ou recorrente. */
export function criarLancamento(
  base: LancNovo,
  opts: { parcelas?: number; recorrencia?: Omit<Recorrencia, keyof import('./types').Base | 'modelo' | 'geradas' | 'descricao'>; quitarAgora?: { data: string; contaId: string } } = {},
) {
  const n = Math.max(1, Math.min(360, opts.parcelas ?? 1));
  if (opts.recorrencia) {
    const rec = criar('recorrencias', { ...opts.recorrencia, inicio: opts.recorrencia.inicio || base.vencimento, descricao: base.descricao, modelo: { ...base, pagamentos: [], anexos: [] }, geradas: 0 });
    gerarOcorrencias(rec.id, base);
    return;
  }
  if (n > 1) {
    const grupoId = uid();
    const valores = dividirParcelas(base.valor, n);
    criarVarios(
      'lancamentos',
      valores.map((v, i) => ({
        ...base,
        valor: v,
        descricao: `${base.descricao} (${i + 1}/${n})`,
        vencimento: addMeses(base.vencimento, i),
        competencia: addMeses(base.competencia, i),
        parcela: { n: i + 1, total: n, grupoId },
        anexos: i === 0 ? base.anexos : [],
        pagamentos: [],
      })),
      `Criou lançamento parcelado em ${n}x: ${base.descricao}`,
    );
    return;
  }
  const pagamentos: Pagamento[] = opts.quitarAgora
    ? [{ id: uid(), data: opts.quitarAgora.data, valor: base.valor, contaId: opts.quitarAgora.contaId || base.contaId }]
    : base.pagamentos;
  const l = { ...base, pagamentos } as Lancamento;
  return criar('lancamentos', { ...base, pagamentos, status: statusAposBaixas(l) });
}

/** Gera as ocorrências que faltam de uma recorrência ativa (até 12 meses à frente quando não há fim). */
export function gerarOcorrencias(recId: string, modeloAtual?: Partial<Lancamento>) {
  const rec = getEmp('recorrencias').find((r) => r.id === recId);
  if (!rec || rec.situacao !== 'ativa') return 0;
  const existentes = getState().lancamentos.filter((l) => l.recorrenciaId === recId && l.empresaId === rec.empresaId);
  const feitas = new Set(existentes.map((l) => l.ocorrencia));
  const datas = datasRecorrencia(rec, addMeses(today(), 12));
  const modelo = { ...rec.modelo, ...modeloAtual } as LancNovo;
  const novos: LancNovo[] = [];
  datas.forEach((d, i) => {
    if (feitas.has(i)) return;
    novos.push({ ...lancVazio(modelo.tipo), ...modelo, vencimento: d, competencia: d, recorrenciaId: recId, ocorrencia: i, pagamentos: [], anexos: [], status: modelo.status === 'pago' ? 'aberto' : modelo.status || 'aberto', origem: 'recorrencia' });
  });
  if (novos.length) criarVarios('lancamentos', novos, `Gerou ${novos.length} ocorrência(s) da recorrência “${rec.descricao}”`);
  atualizar('recorrencias', recId, { geradas: datas.length }, { silencioso: true });
  return novos.length;
}

/** Chamado ao abrir a empresa: completa recorrências sem data de fim. */
export function completarRecorrencias() {
  for (const r of getEmp('recorrencias')) if (r.situacao === 'ativa' && !r.fim && !r.quantidade) gerarOcorrencias(r.id);
}

export type Escopo = 'esta' | 'futuras' | 'serie';

/** Lançamentos afetados por uma edição/exclusão em série. Lançamentos já quitados nunca são alterados em massa. */
export function alvosEscopo(l: Lancamento, escopo: Escopo) {
  if (escopo === 'esta' || (!l.recorrenciaId && !l.parcela)) return [l];
  const serie = getEmp('lancamentos').filter((x) => (l.recorrenciaId ? x.recorrenciaId === l.recorrenciaId : x.parcela?.grupoId === l.parcela?.grupoId));
  const ordem = (x: Lancamento) => x.ocorrencia ?? x.parcela?.n ?? 0;
  return serie.filter((x) => x.id === l.id || (valorPago(x) === 0 && (escopo === 'serie' || ordem(x) >= ordem(l))));
}

const CAMPOS_SERIE: (keyof Lancamento)[] = ['descricao', 'valor', 'categoriaId', 'contaId', 'contaDestinoId', 'formaPagamento', 'natureza', 'pessoaTipo', 'pessoaId', 'pessoaNome', 'observacoes', 'tipo'];

export function editarComEscopo(original: Lancamento, novo: Lancamento, escopo: Escopo) {
  const alvos = alvosEscopo(original, escopo);
  if (alvos.length <= 1) {
    atualizar('lancamentos', original.id, { ...novo, status: statusAposBaixas(novo) });
    return 1;
  }
  const patch: Partial<Lancamento> = {};
  for (const k of CAMPOS_SERIE) if (JSON.stringify(novo[k]) !== JSON.stringify(original[k])) (patch as any)[k] = novo[k];
  // a ocorrência editada recebe tudo (inclusive datas); as demais só os campos comuns
  atualizar('lancamentos', original.id, { ...novo, status: statusAposBaixas(novo) }, { silencioso: true });
  const outros = alvos.filter((x) => x.id !== original.id).map((x) => x.id);
  if (original.parcela && patch.descricao) delete patch.descricao;
  if (outros.length && Object.keys(patch).length) atualizarVarios('lancamentos', outros, () => patch);
  if (original.recorrenciaId && escopo !== 'esta') {
    const rec = getEmp('recorrencias').find((r) => r.id === original.recorrenciaId);
    if (rec) atualizar('recorrencias', rec.id, { modelo: { ...rec.modelo, ...patch }, descricao: patch.descricao ?? rec.descricao }, { silencioso: true });
  }
  log('editar', 'Lançamento', alvos.map((a) => a.id).join(','), `Editou ${alvos.length} lançamento(s) da série “${original.descricao}” (${escopo === 'serie' ? 'série inteira' : 'esta e futuras'})`, original, novo);
  return alvos.length;
}

export function excluirComEscopo(l: Lancamento, escopo: Escopo) {
  const alvos = alvosEscopo(l, escopo);
  excluir('lancamentos', alvos.map((a) => a.id), `Excluiu ${alvos.length} lançamento(s): ${l.descricao}${alvos.length > 1 ? ` (${escopo === 'serie' ? 'série inteira' : 'esta e futuras'})` : ''}`);
  if (l.recorrenciaId && escopo !== 'esta') {
    const rec = getEmp('recorrencias').find((r) => r.id === l.recorrenciaId);
    if (rec) {
      const fim = escopo === 'serie' ? rec.inicio : addDays(l.vencimento, -1);
      atualizar('recorrencias', rec.id, { situacao: 'encerrada', fim }, { resumo: `Encerrou a recorrência “${rec.descricao}”` });
    }
  }
  return alvos.length;
}

export function encerrarRecorrencia(recId: string, apagarFuturas: boolean) {
  const rec = getEmp('recorrencias').find((r) => r.id === recId);
  if (!rec) return;
  atualizar('recorrencias', recId, { situacao: 'encerrada', fim: today() }, { resumo: `Encerrou a recorrência “${rec.descricao}”` });
  if (apagarFuturas) {
    const fut = getEmp('lancamentos').filter((l) => l.recorrenciaId === recId && l.vencimento > today() && valorPago(l) === 0);
    if (fut.length) excluir('lancamentos', fut.map((f) => f.id), `Excluiu ${fut.length} ocorrência(s) futura(s) de “${rec.descricao}”`);
  }
}

// ---------- Baixas ----------
export function baixar(l: Lancamento, p: Omit<Pagamento, 'id'>) {
  if (p.valor <= 0) throw new Error('Informe um valor maior que zero.');
  const falta = r2(l.valor - valorPago(l));
  if (p.valor > falta + 0.005) throw new Error(`O valor excede o saldo restante (${falta.toFixed(2).replace('.', ',')}).`);
  const pagamentos = [...(l.pagamentos ?? []), { ...p, id: uid() }];
  const novo = { ...l, pagamentos };
  atualizar('lancamentos', l.id, { pagamentos, status: statusAposBaixas(novo) }, { resumo: `Baixa de ${p.valor.toFixed(2).replace('.', ',')} em “${l.descricao}”` });
}

export function estornarBaixa(l: Lancamento, pagamentoId: string) {
  const pagamentos = (l.pagamentos ?? []).filter((p) => p.id !== pagamentoId);
  const novo = { ...l, pagamentos, status: l.status === 'pago' ? 'aberto' : l.status } as Lancamento;
  atualizar('lancamentos', l.id, { pagamentos, status: statusAposBaixas(novo), conciliado: false }, { resumo: `Estornou baixa de “${l.descricao}”` });
}

// ---------- Caixa diário → financeiro ----------
export function lancarCaixaNoFinanceiro(c: Caixa, mapa: Record<string, string>, categoriasPadrao: { receita: string; despesa: string }) {
  if (c.lancamentoIds?.length) throw new Error('Este caixa já foi lançado no financeiro.');
  const cats = getEmp('categorias');
  const natDaCat = (id: string): Natureza | undefined => cats.find((x) => x.id === id)?.natureza;
  const faltando = [...new Set(c.movs.map((m) => m.forma))].filter((f) => !mapa[f]);
  if (faltando.length) throw new Error(`Defina a conta de destino para: ${faltando.join(', ')}.`);
  const novos: LancNovo[] = c.movs.map((m) => {
    const tipo = m.tipo === 'entrada' ? 'receita' : 'despesa';
    const categoriaId = m.categoriaId || (tipo === 'receita' ? categoriasPadrao.receita : categoriasPadrao.despesa);
    return {
      ...lancVazio(tipo),
      descricao: m.descricao || (tipo === 'receita' ? `Vendas ${m.forma}` : 'Saída do caixa'),
      valor: m.valor,
      competencia: c.data,
      vencimento: c.data,
      categoriaId,
      contaId: mapa[m.forma],
      formaPagamento: m.forma,
      natureza: tipo === 'despesa' ? natDaCat(categoriaId) && natDaCat(categoriaId) !== 'operacional' ? natDaCat(categoriaId)! : naturezaDaClasse(m.classe) : 'operacional',
      pessoaTipo: m.classe === 'fornecedor' ? 'fornecedor' : m.classe === 'freelancer' ? 'freelancer' : '',
      pessoaId: m.pessoaId,
      documento: m.referencia,
      status: 'pago',
      pagamentos: [{ id: uid(), data: c.data, valor: m.valor, contaId: mapa[m.forma] }],
      origem: 'caixa',
      caixaId: c.id,
    };
  });
  // retirada do fechamento: transferência da gaveta para a conta escolhida
  const res = resumoCaixa(c);
  const formaDinheiro = Object.keys(mapa).find(isDinheiro);
  if (res.retiradoNoFechamento > 0 && mapa.__retirada && formaDinheiro && mapa[formaDinheiro] && mapa.__retirada !== mapa[formaDinheiro]) {
    novos.push({
      ...lancVazio('transferencia'),
      descricao: `Recolhimento do caixa de ${c.data.split('-').reverse().join('/')}`,
      valor: res.retiradoNoFechamento,
      competencia: c.data,
      vencimento: c.data,
      contaId: mapa[formaDinheiro],
      contaDestinoId: mapa.__retirada,
      status: 'pago',
      pagamentos: [{ id: uid(), data: c.data, valor: res.retiradoNoFechamento, contaId: mapa[formaDinheiro] }],
      origem: 'caixa',
      caixaId: c.id,
    });
  }
  const criados = criarVarios('lancamentos', novos, `Lançou o caixa de ${c.data.split('-').reverse().join('/')} no financeiro (${novos.length} lançamentos)`);
  atualizar('caixas', c.id, { lancamentoIds: criados.map((x) => x.id) }, { silencioso: true });
  return criados.length;
}

// ---------- Duplicidade ----------
/** Procura lançamento já existente parecido (mesma conta, mesmo valor, data ±2 dias, ou mesmo FITID). */
export function possivelDuplicado(
  existentes: Lancamento[],
  t: { fitid?: string; data: string; valor: number; descricao: string },
  contaId: string,
): { lanc: Lancamento; motivo: string } | undefined {
  if (t.fitid) {
    const f = existentes.find((l) => l.fitid && l.fitid === t.fitid && (l.contaId === contaId || l.contaDestinoId === contaId));
    if (f) return { lanc: f, motivo: 'Mesmo identificador (FITID) já importado' };
  }
  const abs = Math.abs(t.valor);
  const dmin = addDays(t.data, -2), dmax = addDays(t.data, 2);
  for (const l of existentes) {
    if (l.status === 'cancelado') continue;
    const sinalOk =
      l.tipo === 'transferencia'
        ? (l.contaId === contaId && t.valor < 0) || (l.contaDestinoId === contaId && t.valor > 0)
        : l.contaId === contaId && ((l.tipo === 'receita' && t.valor > 0) || (l.tipo === 'despesa' && t.valor < 0));
    if (!sinalOk) continue;
    const datas = [l.vencimento, ...(l.pagamentos ?? []).map((p) => p.data)];
    const valores = [l.valor, ...(l.pagamentos ?? []).map((p) => p.valor)];
    if (valores.some((v) => Math.abs(v - abs) < 0.005) && datas.some((d) => d >= dmin && d <= dmax)) {
      const mesmaDesc = normTxt(l.descricao).slice(0, 10) === normTxt(t.descricao).slice(0, 10);
      return { lanc: l, motivo: l.tipo === 'transferencia' ? 'Pode ser uma transferência já registrada' : mesmaDesc ? 'Mesma data, valor e descrição' : 'Mesmo valor e data próxima' };
    }
  }
  return undefined;
}

// ---------- Empresa nova ----------
type CatSeed = [string, Categoria['tipo'], Natureza, string[]];
const CATEGORIAS_INICIAIS: CatSeed[] = [
  ['Vendas', 'receita', 'operacional', ['Produtos', 'Serviços']],
  ['Outras receitas', 'receita', 'operacional', ['Rendimentos', 'Reembolsos recebidos']],
  ['Aporte de sócios', 'receita', 'operacional', []],
  ['Fornecedores', 'despesa', 'operacional', ['Mercadorias', 'Insumos']],
  ['Pessoal', 'despesa', 'operacional', ['Salários', 'Freelancers', 'Encargos']],
  ['Ocupação', 'despesa', 'operacional', ['Aluguel', 'Energia', 'Água', 'Internet e telefone']],
  ['Administrativo', 'despesa', 'operacional', ['Contabilidade', 'Sistemas e assinaturas', 'Material de escritório']],
  ['Marketing', 'despesa', 'operacional', ['Anúncios', 'Produção de conteúdo']],
  ['Impostos e taxas', 'despesa', 'operacional', ['Impostos', 'Tarifas bancárias']],
  ['Pró-labore', 'despesa', 'prolabore', []],
  ['Retiradas de sócios', 'despesa', 'retirada', []],
  ['Distribuição de lucros', 'despesa', 'distribuicao', []],
  ['Despesas pessoais pagas pela empresa', 'despesa', 'pessoal', []],
  ['Investimentos', 'despesa', 'investimento', ['Equipamentos', 'Reformas']],
];

export function prepararEmpresaNova(opts: { categorias: boolean; caixaFisico: boolean }) {
  if (opts.categorias) {
    for (const [nome, tipo, natureza, subs] of CATEGORIAS_INICIAIS) {
      const pai = criar('categorias', { nome, tipo, natureza, paiId: '', ativa: true }, { silencioso: true });
      if (subs.length) criarVarios('categorias', subs.map((s) => ({ nome: s, tipo, natureza, paiId: pai.id, ativa: true })));
    }
    log('criar', 'Categoria', '', 'Criou as categorias iniciais (editáveis)');
  }
  if (opts.caixaFisico)
    criar('contas', { nome: 'Caixa físico', tipo: 'caixa', banco: '', agencia: '', numero: '', saldoInicial: 0, dataSaldoInicial: today(), ativa: true });
}
