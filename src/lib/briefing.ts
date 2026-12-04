// Modelos de briefing (baseados em roteiros usados por agências e freelancers) e gerador de briefings de treino.

export type TipoBriefing = 'social' | 'branding' | 'campanha' | 'design' | 'evento' | 'site' | 'uiux' | 'contabil';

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
  {
    tipo: 'uiux',
    nome: 'UI/UX (app ou sistema)',
    resumo: 'Para telas de app, sistema ou site: usuários, problemas, jornada e funcionalidades.',
    secoes: [
      BASE,
      {
        titulo: 'Usuários e problema',
        perguntas: [
          { id: 'objetivo', texto: 'Objetivo do produto', dica: 'O que a pessoa precisa conseguir fazer usando as telas?' },
          { id: 'publico', texto: 'Quem são os usuários', dica: 'Idade, familiaridade com tecnologia, celular ou computador.' },
          { id: 'dores', texto: 'Problemas de hoje', dica: 'Onde as pessoas travam, desistem ou reclamam?' },
          { id: 'jornada', texto: 'Jornada principal', dica: 'Passo a passo da tarefa mais importante, do começo ao fim.' },
        ],
      },
      {
        titulo: 'Escopo',
        perguntas: [
          { id: 'funcionalidades', texto: 'Funcionalidades e telas', dica: 'Liste as telas obrigatórias e as que podem ficar para depois.' },
          { id: 'plataformas', texto: 'Plataformas', dica: 'App Android/iOS, site responsivo, sistema web.' },
          { id: 'referencias', texto: 'Referências e concorrentes', dica: 'Apps que o cliente usa e gosta, e o que gosta neles.' },
          { id: 'marca', texto: 'Marca e design system', dica: 'Já tem cores, fontes, componentes? Precisa criar?' },
          { id: 'entregaveis', texto: 'Entregáveis', dica: 'Wireframes, protótipo navegável no Figma, layout final, guia para o programador.' },
        ],
      },
      FECHAMENTO,
    ],
  },
  {
    tipo: 'contabil',
    nome: 'Contabilidade e finanças',
    resumo: 'Para organizar finanças, impostos e documentos de um pequeno negócio.',
    secoes: [
      BASE,
      {
        titulo: 'Situação da empresa',
        perguntas: [
          { id: 'regime', texto: 'Tipo de empresa e regime', dica: 'MEI, ME no Simples Nacional, Lucro Presumido? CNPJ e atividade.' },
          { id: 'faturamento', texto: 'Faturamento médio por mês', dica: 'Compare com o limite do regime (MEI: R$ 81 mil por ano).' },
          { id: 'controles', texto: 'Como controla o dinheiro hoje', dica: 'Caderno, planilha, sistema, só o extrato do banco?' },
          { id: 'contas', texto: 'Contas bancárias e meios de recebimento', dica: 'Conta PJ separada da pessoal? Pix, cartão, dinheiro?' },
          { id: 'notas', texto: 'Notas fiscais', dica: 'Emite nota? Quantas por mês? Recebe notas dos fornecedores?' },
          { id: 'funcionarios', texto: 'Funcionários e pró-labore', dica: 'Tem empregado registrado, ajudantes, retirada dos sócios?' },
        ],
      },
      {
        titulo: 'O que precisa',
        perguntas: [
          { id: 'objetivo', texto: 'Objetivo principal', dica: 'Pagar impostos em dia, saber o lucro, sair do MEI, pedir empréstimo.' },
          { id: 'pendencias', texto: 'Pendências e atrasos', dica: 'DAS atrasado, declaração anual, dívidas, multas.' },
          { id: 'entregaveis', texto: 'Entregáveis', dica: 'Planilha de fluxo de caixa, DRE mensal, calendário de impostos, relatório.' },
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

export type AreaTreino = 'marketing' | 'social' | 'design' | 'branding' | 'uiux' | 'contabil' | 'trade' | 'web';

type Demanda = { tipo: TipoBriefing; texto: string; entregas: string[]; problemas: string[]; objetivos: string[] };

export const AREAS_TREINO: Record<AreaTreino, { label: string; demandas: Demanda[] }> = {
  marketing: {
    label: 'Marketing',
    demandas: [
      { tipo: 'campanha', texto: 'uma campanha para o Dia das Mães', entregas: ['Conceito da campanha', '4 posts', '6 stories', '1 reels', 'Arte para anúncio'], problemas: ['as vendas caíram nos últimos três meses', 'o concorrente novo está roubando clientes'], objetivos: ['vender 30% a mais na semana da data', 'receber 50 pedidos pelo WhatsApp'] },
      { tipo: 'campanha', texto: 'um plano para lançar um produto novo', entregas: ['Plano de lançamento', 'Calendário de 3 semanas', 'Textos para anúncios', 'Peças de divulgação'], problemas: ['vai lançar um produto novo no mês que vem', 'ninguém conhece a novidade ainda'], objetivos: ['vender 100 unidades no primeiro mês', 'ter 300 pessoas na lista de espera'] },
      { tipo: 'campanha', texto: 'começar a anunciar no Instagram', entregas: ['Público do anúncio', '3 criativos', 'Textos dos anúncios', 'Relatório depois de 30 dias'], problemas: ['nunca fez anúncio e quer começar com pouco dinheiro', 'muita gente pergunta preço no WhatsApp e não fecha'], objetivos: ['receber 30 conversas por mês pelo anúncio', 'pagar menos de R$ 5 por conversa'] },
    ],
  },
  social: {
    label: 'Social media',
    demandas: [
      { tipo: 'social', texto: 'gestão do Instagram por 3 meses', entregas: ['Planejamento mensal', '12 posts por mês', 'Stories 3x por semana', 'Relatório mensal'], problemas: ['o perfil no Instagram está parado há meses', 'posta sem frequência e ninguém interage'], objetivos: ['chegar a 1.000 seguidores reais da cidade', 'receber 20 mensagens por semana pelo Instagram'] },
      { tipo: 'social', texto: 'um calendário de conteúdo de 30 dias', entregas: ['Pilares de conteúdo', 'Calendário com 30 ideias', 'Legendas prontas', '5 roteiros de reels'], problemas: ['nunca sabe o que postar', 'o feed não tem identidade'], objetivos: ['postar 4 vezes por semana sem travar', 'dobrar o alcance em 2 meses'] },
      { tipo: 'social', texto: 'reels para mostrar os bastidores', entregas: ['8 roteiros de reels', 'Lista de cenas para gravar', 'Capas dos reels', 'Legendas'], problemas: ['os vídeos têm pouca visualização', 'tem vergonha de aparecer nos vídeos'], objetivos: ['passar de 2 mil visualizações por reels', 'ganhar 200 seguidores no mês'] },
    ],
  },
  design: {
    label: 'Design',
    demandas: [
      { tipo: 'design', texto: 'cardápio novo e materiais impressos', entregas: ['Cardápio frente e verso', 'Cartaz A3', 'Cartão de visita'], problemas: ['o cardápio está velho e difícil de ler', 'os clientes não entendem os combos'], objetivos: ['aumentar o ticket médio com combos', 'deixar o balcão com cara profissional'] },
      { tipo: 'design', texto: 'templates para as redes sociais', entregas: ['5 templates de post', '3 templates de story', 'Capa de destaques'], problemas: ['cada post tem uma cara diferente', 'demora muito para fazer cada arte'], objetivos: ['criar um post em 10 minutos', 'ter um feed com identidade'] },
      { tipo: 'design', texto: 'embalagem e etiqueta de um produto', entregas: ['Rótulo frontal', 'Etiqueta com informações', 'Mockup da embalagem'], problemas: ['o produto parece caseiro na prateleira', 'vai começar a vender em mercados'], objetivos: ['entrar em 3 mercados da cidade', 'cobrar 15% a mais pelo produto'] },
    ],
  },
  branding: {
    label: 'Branding',
    demandas: [
      { tipo: 'branding', texto: 'nova identidade visual', entregas: ['Logo e variações', 'Paleta de cores', 'Tipografia', 'Mini manual de marca'], problemas: ['a marca parece amadora e não passa confiança', 'o logo não funciona em tamanho pequeno'], objetivos: ['ser reconhecido como referência no bairro', 'poder cobrar mais caro'] },
      { tipo: 'branding', texto: 'nome e marca para um negócio novo', entregas: ['3 sugestões de nome', 'Logo', 'Paleta e fontes', 'Aplicações em fachada e redes'], problemas: ['vai abrir em 2 meses e ainda não tem nome', 'o nome escolhido já existe na cidade'], objetivos: ['abrir com marca pronta e registrada', 'ser lembrado na primeira visita'] },
    ],
  },
  uiux: {
    label: 'UI/UX',
    demandas: [
      { tipo: 'uiux', texto: 'telas de um app de agendamento', entregas: ['Mapa da jornada', 'Wireframes', 'Protótipo no Figma', 'Layout final de 8 telas'], problemas: ['os clientes marcam horário só por WhatsApp e se perdem', 'muita gente falta sem avisar'], objetivos: ['50% dos agendamentos pelo app em 3 meses', 'reduzir faltas pela metade'] },
      { tipo: 'uiux', texto: 'melhorar o site de pedidos online', entregas: ['Análise do site atual', 'Novo fluxo de compra', 'Protótipo navegável', 'Guia para o programador'], problemas: ['muita gente coloca no carrinho e desiste', 'o site é difícil de usar no celular'], objetivos: ['aumentar as vendas online em 25%', 'pedido feito em menos de 2 minutos'] },
      { tipo: 'uiux', texto: 'um painel simples para controlar pedidos', entregas: ['Entrevista com a equipe', 'Wireframes', 'Protótipo no Figma', 'Componentes básicos'], problemas: ['os pedidos ficam espalhados em papel e WhatsApp', 'a equipe esquece entregas'], objetivos: ['nenhum pedido esquecido', 'ver o dia inteiro em uma tela só'] },
    ],
  },
  contabil: {
    label: 'Contabilidade',
    demandas: [
      { tipo: 'contabil', texto: 'organizar as finanças do negócio', entregas: ['Planilha de entradas e saídas', 'Separação conta PJ e pessoal', 'Resumo mensal de lucro'], problemas: ['mistura o dinheiro da casa com o do negócio', 'não sabe se está tendo lucro'], objetivos: ['saber o lucro de cada mês', 'definir um pró-labore fixo'] },
      { tipo: 'contabil', texto: 'conferir se ainda cabe no MEI', entregas: ['Levantamento do faturamento do ano', 'Comparação com o limite', 'Plano para mudar de regime'], problemas: ['faturou muito este ano e tem medo de passar do limite', 'não emite nota de todas as vendas'], objetivos: ['evitar multa e imposto atrasado', 'virar ME sem susto'] },
      { tipo: 'contabil', texto: 'um calendário de impostos e obrigações', entregas: ['Calendário anual', 'Lista de documentos por mês', 'Lembretes do DAS e da declaração'], problemas: ['já pagou DAS com multa duas vezes', 'esqueceu a declaração anual'], objetivos: ['nenhum imposto atrasado no ano', 'fechar o mês em uma hora'] },
    ],
  },
  trade: {
    label: 'Trade e eventos',
    demandas: [
      { tipo: 'evento', texto: 'divulgação e materiais para um evento', entregas: ['Arte de convite', 'Banner do evento', 'Posts de contagem regressiva'], problemas: ['o último evento teve pouco público', 'divulgou em cima da hora'], objetivos: ['vender 200 ingressos', 'lotar o espaço no sábado'] },
      { tipo: 'evento', texto: 'material de ponto de venda para bares parceiros', entregas: ['Display de balcão', 'Adesivo de geladeira', 'Cardápio de mesa', 'Wobbler'], problemas: ['o produto fica escondido no bar', 'o cliente não sabe que o bar vende a marca'], objetivos: ['vender 20% mais nos bares parceiros', 'estar em 10 bares até o fim do ano'] },
    ],
  },
  web: {
    label: 'Site e web',
    demandas: [
      { tipo: 'site', texto: 'uma página de links e catálogo online', entregas: ['Página com links', 'Catálogo com fotos', 'Botão de WhatsApp'], problemas: ['manda foto por foto no WhatsApp', 'o link da bio é bagunçado'], objetivos: ['receber pedidos já com o produto escolhido', 'dobrar os cliques do link da bio'] },
      { tipo: 'site', texto: 'um site institucional simples', entregas: ['Site de 4 páginas', 'Textos com palavras de busca', 'Perfil no Google ligado ao site'], problemas: ['ninguém acha a empresa no Google', 'clientes grandes pedem site'], objetivos: ['aparecer no Google da cidade', 'receber 10 contatos por mês pelo site'] },
    ],
  },
};

const NOMES = ['Carla', 'Marcos', 'Juliana', 'Rafael', 'Patrícia', 'Diego', 'Fernanda', 'Lucas', 'Aline', 'Thiago', 'Renata', 'Bruno'];
const TONS = ['divertido e próximo', 'elegante e acolhedor', 'direto e confiável', 'jovem e cheio de energia', 'simples e familiar'];
const CANAIS = ['Instagram', 'WhatsApp', 'Instagram e Google', 'Instagram e panfletos no bairro', 'Instagram, TikTok e WhatsApp'];

export type BriefingTreino = {
  area: AreaTreino;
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

export function gerarBriefingTreino(area: AreaTreino): BriefingTreino {
  const n = pick(NEGOCIOS);
  const d = pick(AREAS_TREINO[area].demandas);
  const prob = pick(d.problemas);
  const objetivo = pick(d.objetivos);
  const resp = pick(NOMES);
  const verba = pick([400, 600, 800, 1200, 1500, 2000, 2500, 3500]);
  const prazoDias = pick([5, 7, 10, 15, 20, 30]);
  const dificuldade = verba < 800 && prazoDias < 10 ? 'Desafiador' : verba >= 2000 ? 'Fácil' : 'Médio';
  return {
    area,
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
    publico: b.area === 'contabil' ? '' : b.publico,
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
    dores: `${b.problema}.`,
    pendencias: b.tipo === 'contabil' ? `${b.problema}.` : '',
  };
}
