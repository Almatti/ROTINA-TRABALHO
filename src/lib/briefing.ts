// Modelos de briefing (baseados em roteiros usados por agências e freelancers) e gerador de briefings de treino.

export type TipoBriefing = 'social' | 'branding' | 'campanha' | 'design' | 'evento' | 'site';

export type Pergunta = { id: string; texto: string; dica?: string };
export type Secao = { titulo: string; perguntas: Pergunta[] };
export type Modelo = { tipo: TipoBriefing; nome: string; resumo: string; secoes: Secao[] };

const BASE: Secao = {
  titulo: 'Sobre o cliente',
  perguntas: [
    { id: 'empresa', texto: 'Empresa / marca e o que ela faz', dica: 'Em uma ou duas frases, como explicaria para um amigo.' },
    { id: 'contato', texto: 'Quem é o responsável e quem aprova', dica: 'Nome, cargo e WhatsApp. Quem dá a palavra final?' },
    { id: 'historia', texto: 'História e diferenciais', dica: 'Há quanto tempo existe, o que faz melhor que os concorrentes.' },
  ],
};

const FECHAMENTO: Secao = {
  titulo: 'Prazo, verba e aprovação',
  perguntas: [
    { id: 'prazo', texto: 'Prazo final e datas importantes', dica: 'Quando precisa estar pronto? Tem lançamento ou evento?' },
    { id: 'verba', texto: 'Verba disponível', dica: 'Faixa de valor para o trabalho e, se tiver, para anúncios.' },
    { id: 'aprovacao', texto: 'Como será a aprovação', dica: 'Quantas rodadas de ajuste? Por onde enviar (WhatsApp, e-mail)?' },
    { id: 'sucesso', texto: 'Como saberemos que deu certo', dica: 'Meta com número: vendas, seguidores, orçamentos, presença no evento.' },
  ],
};

