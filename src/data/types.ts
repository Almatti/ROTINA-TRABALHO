// Tipos de todos os dados do sistema.
// Cada coleção é uma lista de registros com id, createdAt e updatedAt.

export interface Base {
  id: string;
  createdAt: string;
  updatedAt: string;
}

/** Referência a um arquivo salvo (a imagem/arquivo em si fica no armazenamento de arquivos). */
export interface FileRef {
  id: string;
  name: string;
  type: string;
  size: number;
}

export interface Comment {
  id: string;
  text: string;
  at: string;
}

export interface CheckItem {
  id: string;
  text: string;
  done: boolean;
}

export type Area = 'marketing' | 'social' | 'trade' | 'design' | 'branding' | 'contabil' | 'comercial' | 'pessoal';
export type Prioridade = 'baixa' | 'media' | 'alta' | 'urgente';
export type TaskStatus = 'afazer' | 'fazendo' | 'revisao' | 'feito';

export interface Meta {
  id: string;
  titulo: string;
  atual: number;
  alvo: number;
  unidade: string;
}

export interface Etapa {
  id: string;
  titulo: string;
  prazo?: string;
  feito: boolean;
}

export interface Aprovacao {
  id: string;
  titulo: string;
  responsavel: string;
  status: 'pendente' | 'aprovado' | 'ajustes';
  data?: string;
  observacao: string;
  arquivo?: FileRef;
}

export interface LinkItem {
  id: string;
  titulo: string;
  url: string;
}

export interface Fonte {
  id: string;
  nome: string;
  uso: string; // ex.: títulos, textos
  link: string;
}

export interface Cor {
  id: string;
  hex: string;
  nome: string;
}

export interface Branding {
  paleta: Cor[];
  fontes: Fonte[];
  elementos: FileRef[];
  fotos: FileRef[];
  tomDeVoz: string;
  regras: string;
}

export interface Projeto extends Base {
  nome: string;
  area: Area;
  status: 'planejamento' | 'andamento' | 'pausado' | 'concluido';
  cliente: string;
  inicio?: string;
  prazo?: string;
  descricao: string;
  cor: string;
  metas: Meta[];
  etapas: Etapa[];
  checklist: CheckItem[];
  aprovacoes: Aprovacao[];
  links: LinkItem[];
  anexos: FileRef[];
  comentarios: Comment[];
  branding: Branding;
  arquivado?: boolean;
}

export interface Tarefa extends Base {
  titulo: string;
  descricao: string;
  projetoId?: string;
  area: Area;
  status: TaskStatus;
  prioridade: Prioridade;
  prazo?: string; // yyyy-mm-dd
  hora?: string;
  subtarefas: CheckItem[];
  comentarios: Comment[];
  anexos: FileRef[];
  etiquetas: string[];
  concluidaEm?: string;
}

export interface Evento extends Base {
  titulo: string;
  data: string;
  hora?: string;
  horaFim?: string;
  local: string;
  tipo: 'reuniao' | 'evento' | 'entrega' | 'pessoal' | 'outro';
  notas: string;
}

export type FormatoPost = 'feed' | 'carrossel' | 'reels' | 'story';
export type StatusPost = 'ideia' | 'roteiro' | 'design' | 'aprovacao' | 'agendado' | 'publicado';

export interface Postagem extends Base {
  titulo: string;
  data?: string;
  hora?: string;
  formato: FormatoPost;
  proporcao: '4:5' | '1:1' | '3:4' | '9:16';
  canal: string;
  pilar: string;
  objetivo: string;
  legenda: string;
  cta: string;
  roteiro: string;
  status: StatusPost;
  midias: FileRef[];
  capa?: FileRef; // capa de reels
  projetoId?: string;
  noSimulador: boolean;
  ordemGrade: number;
}

