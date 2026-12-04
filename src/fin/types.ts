// Tipos do sistema financeiro multiempresa.
// Todo registro de dados operacionais carrega `empresaId`; a camada de dados (db.ts)
// garante que leituras e gravações respeitem a empresa ativa.

export interface FileRef {
  id: string;
  name: string;
  type: string;
  size: number;
}

export interface Base {
  id: string;
  empresaId: string;
  createdAt: string;
  updatedAt: string;
  /** Exclusão reversível: quando preenchido, o registro está na lixeira. */
  deletedAt?: string;
  deletedBy?: string;
}

// ---------- Empresa (global) ----------
export interface Empresa {
  id: string;
  nome: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  inscricaoEstadual: string;
  inscricaoMunicipal: string;
  regimeTributario: '' | 'mei' | 'simples' | 'presumido' | 'real' | 'outro';
  situacaoCadastral: string;
  atividadePrincipal: string;
  endereco: string;
  telefone: string;
  email: string;
  contador: string;
  contadorContato: string;
  cor: string;
  reservaMinima: number;
  /** Origem e data da última consulta de CNPJ (quando houve). */
  consultaCnpj?: { fonte: string; em: string };
  ativa: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---------- Cadastros ----------
export type TipoConta = 'corrente' | 'poupanca' | 'carteira' | 'caixa' | 'cartao' | 'investimento' | 'outro';
export interface Conta extends Base {
  nome: string;
  tipo: TipoConta;
  banco: string;
  agencia: string;
  numero: string;
  saldoInicial: number;
  dataSaldoInicial: string;
  ativa: boolean;
}

/** Natureza do valor: separa despesas operacionais de retiradas e movimentos de sócio. */
export type Natureza =
  | 'operacional'
  | 'prolabore'
  | 'retirada'
  | 'distribuicao'
  | 'reembolso'
  | 'pessoal'
  | 'adiantamento_socio'
  | 'investimento';

export interface Categoria extends Base {
  nome: string;
  tipo: 'receita' | 'despesa';
  paiId: string;
  natureza: Natureza;
  ativa: boolean;
}

// ---------- Lançamentos ----------
export type TipoLanc = 'receita' | 'despesa' | 'transferencia';
export type StatusLanc = 'previsto' | 'aberto' | 'pago' | 'cancelado';

export interface Pagamento {
  id: string;
  data: string;
  valor: number;
  contaId: string;
  obs?: string;
}

export interface Lancamento extends Base {
  descricao: string;
  tipo: TipoLanc;
  valor: number;
  competencia: string;
  vencimento: string;
  categoriaId: string;
  contaId: string;
  /** Somente transferências. */
  contaDestinoId: string;
  formaPagamento: string;
  natureza: Natureza;
  pessoaTipo: '' | 'fornecedor' | 'freelancer' | 'outro';
  pessoaId: string;
  pessoaNome: string;
  documento: string;
  parcela?: { n: number; total: number; grupoId: string };
  recorrenciaId?: string;
  ocorrencia?: number;
  observacoes: string;
  anexos: FileRef[];
  status: StatusLanc;
  /** Baixas (total ou parciais). O realizado vem sempre daqui. */
  pagamentos: Pagamento[];
  conciliado: boolean;
  /** Vínculos opcionais */
  campanhaId?: string;
  investimentoId?: string;
  produtoId?: string;
  origem?: 'manual' | 'ofx' | 'caixa' | 'freelancer' | 'recorrencia' | 'retirada';
  importacaoId?: string;
  fitid?: string;
  caixaId?: string;
}

export type Frequencia =
  | 'diaria'
  | 'semanal'
  | 'quinzenal'
  | 'mensal'
  | 'bimestral'
  | 'trimestral'
  | 'semestral'
  | 'anual'
  | 'personalizada';

export interface Recorrencia extends Base {
  descricao: string;
  frequencia: Frequencia;
  /** Para 'personalizada': intervalo em dias. */
  intervaloDias: number;
  inicio: string;
  fim: string;
  quantidade: number;
  situacao: 'ativa' | 'pausada' | 'encerrada';
  /** Modelo usado para gerar as próximas ocorrências. */
  modelo: Partial<Lancamento>;
  geradas: number;
}

export interface Importacao extends Base {
  tipo: 'ofx' | 'pdf';
  arquivoNome: string;
  contaId: string;
  quantidade: number;
  lancamentoIds: string[];
  desfeitaEm?: string;
  /** PDF original guardado (somente se autorizado pelo usuário). */
  original?: FileRef;
}

// ---------- Caixa diário ----------
export interface CaixaMov {
  id: string;
  tipo: 'entrada' | 'saida';
  forma: string;
  valor: number;
  hora: string;
  descricao: string;
  categoriaId: string;
  /** Para saídas: classificação da saída. */
  classe: '' | 'fornecedor' | 'despesa' | 'pessoal' | 'freelancer' | 'retirada' | 'outra';
  pessoaId: string;
  referencia: string;
}

export interface Caixa extends Base {
  data: string;
  responsavel: string;
  abertura: number;
  obsAbertura: string;
  movs: CaixaMov[];
  status: 'aberto' | 'fechado';
  contadoDinheiro: number;
  reservaProximo: number;
  conferencia: Record<string, number>;
  obsFechamento: string;
  responsavelFechamento: string;
  justificativaDiferenca: string;
  fechadoEm?: string;
  reaberturas: { em: string; por: string; justificativa: string }[];
  /** Lançamentos gerados no financeiro a partir deste caixa. */
  lancamentoIds: string[];
}

// ---------- Pessoas e catálogo ----------
export interface Fornecedor extends Base {
  nome: string;
  razaoSocial: string;
  documento: string;
  contato: string;
  telefone: string;
  email: string;
  endereco: string;
  produtos: string;
  condicoesPagamento: string;
  prazoMedio: number;
  observacoes: string;
  anexos: FileRef[];
  ativo: boolean;
}

export interface Freelancer extends Base {
  nome: string;
  cpf: string;
  telefone: string;
  contato: string;
  funcao: string;
  valorDiaria: number;
  outrasCobrancas: string;
  dadosPagamento: string;
  observacoes: string;
  ativo: boolean;
}

export interface Diaria extends Base {
  freelancerId: string;
  data: string;
  evento: string;
  unidade: 'diaria' | 'hora' | 'servico';
  quantidade: number;
  valorUnitario: number;
  adiantamentos: number;
  reembolsos: number;
  dataPagamento: string;
  forma: string;
  status: 'previsto' | 'aberto' | 'pago' | 'cancelado';
  anexos: FileRef[];
  observacoes: string;
  lancamentoId?: string;
}

export interface Produto extends Base {
  nome: string;
  sku: string;
  descricao: string;
  categoria: string;
  unidade: string;
  preco: number;
  custo: number;
  ativo: boolean;
  observacoes: string;
  imagem: FileRef[];
}

// ---------- Fiscal ----------
export interface Obrigacao extends Base {
  nome: string;
  tipo: 'imposto' | 'acessoria' | 'declaracao' | 'taxa' | 'outro';
  competencia: string;
  vencimento: string;
  valor: number;
  status: 'pendente' | 'preparacao' | 'enviado' | 'pago' | 'dispensado';
  responsavel: string;
  repetir: 'nao' | 'mensal' | 'trimestral' | 'anual';
  observacoes: string;
  anexos: FileRef[];
}

export interface DocFiscal extends Base {
  tipo: string;
  numero: string;
  data: string;
  valor: number;
  parte: string;
  observacoes: string;
  anexos: FileRef[];
}

// ---------- Marketing / investimentos / estratégia ----------
export interface Campanha extends Base {
  nome: string;
  objetivo: string;
  canal: string;
  publico: string;
  orcamento: number;
  inicio: string;
  fim: string;
  responsavel: string;
  status: 'planejada' | 'andamento' | 'concluida' | 'cancelada';
  resultado: string;
  observacoes: string;
  anexos: FileRef[];
}

export interface Investimento extends Base {
  nome: string;
  objetivo: string;
  valorPrevisto: number;
  data: string;
  responsavel: string;
  prazo: string;
  retornoEsperado: string;
  resultado: string;
  status: 'planejado' | 'andamento' | 'concluido' | 'cancelado';
  observacoes: string;
  anexos: FileRef[];
}

export interface PlanoRetirada extends Base {
  tipo: Natureza;
  descricao: string;
  valorPrevisto: number;
  frequencia: 'mensal' | 'quinzenal' | 'semanal' | 'anual' | 'eventual';
  dia: number;
  contaId: string;
  beneficiario: string;
  ativo: boolean;
}

export interface AcaoPlano {
  id: string;
  texto: string;
  responsavel: string;
  prazo: string;
  feito: boolean;
}

export interface Objetivo extends Base {
  titulo: string;
  descricao: string;
  indicador: 'manual' | 'receita' | 'resultado' | 'saldo' | 'despesa';
  meta: number;
  valorAtual: number;
  inicio: string;
  prazo: string;
  responsavel: string;
  status: 'ativo' | 'concluido' | 'pausado' | 'cancelado';
  acoes: AcaoPlano[];
}

export interface Tarefa extends Base {
  titulo: string;
  descricao: string;
  vencimento: string;
  lembrete: string;
  responsavel: string;
  prioridade: 'baixa' | 'media' | 'alta';
  status: 'pendente' | 'andamento' | 'concluida' | 'cancelada';
  categoria: string;
  vinculoTipo: '' | 'lancamento' | 'fornecedor' | 'obrigacao' | 'campanha' | 'investimento';
  vinculoId: string;
}

// ---------- Histórico ----------
export interface Historico {
  id: string;
  empresaId: string;
  em: string;
  usuario: string;
  acao: 'criar' | 'editar' | 'excluir' | 'restaurar' | 'importar' | 'desfazer' | 'exportar' | 'fechar' | 'reabrir' | 'outro';
  entidade: string;
  entidadeId: string;
  resumo: string;
  antes?: unknown;
  depois?: unknown;
}

export interface Usuario {
  id: string;
  nome: string;
  papel: 'admin' | 'operador';
}

export interface FinConfig {
  empresaAtivaId: string;
  usuarios: Usuario[];
  usuarioAtivoId: string;
  tema: 'escuro' | 'claro';
  menuRecolhido: boolean;
  formasPagamento: string[];
  /** Hash SHA-256 do PIN de acesso (vazio = sem PIN). */
  pinHash: string;
  ultimoBackup: string;
  /** Conta de destino por forma de pagamento, por empresa (para lançar o caixa no financeiro). */
  mapaFormas: Record<string, Record<string, string>>;
}

export interface FinCollections {
  contas: Conta[];
  categorias: Categoria[];
  lancamentos: Lancamento[];
  recorrencias: Recorrencia[];
  importacoes: Importacao[];
  caixas: Caixa[];
  fornecedores: Fornecedor[];
  freelancers: Freelancer[];
  diarias: Diaria[];
  produtos: Produto[];
  obrigacoes: Obrigacao[];
  docsFiscais: DocFiscal[];
  campanhas: Campanha[];
  investimentos: Investimento[];
  planosRetirada: PlanoRetirada[];
  objetivos: Objetivo[];
  tarefas: Tarefa[];
}

export type ColName = keyof FinCollections;
export type ItemOf<K extends ColName> = FinCollections[K][number];
