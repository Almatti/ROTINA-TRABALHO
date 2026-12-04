// Empresa de demonstração. Todos os dados são fictícios e a empresa é
// identificada como [EXEMPLO] no nome.
import { addDays, today } from '../lib/format';
import { criar, criarVarios, getEmp, log, novaEmpresa, salvarEmpresa, trocarEmpresa, uid } from './db';
import { addMeses } from './calc';
import { baixar, criarLancamento, lancVazio, prepararEmpresaNova } from './ops';

export function carregarExemplo() {
  const e = { ...novaEmpresa('[EXEMPLO] Demonstração'), nomeFantasia: 'Empresa de demonstração', cor: '#F16001', reservaMinima: 3000 };
  salvarEmpresa(e);
  trocarEmpresa(e.id);
  prepararEmpresaNova({ categorias: true, caixaFisico: true });
  const cats = getEmp('categorias');
  const cat = (n: string) => cats.find((c) => c.nome === n)?.id ?? '';
  const banco = criar('contas', { nome: 'Banco (exemplo)', tipo: 'corrente', banco: 'Banco Exemplo', agencia: '0001', numero: '12345-6', saldoInicial: 8000, dataSaldoInicial: addMeses(today(), -3).slice(0, 8) + '01', ativa: true });
  const forn = criar('fornecedores', { nome: 'Distribuidora Exemplo', razaoSocial: 'Distribuidora Exemplo Ltda (fictícia)', documento: '', contato: 'Ana', telefone: '', email: '', endereco: '', produtos: 'Mercadorias para revenda', condicoesPagamento: '28 dias, boleto', prazoMedio: 28, observacoes: 'Cadastro de exemplo', anexos: [], ativo: true });
  const free = criar('freelancers', { nome: 'Freelancer Exemplo', cpf: '', telefone: '', contato: '', funcao: 'Atendimento em eventos', valorDiaria: 180, outrasCobrancas: '', dadosPagamento: 'Pix', observacoes: 'Cadastro de exemplo', ativo: true });
  criar('produtos', { nome: 'Produto exemplo', sku: 'EX-001', descricao: 'Item fictício', categoria: 'Geral', unidade: 'un', preco: 25, custo: 11, ativo: true, observacoes: '', imagem: [] });

  const lancs = [];
  for (let m = -2; m <= 0; m++) {
    const base = addMeses(today().slice(0, 8) + '01', m);
    for (let i = 0; i < 4; i++) {
      const d = addDays(base, i * 6);
      if (d > today()) continue;
      const v = 1800 + i * 350 + (m + 2) * 200;
      lancs.push({ ...lancVazio('receita'), descricao: `Vendas semana ${i + 1} (exemplo)`, valor: v, competencia: d, vencimento: d, categoriaId: cat('Produtos'), contaId: banco.id, status: 'pago' as const, pagamentos: [{ id: uid(), data: d, valor: v, contaId: banco.id }] });
    }
    const d2 = addDays(base, 3);
    if (d2 <= today()) lancs.push({ ...lancVazio('despesa'), descricao: 'Compra de mercadorias (exemplo)', valor: 2600, competencia: d2, vencimento: d2, categoriaId: cat('Mercadorias'), contaId: banco.id, pessoaTipo: 'fornecedor' as const, pessoaId: forn.id, status: 'pago' as const, pagamentos: [{ id: uid(), data: d2, valor: 2600, contaId: banco.id }] });
  }
  criarVarios('lancamentos', lancs);
  criarLancamento({ ...lancVazio('despesa'), descricao: 'Aluguel (exemplo)', valor: 1500, vencimento: addMeses(today().slice(0, 8) + '10', -2), competencia: addMeses(today().slice(0, 8) + '10', -2), categoriaId: cat('Aluguel'), contaId: banco.id }, { recorrencia: { frequencia: 'mensal', intervaloDias: 30, inicio: '', fim: '', quantidade: 0, situacao: 'ativa' } as any });
  for (const l of getEmp('lancamentos').filter((l) => l.recorrenciaId && l.vencimento < today())) baixar(l, { data: l.vencimento, valor: l.valor, contaId: banco.id });
  criarLancamento({ ...lancVazio('despesa'), descricao: 'Pró-labore (exemplo)', valor: 2000, vencimento: addDays(today(), 3), competencia: today(), categoriaId: cat('Pró-labore'), natureza: 'prolabore', contaId: banco.id });
  criarLancamento({ ...lancVazio('receita'), descricao: 'Cliente a prazo (exemplo)', valor: 950, vencimento: addDays(today(), -4), competencia: addDays(today(), -20), categoriaId: cat('Serviços'), contaId: banco.id, pessoaTipo: 'outro', pessoaNome: 'Cliente fictício' });
  criarLancamento({ ...lancVazio('despesa'), descricao: 'Equipamento parcelado (exemplo)', valor: 3000, vencimento: addDays(today(), 10), competencia: today(), categoriaId: cat('Equipamentos'), natureza: 'investimento', contaId: banco.id }, { parcelas: 3 });
  criar('diarias', { freelancerId: free.id, data: addDays(today(), -2), evento: 'Evento exemplo', unidade: 'diaria', quantidade: 2, valorUnitario: 180, adiantamentos: 100, reembolsos: 30, dataPagamento: '', forma: 'Pix', status: 'aberto', anexos: [], observacoes: '' });
  criar('obrigacoes', { nome: 'Guia de imposto (exemplo)', tipo: 'imposto', competencia: addMeses(today(), -1).slice(0, 7), vencimento: addDays(today(), 6), valor: 0, status: 'pendente', responsavel: 'Contador', repetir: 'mensal', observacoes: 'Valor deve ser informado pelo contador', anexos: [] });
  criar('campanhas', { nome: 'Campanha exemplo', objetivo: 'Divulgar a loja', canal: 'Instagram', publico: 'Bairro', orcamento: 600, inicio: addDays(today(), -10), fim: addDays(today(), 20), responsavel: '', status: 'andamento', resultado: '', observacoes: '', anexos: [] });
  criar('tarefas', { titulo: 'Conferir extrato do banco (exemplo)', descricao: '', vencimento: addDays(today(), 1), lembrete: today(), responsavel: '', prioridade: 'alta', status: 'pendente', categoria: 'Financeiro', vinculoTipo: '', vinculoId: '' });
  criar('caixas', {
    data: addDays(today(), -1), responsavel: 'Exemplo', abertura: 200, obsAbertura: '', status: 'fechado',
    movs: [
      { id: uid(), tipo: 'entrada', forma: 'Dinheiro', valor: 340, hora: '10:00', descricao: 'Vendas manhã', categoriaId: '', classe: '', pessoaId: '', referencia: '' },
      { id: uid(), tipo: 'entrada', forma: 'Pix', valor: 520, hora: '14:00', descricao: 'Vendas Pix', categoriaId: '', classe: '', pessoaId: '', referencia: '' },
      { id: uid(), tipo: 'entrada', forma: 'Crédito', valor: 410, hora: '16:00', descricao: 'Vendas cartão', categoriaId: '', classe: '', pessoaId: '', referencia: '' },
      { id: uid(), tipo: 'saida', forma: 'Dinheiro', valor: 60, hora: '12:00', descricao: 'Material de limpeza', categoriaId: '', classe: 'despesa', pessoaId: '', referencia: '' },
    ],
    contadoDinheiro: 475, reservaProximo: 200, conferencia: {}, obsFechamento: '', responsavelFechamento: 'Exemplo', justificativaDiferenca: 'Diferença de exemplo (troco)', fechadoEm: new Date().toISOString(), reaberturas: [], lancamentoIds: [],
  });
  log('criar', 'Empresa', e.id, 'Carregou dados de exemplo (fictícios)');
}
