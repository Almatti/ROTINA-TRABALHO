import type { Area, EtapaFunil, FormatoPost, Prioridade, StatusPost, TaskStatus, TipoServico } from '../data/types';

export const AREAS: Record<Area, { label: string; cor: string }> = {
  marketing: { label: 'Marketing', cor: '#6c4fd8' },
  social: { label: 'Social media', cor: '#d9558f' },
  trade: { label: 'Trade', cor: '#c77d22' },
  design: { label: 'Design', cor: '#9b6bff' },
  branding: { label: 'Branding', cor: '#4f7be0' },
  comercial: { label: 'Comercial', cor: '#2f9e6e' },
  contabil: { label: 'Contábil', cor: '#7a6a58' },
  pessoal: { label: 'Pessoal', cor: '#8c86a3' },
};

export const PRIORIDADES: Record<Prioridade, { label: string; cor: string }> = {
  baixa: { label: 'Baixa', cor: '#8a8f98' },
  media: { label: 'Média', cor: '#3b6fb6' },
  alta: { label: 'Alta', cor: '#c77d22' },
  urgente: { label: 'Urgente', cor: '#c23b3b' },
};

export const TASK_STATUS: Record<TaskStatus, string> = {
  afazer: 'A fazer',
  fazendo: 'Fazendo',
  revisao: 'Em revisão',
  feito: 'Feito',
};

export const FORMATOS: Record<FormatoPost, string> = {
  feed: 'Post (feed)',
  carrossel: 'Carrossel',
  reels: 'Reels',
  story: 'Story',
};

export const STATUS_POST: Record<StatusPost, { label: string; cor: string }> = {
  ideia: { label: 'Ideia', cor: '#8a8f98' },
  roteiro: { label: 'Roteiro/legenda', cor: '#3b6fb6' },
  design: { label: 'Em design', cor: '#6b5bc4' },
  aprovacao: { label: 'Aguardando aprovação', cor: '#c77d22' },
  agendado: { label: 'Agendado', cor: '#2f7d6d' },
  publicado: { label: 'Publicado', cor: '#4d8a2f' },
};

export const FUNIL: Record<EtapaFunil, { label: string; cor: string }> = {
  lead: { label: 'Novo contato', cor: '#8a8f98' },
  contato: { label: 'Em conversa', cor: '#3b6fb6' },
  orcamento: { label: 'Orçamento enviado', cor: '#6b5bc4' },
  negociacao: { label: 'Negociando', cor: '#c77d22' },
  fechado: { label: 'Fechado', cor: '#4d8a2f' },
  perdido: { label: 'Perdido', cor: '#c23b3b' },
};

export const TIPOS_CONTATO = {
  ponto_fixo: 'Ponto fixo / bar',
  evento: 'Evento',
  consumidor: 'Consumidor',
  fornecedor: 'Fornecedor',
  parceiro: 'Parceiro',
  outro: 'Outro',
} as const;

export const CATEGORIAS_RECEITA = ['Venda de chopp', 'Eventos', 'Serviço técnico', 'Serviços de marketing/design', 'Outras receitas'];

/** Categorias de despesa e em qual linha da DRE cada uma entra. */
export const CATEGORIAS_DESPESA: Record<string, 'cmv' | 'imposto' | 'operacional' | 'financeira' | 'investimento' | 'retirada'> = {
  'Compra de chopp (fornecedor)': 'cmv',
  'Insumos (gás, copos, gelo)': 'cmv',
  'Combustível / frete': 'operacional',
  'Ferramentas e assinaturas': 'operacional',
  'Marketing e anúncios': 'operacional',
  'Manutenção de equipamentos': 'operacional',
  'Aluguel / água / luz / internet': 'operacional',
  'Salários e ajudantes': 'operacional',
  'Contador / taxas': 'operacional',
  'DAS / impostos': 'imposto',
  'Taxas de cartão / bancárias': 'financeira',
  'Juros e multas': 'financeira',
  'Compra de equipamentos': 'investimento',
  'Retirada / pró-labore': 'retirada',
  'Outras despesas': 'operacional',
};