export const MODELOS: Modelo[] = [
  {
    tipo: 'social',
    nome: 'Social media',
    resumo: 'Para gestão de redes sociais: perfil, público, frequência e tom de voz.',
    secoes: [
      BASE,
      {
        titulo: 'Objetivo e público',
        perguntas: [
          { id: 'objetivo', texto: 'Objetivo principal nas redes', dica: 'Vender, ser lembrada, atrair clientes para a loja, gerar orçamentos?' },
          { id: 'publico', texto: 'Público-alvo', dica: 'Idade, cidade, o que gosta, o que faz essa pessoa comprar.' },
          { id: 'dores', texto: 'Dores e desejos do público', dica: 'Que problema o cliente resolve com a marca?' },
        ],
      },
      {
        titulo: 'Situação atual',
        perguntas: [
          { id: 'redes', texto: 'Redes que usa e links', dica: 'Instagram, Facebook, TikTok, Google. Quantos seguidores hoje?' },
          { id: 'funciona', texto: 'O que já funcionou e o que não funcionou', dica: 'Posts que tiveram mais resposta, o que não deu certo.' },
          { id: 'concorrentes', texto: 'Concorrentes e referências', dica: '2 ou 3 perfis concorrentes e perfis que admira (de qualquer área).' },
        ],
      },
      {
        titulo: 'Conteúdo',
        perguntas: [
          { id: 'tom', texto: 'Tom de voz', dica: 'Divertido, sério, próximo, técnico? Palavras que usa e que evita.' },
          { id: 'frequencia', texto: 'Frequência e formatos', dica: 'Quantos posts, stories e reels por semana.' },
          { id: 'materiais', texto: 'Materiais disponíveis', dica: 'Logo, fotos, vídeos, manual de marca. Quem grava os vídeos?' },
          { id: 'restricoes', texto: 'O que não pode', dica: 'Assuntos proibidos, regras do setor, promessas que não pode fazer.' },
        ],
      },
      FECHAMENTO,
    ],
  },
  {
    tipo: 'branding',
    nome: 'Branding e identidade visual',
    resumo: 'Para criar ou renovar marca: personalidade, valores, referências e aplicações.',
    secoes: [
      BASE,
      {
        titulo: 'Essência da marca',
        perguntas: [
          { id: 'missao', texto: 'Propósito, missão e valores', dica: 'Por que a marca existe além de ganhar dinheiro?' },
          { id: 'personalidade', texto: 'Se a marca fosse uma pessoa, como seria?', dica: 'Três a cinco adjetivos. Ex.: alegre, confiável, regional.' },
          { id: 'percepcao', texto: 'Como quer ser percebida', dica: 'E como acha que é vista hoje?' },
        ],
      },
      {
        titulo: 'Mercado',
        perguntas: [
          { id: 'publico', texto: 'Público-alvo', dica: 'Quem compra e quem influencia a compra.' },
          { id: 'concorrentes', texto: 'Concorrentes diretos', dica: 'Nomes e o que acha das marcas deles.' },
          { id: 'diferencial', texto: 'Diferencial competitivo', dica: 'Por que escolher essa marca e não outra?' },
        ],
      },
      {
        titulo: 'Direção visual',
        perguntas: [
          { id: 'referencias', texto: 'Referências visuais que gosta', dica: 'Marcas, cores, estilos. Peça prints ou links.' },
          { id: 'naogosta', texto: 'O que não gosta de jeito nenhum', dica: 'Cores, estilos ou símbolos a evitar.' },
          { id: 'cores', texto: 'Cores e fontes desejadas ou obrigatórias', dica: 'Tem alguma cor que já é da marca?' },
          { id: 'aplicacoes', texto: 'Onde a marca será aplicada', dica: 'Redes, fachada, uniforme, embalagem, veículo, copos, barril.' },
          { id: 'entregaveis', texto: 'Entregáveis', dica: 'Logo e variações, paleta, tipografia, manual, papelaria, templates.' },
        ],
      },
      FECHAMENTO,
    ],
  },
  {
    tipo: 'campanha',
    nome: 'Campanha de marketing',
    resumo: 'Para uma ação com começo e fim: lançamento, data comemorativa, promoção.',
    secoes: [
      BASE,
      {
        titulo: 'A campanha',
        perguntas: [
          { id: 'contexto', texto: 'Contexto: por que fazer agora?', dica: 'Data, lançamento, queda nas vendas, concorrente novo.' },
          { id: 'objetivo', texto: 'Objetivo e meta', dica: 'Ex.: vender 500 litros no fim de semana do Carnaval.' },
          { id: 'publico', texto: 'Público da campanha', dica: 'Quem queremos atingir desta vez?' },
          { id: 'mensagem', texto: 'Mensagem principal', dica: 'A uma coisa que a pessoa deve lembrar.' },
          { id: 'oferta', texto: 'Oferta ou chamada para ação', dica: 'Promoção, cupom, brinde, "peça pelo WhatsApp".' },
        ],
      },
      {
        titulo: 'Execução',
        perguntas: [
          { id: 'canais', texto: 'Canais', dica: 'Instagram, anúncios, WhatsApp, panfleto, rádio, ponto de venda.' },
          { id: 'pecas', texto: 'Peças necessárias', dica: 'Lista com formato: feed, story, reels, banner, cartaz.' },
          { id: 'periodo', texto: 'Período da campanha', dica: 'Data de início, pico e fim.' },
        ],
      },
      FECHAMENTO,
    ],
  },
  {
    tipo: 'design',
    nome: 'Peça de design',
    resumo: 'Para uma arte pontual: post, cardápio, banner, panfleto, embalagem.',
    secoes: [
      {
        titulo: 'A peça',
        perguntas: [
          { id: 'empresa', texto: 'Cliente / marca' },
          { id: 'peca', texto: 'Que peça é e para que serve', dica: 'Ex.: cardápio de bebidas para o balcão.' },
          { id: 'formato', texto: 'Formato e medidas', dica: 'Tamanho em cm ou pixels, impresso ou digital, frente e verso.' },
          { id: 'textos', texto: 'Textos que vão na peça', dica: 'Peça o texto final pronto, com preços e contatos conferidos.' },
          { id: 'imagens', texto: 'Imagens e logo', dica: 'O cliente envia ou é preciso produzir/comprar?' },
          { id: 'referencias', texto: 'Referências e estilo', dica: 'Exemplos do que gosta e do que não gosta.' },
          { id: 'impressao', texto: 'Onde será impresso / publicado', dica: 'Gráfica, acabamento, quantidade, prazo da gráfica.' },
        ],
      },
      FECHAMENTO,
    ],
  },
  {
    tipo: 'evento',
    nome: 'Evento e trade',
    resumo: 'Para festas, feiras, ativações e materiais de ponto de venda.',
    secoes: [
      BASE,
      {
        titulo: 'O evento',
        perguntas: [
          { id: 'tipoevento', texto: 'Tipo de evento', dica: 'Casamento, aniversário, corporativo, feira, show, ativação no bar.' },
          { id: 'data', texto: 'Data, horário e duração' },
          { id: 'local', texto: 'Local e estrutura', dica: 'Endereço, tomada, sombra, espaço para equipamentos, acesso para entrega.' },
          { id: 'convidados', texto: 'Número de pessoas e perfil', dica: 'Quantos adultos bebem? Base para calcular litros.' },
          { id: 'bebidas', texto: 'Bebidas e quantidades', dica: 'Tipos de chopp, litros estimados, outras bebidas.' },
          { id: 'materiais', texto: 'Materiais de marca no local', dica: 'Banner, copos, cardápio, decoração, brindes.' },
          { id: 'responsavel', texto: 'Responsável no dia', dica: 'Quem recebe a entrega e acerta o pagamento.' },
        ],
      },
      FECHAMENTO,
    ],
  },
  {
    tipo: 'site',
    nome: 'Site ou página',
    resumo: 'Para site, página de links ou landing page.',
    secoes: [
      BASE,
      {
        titulo: 'O site',
        perguntas: [
          { id: 'objetivo', texto: 'Objetivo do site', dica: 'Gerar contatos no WhatsApp, mostrar cardápio, vender online.' },
          { id: 'publico', texto: 'Quem vai visitar' },
          { id: 'paginas', texto: 'Páginas e seções', dica: 'Início, sobre, produtos, contato, perguntas frequentes.' },
          { id: 'conteudo', texto: 'Conteúdo disponível', dica: 'Textos, fotos, vídeos, depoimentos. Quem escreve os textos?' },
          { id: 'referencias', texto: 'Sites de referência' },
          { id: 'dominio', texto: 'Domínio e hospedagem', dica: 'Já tem endereço (.com.br)? Quem paga a hospedagem?' },
        ],
      },
      FECHAMENTO,
    ],
  },
];