export interface Rotina extends Base {
  titulo: string;
  frequencia: 'diaria' | 'semanal' | 'mensal';
  diasSemana: number[]; // 0=domingo
  diaMes?: number;
  periodo: 'manha' | 'tarde' | 'noite' | 'qualquer';
  area: Area;
  feitos: string[]; // datas yyyy-mm-dd em que foi feita
  ativa: boolean;
}

export interface FocoSemana extends Base {
  semana: string; // yyyy-mm-dd da segunda-feira
  prioridades: CheckItem[];
  notas: string;
}

export type EtapaFunil = 'lead' | 'contato' | 'orcamento' | 'negociacao' | 'fechado' | 'perdido';

export interface Contato extends Base {
  nome: string;
  empresa: string;
  tipo: 'ponto_fixo' | 'evento' | 'consumidor' | 'fornecedor' | 'parceiro' | 'outro';
  telefone: string;
  email: string;
  instagram: string;
  cidade: string;
  etapa: EtapaFunil;
  valorPotencial: number;
  origem: string;
  proximoContato?: string;
  notas: string;
  interacoes: Comment[];
}

export interface ItemOrcamento {
  id: string;
  descricao: string;
  qtd: number;
  unidade: string;
  valorUnit: number;
  custoUnit: number;
}

export interface Orcamento extends Base {
  numero: number;
  titulo: string;
  contatoId?: string;
  clienteNome: string;
  data: string;
  validade: string;
  itens: ItemOrcamento[];
  desconto: number;
  frete: number;
  condicoes: string;
  observacoes: string;
  status: 'rascunho' | 'enviado' | 'aprovado' | 'recusado';
}

export interface Ferramenta extends Base {
  nome: string;
  categoria: string;
  valor: number;
  periodicidade: 'mensal' | 'anual' | 'semanal' | 'unico';
  diaCobranca?: number;
  formaPagamento: string;
  link: string;
  ativa: boolean;
  notas: string;
}

export interface Metrica extends Base {
  canal: string;
  periodo: string; // yyyy-mm
  valores: Record<string, number>;
  notas: string;
}

export interface MetaMetrica extends Base {
  canal: string;
  chave: string;
  alvo: number;
}

export interface Prompt extends Base {
  titulo: string;
  categoria: string;
  texto: string;
  favorito: boolean;
  usos: number;
}

export interface Favorito extends Base {
  titulo: string;
  url: string;
  categoria: string;
  descricao: string;
}

export interface Referencia extends Base {
  titulo: string;
  categoria: string;
  arquivo: FileRef;
  notas: string;
}

export interface Nota extends Base {
  titulo: string;
  texto: string;
  cor: string;
  fixada: boolean;
}

export interface Lancamento extends Base {
  tipo: 'receita' | 'despesa';
  descricao: string;
  categoria: string;
  valor: number;
  data: string; // competência
  vencimento?: string;
  pago: boolean;
  dataPagamento?: string;
  forma: string;
  contatoNome: string;
  comprovante?: FileRef;
  observacao: string;
}

export interface Produto extends Base {
  nome: string;
  unidade: string;
  custo: number;
  preco: number;
}

export type StatusLead = 'novo' | 'contatado' | 'respondeu' | 'cliente' | 'descartado';

export interface Lead extends Base {
  nome: string;
  categoria: string;
  cidade: string;
  endereco: string;
  telefone: string;
  whatsapp: string;
  instagram: string;
  site: string;
  mapsUrl: string;
  fonte: string;
  motivo: string;
  para: 'jk' | 'bru';
  status: StatusLead;
  notas: string;
  capturadoEm: string; // yyyy-mm-dd
  origemId?: string; // id do lead captado pela Claude (evita duplicar)
  contatoId?: string; // quando vira contato no CRM
}

export interface Briefing extends Base {
  titulo: string;
  tipo: 'social' | 'branding' | 'campanha' | 'design' | 'evento' | 'site' | 'uiux' | 'contabil';
  cliente: string;
  projetoId?: string;
  ficticio: boolean;
  status: 'rascunho' | 'aprovado';
  respostas: Record<string, string>;
  extras: CheckItem[];
  anexos: FileRef[];
}