export const FORMAS_PAGAMENTO = ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência'];

export const CANAIS_METRICA: Record<string, { label: string; campos: { chave: string; label: string }[] }> = {
  instagram: {
    label: 'Instagram',
    campos: [
      { chave: 'seguidores', label: 'Seguidores' },
      { chave: 'alcance', label: 'Contas alcançadas' },
      { chave: 'visualizacoes', label: 'Visualizações' },
      { chave: 'interacoes', label: 'Interações' },
      { chave: 'salvamentos', label: 'Salvamentos' },
      { chave: 'compartilhamentos', label: 'Compartilhamentos' },
      { chave: 'visitasPerfil', label: 'Visitas ao perfil' },
      { chave: 'cliquesLink', label: 'Cliques no link/WhatsApp' },
      { chave: 'posts', label: 'Publicações no mês' },
    ],
  },
  google: {
    label: 'Perfil no Google',
    campos: [
      { chave: 'visualizacoes', label: 'Visualizações do perfil' },
      { chave: 'buscas', label: 'Buscas' },
      { chave: 'ligacoes', label: 'Ligações' },
      { chave: 'rotas', label: 'Pedidos de rota' },
      { chave: 'cliquesSite', label: 'Cliques no site' },
      { chave: 'avaliacoes', label: 'Total de avaliações' },
      { chave: 'nota', label: 'Nota média' },
    ],
  },
  whatsapp: {
    label: 'WhatsApp / vendas',
    campos: [
      { chave: 'conversas', label: 'Conversas novas' },
      { chave: 'orcamentos', label: 'Orçamentos enviados' },
      { chave: 'vendas', label: 'Vendas fechadas' },
      { chave: 'faturamento', label: 'Faturamento (R$)' },
      { chave: 'litros', label: 'Litros vendidos' },
      { chave: 'clientesNovos', label: 'Clientes novos' },
      { chave: 'recompra', label: 'Clientes que voltaram' },
    ],
  },
  anuncios: {
    label: 'Anúncios',
    campos: [
      { chave: 'investimento', label: 'Investimento (R$)' },
      { chave: 'alcance', label: 'Alcance' },
      { chave: 'cliques', label: 'Cliques' },
      { chave: 'conversas', label: 'Conversas iniciadas' },
      { chave: 'resultados', label: 'Resultados' },
    ],
  },
};

export const CHECKLIST_CONTADOR = [
  { id: 'extratos', texto: 'Baixar extratos de todas as contas (banco e Pix)' },
  { id: 'lancar', texto: 'Lançar todas as receitas e despesas do mês aqui no sistema' },
  { id: 'notas', texto: 'Conferir notas fiscais emitidas e recebidas' },
  { id: 'comprovantes', texto: 'Anexar comprovantes das despesas' },
  { id: 'das', texto: 'Pagar o DAS (vence dia 20)' },
  { id: 'conciliar', texto: 'Conferir se o saldo do sistema bate com o banco' },
  { id: 'receber', texto: 'Cobrar quem está devendo (contas a receber)' },
  { id: 'relatorio', texto: 'Registrar faturamento no relatório mensal de receitas brutas do MEI' },
  { id: 'backup', texto: 'Fazer backup do sistema (Configurações)' },
];

export const PILARES_PADRAO = ['Produto', 'Bastidores', 'Eventos', 'Educativo', 'Prova social', 'Oferta', 'Datas comemorativas'];

export const TIPOS_SERVICO: Record<TipoServico, string> = {
  entrega: 'Entrega',
  recolha: 'Recolher barris',
  instalacao: 'Instalação',
  assepsia: 'Assepsia (limpeza)',
  manutencao: 'Manutenção',
  visita: 'Visita',
};

export const CATEGORIAS_DOCUMENTO = ['Empresa', 'Licenças', 'Veículo', 'Contratos', 'Fiscal', 'Seguro', 'Outros'];

/** Link para o cliente avaliar a JK no Google. */
export const LINK_AVALIACAO = 'https://g.page/r/CaD92qTla_VkEAI/review';