export const TIPOS_BRIEFING: Record<TipoBriefing, string> = Object.fromEntries(MODELOS.map((m) => [m.tipo, m.nome])) as Record<TipoBriefing, string>;
export const modeloDe = (t: TipoBriefing) => MODELOS.find((m) => m.tipo === t) ?? MODELOS[0];

// ---------- Gerador de briefings de treino (tudo inventado) ----------

const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];

const NEGOCIOS = [
  { nome: 'Empório Grão Dourado', seg: 'empório de cafés especiais', pub: 'adultos de 25 a 45 anos que trabalham perto do centro' },
  { nome: 'Bella Unha Studio', seg: 'esmalteria e estúdio de beleza', pub: 'mulheres de 20 a 40 anos do bairro' },
  { nome: 'Pet Amigo Banho & Tosa', seg: 'pet shop de bairro', pub: 'tutores de cães pequenos, famílias com filhos' },
  { nome: 'Sabor da Roça Marmitas', seg: 'marmitaria caseira com entrega', pub: 'trabalhadores do comércio e escritórios' },
  { nome: 'Forma Viva Academia', seg: 'academia de bairro', pub: 'jovens de 18 a 35 anos que querem começar a treinar' },
  { nome: 'Doce Encanto Confeitaria', seg: 'confeitaria de bolos e doces para festas', pub: 'mães organizando aniversário dos filhos' },
  { nome: 'Rancho Ipê Eventos', seg: 'chácara para festas e casamentos', pub: 'noivos e famílias da região' },
  { nome: 'Oficina do Zé Auto Center', seg: 'mecânica e auto center', pub: 'motoristas de 30 a 60 anos' },
  { nome: 'Verde Vida Hortifruti', seg: 'hortifruti com delivery', pub: 'famílias que buscam alimentação saudável' },
  { nome: 'Burguer do Bairro', seg: 'hamburgueria artesanal', pub: 'jovens e casais que pedem delivery no fim de semana' },
  { nome: 'Clínica Sorriso Leve', seg: 'clínica odontológica', pub: 'adultos com medo de dentista' },
  { nome: 'Ateliê Linha & Laço', seg: 'ateliê de costura e ajustes', pub: 'mulheres que querem roupa sob medida' },
  { nome: 'Boteco Prosa Boa', seg: 'bar com petiscos e música ao vivo', pub: 'amigos de 25 a 45 anos no happy hour' },
  { nome: 'Floricultura Jardim Secreto', seg: 'floricultura com entregas', pub: 'pessoas presenteando em datas especiais' },
  { nome: 'Lava Rápido Brilho Total', seg: 'lava-rápido e estética automotiva', pub: 'donos de carro que valorizam cuidado' },
];

const PROBLEMAS = [
  'as vendas caíram nos últimos três meses',
  'o perfil no Instagram está parado há meses',
  'vai abrir uma segunda unidade e ninguém conhece ainda',
  'o concorrente novo está roubando clientes',
  'a marca parece amadora e não passa confiança',
  'muita gente pergunta preço no WhatsApp e não fecha',
  'quer aumentar o ticket médio com combos',
  'precisa lotar a agenda nos dias de semana',
  'vai lançar um produto novo no mês que vem',
  'nunca fez anúncio e quer começar com pouco dinheiro',
];