// ---------- Equipe virtual ----------
export type FuncionarioId = 'gerente' | 'comercial' | 'financeiro' | 'marketing' | 'estoque' | 'rotas' | 'administrativo';

export interface ItemEstoque extends Base {
  nome: string;
  tipo: 'chopp' | 'insumo';
  unidade: string;
  qtd: number;
  minimo: number;
  validade?: string; // a menor validade entre os barris
  contadoEm?: string; // vazio = ainda não foi contado
}

/** Barris (e equipamentos) que estão com o cliente. */
export interface BarrilFora extends Base {
  clienteNome: string;
  telefone: string;
  qtd: number;
  descricao: string;
  saiuEm: string;
  voltaEm?: string;
  devolvidoEm?: string;
}

export type TipoServico = 'entrega' | 'recolha' | 'instalacao' | 'assepsia' | 'manutencao' | 'visita';

export interface Servico extends Base {
  tipo: TipoServico;
  clienteNome: string;
  telefone: string;
  endereco: string;
  cidade: string;
  data: string;
  hora?: string;
  detalhes: string;
  responsavel: string;
  barris: number; // quantos barris ficam com o cliente (entrega)
  repetirDias: number; // 0 = não repete (usado na assepsia)
  status: 'agendado' | 'confirmado' | 'feito' | 'cancelado';
  feitoEm?: string;
  orcamentoId?: string;
  barrilId?: string; // recolha ligada a barris na rua
  baixado?: boolean; // já saiu do estoque
}

export interface Documento extends Base {
  nome: string;
  categoria: string;
  vencimento?: string;
  semVencimento: boolean;
  arquivo?: FileRef;
  notas: string;
}

/** O que a pessoa decidiu sobre um aviso da equipe. O aviso fica escondido até a data `ate`. */
export interface DecisaoEquipe extends Base {
  avisoId: string;
  funcionario: FuncionarioId;
  titulo: string;
  decisao: 'feito' | 'adiado' | 'dispensado';
  em: string;
  ate: string;
}

export interface Config {
  id: string;
  nomeUsuaria: string;
  empresa: string;
  tema: 'claro' | 'escuro' | 'auto';
  horasTrabalhoMes: number;
  margemMinima: number; // %
  custoExtraUnidade: number; // R$ por litro (combustível, gás, MEI...)
  taxaMaquininha: number; // %
  limiteMei: number;
  atividadeMei: 'comercio' | 'servicos' | 'ambos';
  ultimoBackup?: string;
  dasPagos: string[]; // yyyy-mm
  checklistContador: Record<string, string[]>; // yyyy-mm -> ids de itens feitos
  metaFaturamentoMes: number; // R$ (0 = sem meta)
  equipeFolga: FuncionarioId[]; // funcionários virtuais desligados
  perfilInsta: { nome: string; usuario: string; bio: string; link: string; foto?: FileRef; seguidores: string; seguindo: string };
}

export interface Collections {
  projetos: Projeto[];
  tarefas: Tarefa[];
  eventos: Evento[];
  postagens: Postagem[];
  rotinas: Rotina[];
  focos: FocoSemana[];
  contatos: Contato[];
  orcamentos: Orcamento[];
  ferramentas: Ferramenta[];
  metricas: Metrica[];
  metasMetricas: MetaMetrica[];
  prompts: Prompt[];
  favoritos: Favorito[];
  referencias: Referencia[];
  notas: Nota[];
  lancamentos: Lancamento[];
  produtos: Produto[];
  leads: Lead[];
  briefings: Briefing[];
  estoque: ItemEstoque[];
  barris: BarrilFora[];
  servicos: Servico[];
  documentos: Documento[];
  decisoesEquipe: DecisaoEquipe[];
}

export type CollectionName = keyof Collections;
export type ItemOf<K extends CollectionName> = Collections[K][number];