const DEMANDAS: { tipo: TipoBriefing; texto: string; entregas: string[] }[] = [
  { tipo: 'social', texto: 'gestão do Instagram por 3 meses', entregas: ['Planejamento mensal', '12 posts por mês', 'Stories 3x por semana', 'Relatório mensal'] },
  { tipo: 'branding', texto: 'nova identidade visual', entregas: ['Logo e variações', 'Paleta de cores', 'Tipografia', 'Mini manual de marca'] },
  { tipo: 'campanha', texto: 'campanha para uma data comemorativa', entregas: ['Conceito da campanha', '4 posts', '6 stories', '1 reels', 'Arte para anúncio'] },
  { tipo: 'design', texto: 'cardápio novo e materiais impressos', entregas: ['Cardápio frente e verso', 'Cartaz A3', 'Cartão de visita'] },
  { tipo: 'evento', texto: 'divulgação e materiais para um evento', entregas: ['Arte de convite', 'Banner do evento', 'Posts de contagem regressiva'] },
  { tipo: 'site', texto: 'uma página de links e catálogo online', entregas: ['Página com links', 'Catálogo com fotos', 'Botão de WhatsApp'] },
];

const NOMES = ['Carla', 'Marcos', 'Juliana', 'Rafael', 'Patrícia', 'Diego', 'Fernanda', 'Lucas', 'Aline', 'Thiago', 'Renata', 'Bruno'];
const TONS = ['divertido e próximo', 'elegante e acolhedor', 'direto e confiável', 'jovem e cheio de energia', 'simples e familiar'];
const CANAIS = ['Instagram', 'WhatsApp', 'Instagram e Google', 'Instagram e panfletos no bairro', 'Instagram, TikTok e WhatsApp'];

export type BriefingTreino = {
  cliente: string;
  segmento: string;
  responsavel: string;
  tipo: TipoBriefing;
  demanda: string;
  problema: string;
  objetivo: string;
  publico: string;
  tom: string;
  canais: string;
  entregas: string[];
  verba: number;
  prazoDias: number;
  dificuldade: 'Fácil' | 'Médio' | 'Desafiador';
  mensagemCliente: string;
};

export function gerarBriefingTreino(): BriefingTreino {
  const n = pick(NEGOCIOS);
  const d = pick(DEMANDAS);
  const prob = pick(PROBLEMAS);
  const resp = pick(NOMES);
  const verba = pick([400, 600, 800, 1200, 1500, 2000, 2500, 3500]);
  const prazoDias = pick([5, 7, 10, 15, 20, 30]);
  const dificuldade = verba < 800 && prazoDias < 10 ? 'Desafiador' : verba >= 2000 ? 'Fácil' : 'Médio';
  const objetivo = pick([
    `aumentar em 20% os clientes em 2 meses`,
    `receber 30 pedidos de orçamento por mês`,
    `chegar a 1.000 seguidores reais da cidade`,
    `vender mais nos dias de semana`,
    `ser reconhecido como referência no bairro`,
  ]);
  return {
    cliente: n.nome,
    segmento: n.seg,
    responsavel: resp,
    tipo: d.tipo,
    demanda: d.texto,
    problema: prob,
    objetivo,
    publico: n.pub,
    tom: pick(TONS),
    canais: pick(CANAIS),
    entregas: d.entregas,
    verba,
    prazoDias,
    dificuldade,
    mensagemCliente: `Oi! Aqui é ${resp}, do ${n.nome}. Estou precisando de ${d.texto}, porque ${prob}. Meu objetivo é ${objetivo}. Consegue me mandar uma proposta?`,
  };
}

/** Converte um briefing de treino nas respostas do modelo correspondente. */
export function respostasDoTreino(b: BriefingTreino, brl: (n: number) => string): Record<string, string> {
  return {
    empresa: `${b.cliente}: ${b.segmento}.`,
    contato: `${b.responsavel} (responsável e quem aprova).`,
    contexto: `Problema: ${b.problema}.`,
    funciona: `Problema atual: ${b.problema}.`,
    objetivo: b.objetivo,
    publico: b.publico,
    tom: b.tom,
    personalidade: b.tom,
    canais: b.canais,
    redes: b.canais,
    entregaveis: b.entregas.join(', '),
    pecas: b.entregas.join(', '),
    paginas: b.entregas.join(', '),
    peca: b.demanda,
    prazo: `${b.prazoDias} dias`,
    verba: brl(b.verba),
    sucesso: b.objetivo,
  };
}
