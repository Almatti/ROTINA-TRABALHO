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
    { id: 'numeros', texto: 'Números do negócio', dica: 'Tempo de mercado, equipe, ticket médio, clientes e faturamento por mês. Pergunte sem medo: isso define a estratégia.' },
    { id: 'produtos', texto: 'Produtos ou serviços principais', dica: 'Os 3 que mais vendem e os 3 que dão mais lucro (nem sempre são os mesmos).' },
  ],
};

const FECHAMENTO: Secao = {
  titulo: 'Prazo, verba e aprovação',
  perguntas: [
    { id: 'prazo', texto: 'Prazo final e datas importantes', dica: 'Quando precisa estar pronto? Tem lançamento ou evento?' },
    { id: 'cronograma', texto: 'Cronograma por etapas', dica: 'Reunião inicial, primeira versão, ajustes e entrega final, cada uma com data.' },
    { id: 'verba', texto: 'Verba disponível', dica: 'Valor do seu trabalho separado da verba de anúncios, impressão ou ferramentas.' },
    { id: 'responsabilidades', texto: 'O que o cliente vai enviar', dica: 'Logo, fotos, textos, acessos, aprovações. Com data limite, para o prazo não estourar.' },
    { id: 'aprovacao', texto: 'Como será a aprovação', dica: 'Quantas rodadas de ajuste estão incluídas? Quem aprova e em quanto tempo responde?' },
    { id: 'sucesso', texto: 'Metas e indicadores (KPIs)', dica: 'Número de partida, meta e prazo. Ex.: de 40 para 80 orçamentos por mês em 90 dias.' },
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
          { id: 'concorrentes', texto: 'O que os concorrentes estão fazendo', dica: 'Promoções e campanhas deles na mesma época.' },
          { id: 'referencias', texto: 'Referências de campanhas', dica: 'Campanhas que o cliente gostou, de qualquer área.' },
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

type Negocio = {
  nome: string; seg: string; pub: string; anos: number; equipe: number; ticket: number; clientesMes: number; bairro: string;
  persona: string; concorrentes: [string, string]; diferencial: string; produtos: string;
};

const NEGOCIOS: Negocio[] = [
  { nome: 'Empório Grão Dourado', seg: 'empório de cafés especiais', pub: 'adultos de 25 a 45 anos que trabalham perto do centro', anos: 4, equipe: 3, ticket: 38, clientesMes: 900, bairro: 'Centro', persona: 'Mariana, 32 anos, analista, toma café antes do trabalho e gosta de lugares bonitos para fotografar', concorrentes: ['Café da Praça (mais barato, ambiente simples)', 'rede nacional no shopping (marca forte, atendimento frio)'], diferencial: 'grãos da região torrados na casa e atendimento que chama pelo nome', produtos: 'espresso, cappuccino, bolo do dia e café em grãos para levar' },
  { nome: 'Bella Unha Studio', seg: 'esmalteria e estúdio de beleza', pub: 'mulheres de 20 a 40 anos do bairro', anos: 2, equipe: 4, ticket: 65, clientesMes: 320, bairro: 'Jardim Nova Yorque', persona: 'Camila, 27 anos, vendedora, faz a unha a cada 15 dias e escolhe pelo Instagram', concorrentes: ['Studio Glam (preço menor, agenda sempre cheia)', 'manicures que atendem em casa'], diferencial: 'esterilização em autoclave e agenda online', produtos: 'alongamento em gel, esmaltação em gel e spa dos pés' },
  { nome: 'Pet Amigo Banho & Tosa', seg: 'pet shop de bairro', pub: 'tutores de cães pequenos, famílias com filhos', anos: 6, equipe: 5, ticket: 70, clientesMes: 450, bairro: 'Saudade', persona: 'Ricardo, 41 anos, pai de dois filhos, tem um shih-tzu e quer praticidade com leva e traz', concorrentes: ['PetShow (loja grande, preço baixo em ração)', 'tosadores autônomos'], diferencial: 'leva e traz grátis no bairro e banho com produtos hipoalergênicos', produtos: 'banho, tosa, ração e plano mensal de banho' },
  { nome: 'Sabor da Roça Marmitas', seg: 'marmitaria caseira com entrega', pub: 'trabalhadores do comércio e escritórios', anos: 3, equipe: 4, ticket: 24, clientesMes: 1600, bairro: 'Vila Mendonça', persona: 'Seu Antônio, 48 anos, dono de loja, almoça no balcão e pede pelo WhatsApp às 11h', concorrentes: ['Restaurante Bom Prato (buffet por quilo)', 'aplicativos de entrega com marmitas mais baratas'], diferencial: 'comida feita no dia com tempero caseiro e entrega até 12h', produtos: 'marmita média, marmita fitness e pacote semanal' },
  { nome: 'Forma Viva Academia', seg: 'academia de bairro', pub: 'jovens de 18 a 35 anos que querem começar a treinar', anos: 5, equipe: 7, ticket: 99, clientesMes: 380, bairro: 'Umuarama', persona: 'Gabriel, 22 anos, universitário, quer ganhar massa mas tem vergonha de academia cheia', concorrentes: ['rede de academia low cost (R$ 79, sempre lotada)', 'estúdio de funcional premium'], diferencial: 'professor acompanhando o treino o tempo todo e turmas pequenas', produtos: 'plano mensal, plano anual e avaliação física' },
  { nome: 'Doce Encanto Confeitaria', seg: 'confeitaria de bolos e doces para festas', pub: 'mães organizando aniversário dos filhos', anos: 7, equipe: 3, ticket: 180, clientesMes: 90, bairro: 'Aviação', persona: 'Patrícia, 35 anos, mãe de uma menina de 5 anos, pesquisa tudo no Instagram e pede orçamento por WhatsApp', concorrentes: ['confeiteiras caseiras (preço menor)', 'padaria grande com bolos prontos'], diferencial: 'bolos personalizados com tema e doces finos sem conservantes', produtos: 'bolo decorado, kit festa e cento de doces' },
  { nome: 'Rancho Ipê Eventos', seg: 'chácara para festas e casamentos', pub: 'noivos e famílias da região', anos: 9, equipe: 6, ticket: 4500, clientesMes: 8, bairro: 'zona rural, saída para Birigui', persona: 'Ana e Felipe, 29 e 31 anos, noivos com orçamento médio que querem casamento no campo', concorrentes: ['Espaço Jardim das Flores (mais moderno)', 'salões no centro (mais perto, menos verde)'], diferencial: 'lago com deck para cerimônia e pacote com buffet parceiro', produtos: 'locação para casamento, aniversário e confraternização de empresa' },
  { nome: 'Oficina do Zé Auto Center', seg: 'mecânica e auto center', pub: 'motoristas de 30 a 60 anos', anos: 15, equipe: 6, ticket: 420, clientesMes: 140, bairro: 'Planalto', persona: 'Cláudia, 45 anos, professora, não entende de carro e tem medo de ser enganada', concorrentes: ['concessionária (cara, mas passa confiança)', 'oficinas pequenas sem garantia'], diferencial: 'orçamento com foto e vídeo do problema antes de mexer no carro', produtos: 'revisão, troca de óleo, freio e suspensão' },
  { nome: 'Verde Vida Hortifruti', seg: 'hortifruti com delivery', pub: 'famílias que buscam alimentação saudável', anos: 3, equipe: 5, ticket: 85, clientesMes: 700, bairro: 'Higienópolis', persona: 'Luciana, 38 anos, nutricionista, compra orgânicos e quer receber em casa', concorrentes: ['supermercado da esquina', 'feira de domingo'], diferencial: 'produtos de produtores locais e cesta semanal montada', produtos: 'cesta semanal, frutas e verduras avulsas e sucos naturais' },
  { nome: 'Burguer do Bairro', seg: 'hamburgueria artesanal', pub: 'jovens e casais que pedem delivery no fim de semana', anos: 2, equipe: 6, ticket: 52, clientesMes: 1100, bairro: 'São Joaquim', persona: 'Lucas e Bia, 24 e 23 anos, pedem lanche toda sexta e escolhem pelas fotos do app', concorrentes: ['hamburgueria famosa do centro', 'redes de fast food'], diferencial: 'pão brioche da casa e blend de 180 g', produtos: 'smash duplo, combo casal e batata rústica' },
  { nome: 'Clínica Sorriso Leve', seg: 'clínica odontológica', pub: 'adultos com medo de dentista', anos: 10, equipe: 8, ticket: 350, clientesMes: 260, bairro: 'Centro', persona: 'Roberto, 52 anos, adia o dentista há anos por medo de dor', concorrentes: ['franquia de clínica popular', 'consultórios tradicionais'], diferencial: 'sedação consciente e atendimento sem pressa', produtos: 'limpeza, implante e clareamento' },
  { nome: 'Boteco Prosa Boa', seg: 'bar com petiscos e música ao vivo', pub: 'amigos de 25 a 45 anos no happy hour', anos: 4, equipe: 9, ticket: 75, clientesMes: 1300, bairro: 'Jardim Sumaré', persona: 'Turma do trabalho, 30 a 40 anos, sai na quinta e na sexta depois do expediente', concorrentes: ['bar da avenida com telão', 'choperia tradicional do centro'], diferencial: 'música ao vivo de quinta a sábado e porção generosa', produtos: 'chopp, porções e caipirinhas' },
];

export type AreaTreino = 'marketing' | 'social' | 'design' | 'branding' | 'uiux' | 'contabil' | 'trade' | 'web';

type Demanda = { tipo: TipoBriefing; texto: string; entregas: string[]; problemas: string[]; objetivos: string[]; kpis: string[] };

export const AREAS_TREINO: Record<AreaTreino, { label: string; demandas: Demanda[] }> = {
  marketing: {
    label: 'Marketing',
    demandas: [
      { tipo: 'campanha', texto: 'uma campanha para o Dia das Mães', entregas: ['Conceito criativo com nome e frase da campanha', '4 posts de feed 1080×1350', '6 stories 1080×1920 com enquete e contagem regressiva', '1 reels de 15 a 30 s com roteiro', '2 criativos para anúncio (1:1 e 9:16)', 'Texto de mensagem para lista de WhatsApp'], problemas: ['as vendas caíram 18% nos últimos três meses', 'o concorrente fez promoção agressiva e levou clientes'], objetivos: ['vender 30% a mais na semana da data', 'receber 50 pedidos pelo WhatsApp na semana'], kpis: ['pedidos pelo WhatsApp', 'vendas da semana comparadas com o ano passado', 'custo por conversa no anúncio'] },
      { tipo: 'campanha', texto: 'um plano para lançar um produto novo', entregas: ['Plano de lançamento em 3 fases (aquecimento, lançamento, pós)', 'Calendário de 21 dias', '6 posts e 12 stories', 'Textos para 3 anúncios', 'Cartaz A3 para o balcão'], problemas: ['vai lançar um produto novo no mês que vem e ninguém conhece', 'o último lançamento passou despercebido'], objetivos: ['vender 100 unidades no primeiro mês', 'ter 300 pessoas na lista de espera'], kpis: ['inscritos na lista de espera', 'unidades vendidas', 'menções e marcações'] },
      { tipo: 'campanha', texto: 'começar a anunciar no Instagram', entregas: ['Definição de público e raio de entrega', '3 criativos (imagem, carrossel e vídeo)', '3 versões de texto', 'Configuração da campanha de mensagens', 'Relatório depois de 30 dias'], problemas: ['nunca fez anúncio e tem medo de perder dinheiro', 'muita gente pergunta preço no WhatsApp e não fecha'], objetivos: ['receber 30 conversas por mês pelo anúncio', 'pagar menos de R$ 5 por conversa'], kpis: ['conversas iniciadas', 'custo por conversa', 'vendas fechadas vindas do anúncio'] },
    ],
  },
  social: {
    label: 'Social media',
    demandas: [
      { tipo: 'social', texto: 'gestão do Instagram por 3 meses', entregas: ['Diagnóstico do perfil (bio, destaques, feed)', 'Planejamento mensal com pilares de conteúdo', '12 posts por mês (8 estáticos e 4 carrosséis)', '4 roteiros de reels por mês', 'Stories 3x por semana', 'Relatório mensal com números e próximos passos'], problemas: ['o perfil está parado há 4 meses', 'posta sem frequência e ninguém interage'], objetivos: ['chegar a 1.000 seguidores reais da cidade', 'receber 20 mensagens por semana pelo Instagram'], kpis: ['seguidores da cidade', 'contas alcançadas por mês', 'mensagens recebidas', 'salvamentos e compartilhamentos'] },
      { tipo: 'social', texto: 'um calendário de conteúdo de 30 dias', entregas: ['4 pilares de conteúdo com exemplos', 'Calendário com 30 ideias e formato de cada uma', '16 legendas prontas', '5 roteiros de reels com cenas', 'Lista de datas comemorativas do mês'], problemas: ['nunca sabe o que postar e trava', 'o feed não tem identidade'], objetivos: ['postar 4 vezes por semana sem travar', 'dobrar o alcance em 2 meses'], kpis: ['posts publicados no mês', 'alcance médio por post', 'taxa de engajamento'] },
      { tipo: 'social', texto: 'reels para mostrar os bastidores', entregas: ['8 roteiros de reels (gancho, desenvolvimento e chamada)', 'Lista de cenas e ângulos para gravar no celular', '8 capas no padrão do feed', 'Legendas com chamada para ação'], problemas: ['os vídeos têm menos de 300 visualizações', 'tem vergonha de aparecer nos vídeos'], objetivos: ['passar de 2 mil visualizações por reels', 'ganhar 200 seguidores no mês'], kpis: ['visualizações por reels', 'retenção nos 3 primeiros segundos', 'novos seguidores'] },
    ],
  },
  design: {
    label: 'Design',
    demandas: [
      { tipo: 'design', texto: 'cardápio novo e materiais impressos', entregas: ['Cardápio A4 frente e verso, papel couché 300 g com laminação', 'Cartaz A3 de promoção do dia', 'Cartão de visita 9×5 cm', 'Arquivos para gráfica em PDF com sangria de 3 mm'], problemas: ['o cardápio está velho, sujo e difícil de ler', 'os clientes não entendem os combos'], objetivos: ['aumentar o ticket médio com combos', 'deixar o balcão com cara profissional'], kpis: ['ticket médio', 'vendas de combos por semana'] },
      { tipo: 'design', texto: 'templates para as redes sociais', entregas: ['5 templates de post 1080×1350 editáveis no Canva', '3 templates de story 1080×1920', '6 capas de destaque', 'Guia rápido de uso das cores e fontes'], problemas: ['cada post tem uma cara diferente', 'leva 1 hora para fazer cada arte'], objetivos: ['criar um post em 10 minutos', 'ter um feed com identidade em 30 dias'], kpis: ['tempo para criar cada arte', 'posts publicados por semana'] },
      { tipo: 'design', texto: 'embalagem e etiqueta de um produto', entregas: ['Rótulo frontal com faca da gráfica', 'Etiqueta com tabela nutricional e informações legais', 'Mockup 3D da embalagem', 'Arquivos finais em CMYK'], problemas: ['o produto parece caseiro na prateleira', 'vai começar a vender em mercados e precisa de rótulo correto'], objetivos: ['entrar em 3 mercados da cidade', 'cobrar 15% a mais pelo produto'], kpis: ['pontos de venda', 'preço médio de venda'] },
    ],
  },
  branding: {
    label: 'Branding',
    demandas: [
      { tipo: 'branding', texto: 'nova identidade visual', entregas: ['Pesquisa de concorrentes e painel de referências', 'Logo principal, versão horizontal e símbolo', 'Paleta com 5 cores (HEX, RGB e CMYK)', '2 fontes com regras de uso', 'Manual de marca de 10 páginas', 'Aplicações: fachada, uniforme, post e cartão'], problemas: ['a marca parece amadora e não passa confiança', 'o logo some em tamanho pequeno e no bordado do uniforme'], objetivos: ['ser reconhecido como referência no bairro', 'poder subir os preços em 10% sem perder clientes'], kpis: ['percepção dos clientes (pesquisa antes e depois)', 'ticket médio'] },
      { tipo: 'branding', texto: 'nome e marca para um negócio novo', entregas: ['5 sugestões de nome com checagem de disponibilidade', 'Logo e variações', 'Paleta e fontes', 'Tom de voz com 10 frases de exemplo', 'Aplicações em fachada e redes'], problemas: ['vai abrir em 2 meses e ainda não tem nome', 'o nome escolhido já existe na cidade'], objetivos: ['abrir com marca pronta e registrada', 'ser lembrado na primeira visita'], kpis: ['pedido de registro no INPI feito', 'seguidores antes da inauguração'] },
    ],
  },
  uiux: {
    label: 'UI/UX',
    demandas: [
      { tipo: 'uiux', texto: 'telas de um app de agendamento', entregas: ['5 entrevistas curtas com clientes', 'Mapa da jornada de agendamento', 'Wireframes de 8 telas', 'Protótipo navegável no Figma', 'Layout final com componentes', 'Guia para o programador'], problemas: ['os clientes marcam horário só por WhatsApp e 30% das mensagens ficam sem resposta', 'muita gente falta sem avisar'], objetivos: ['50% dos agendamentos pelo app em 3 meses', 'reduzir as faltas pela metade'], kpis: ['agendamentos feitos pelo app', 'taxa de faltas', 'tempo para agendar'] },
      { tipo: 'uiux', texto: 'melhorar o site de pedidos online', entregas: ['Análise do site atual com 10 problemas priorizados', 'Novo fluxo de compra', 'Protótipo navegável para celular', 'Teste com 5 pessoas', 'Guia para o programador'], problemas: ['7 em cada 10 pessoas colocam no carrinho e desistem', 'o site é difícil de usar no celular'], objetivos: ['aumentar as vendas online em 25%', 'pedido feito em menos de 2 minutos'], kpis: ['taxa de abandono do carrinho', 'pedidos online por semana', 'tempo médio do pedido'] },
      { tipo: 'uiux', texto: 'um painel simples para controlar pedidos', entregas: ['Entrevista com a equipe', 'Lista de funcionalidades priorizada', 'Wireframes', 'Protótipo no Figma', 'Componentes básicos'], problemas: ['os pedidos ficam espalhados em papel e WhatsApp', 'a equipe esquece 2 ou 3 entregas por semana'], objetivos: ['nenhum pedido esquecido', 'ver o dia inteiro em uma tela só'], kpis: ['pedidos esquecidos por semana', 'tempo para montar a rota do dia'] },
    ],
  },
  contabil: {
    label: 'Contabilidade',
    demandas: [
      { tipo: 'contabil', texto: 'organizar as finanças do negócio', entregas: ['Planilha de entradas e saídas por categoria', 'Plano para separar conta PJ e pessoal', 'DRE simples mensal (quanto entrou, quanto custou, quanto sobrou)', 'Definição de pró-labore', 'Reunião mensal de 1 hora'], problemas: ['mistura o dinheiro da casa com o do negócio', 'não sabe se está tendo lucro'], objetivos: ['saber o lucro de cada mês até o dia 5 do mês seguinte', 'definir um pró-labore fixo'], kpis: ['lucro do mês', 'margem de lucro', 'dias de atraso no fechamento'] },
      { tipo: 'contabil', texto: 'conferir se ainda cabe no MEI', entregas: ['Levantamento do faturamento dos últimos 12 meses', 'Comparação com o limite de R$ 81 mil', 'Simulação de impostos como ME no Simples', 'Plano de transição com datas'], problemas: ['faturou muito este ano e tem medo de passar do limite', 'não emite nota de todas as vendas'], objetivos: ['evitar multa e imposto atrasado', 'virar ME sem susto no ano que vem'], kpis: ['faturamento acumulado no ano', '% do limite usado', 'notas emitidas por mês'] },
      { tipo: 'contabil', texto: 'um calendário de impostos e obrigações', entregas: ['Calendário anual com datas', 'Lista de documentos por mês', 'Lembretes do DAS (dia 20) e da declaração anual (até 31/05)', 'Checklist de fechamento do mês'], problemas: ['já pagou DAS com multa duas vezes', 'esqueceu a declaração anual'], objetivos: ['nenhum imposto atrasado no ano', 'fechar o mês em uma hora'], kpis: ['guias pagas em dia', 'tempo de fechamento do mês'] },
    ],
  },
  trade: {
    label: 'Trade e eventos',
    demandas: [
      { tipo: 'evento', texto: 'divulgação e materiais para um evento', entregas: ['Arte de convite (feed e story)', 'Banner de lona 2×1 m', 'Sequência de 5 posts de contagem regressiva', 'Cardápio do evento', 'Roteiro de stories para o dia'], problemas: ['o último evento teve metade do público esperado', 'divulgou só 3 dias antes'], objetivos: ['vender 200 ingressos', 'lotar o espaço no sábado'], kpis: ['ingressos vendidos', 'público no dia', 'faturamento do bar no evento'] },
      { tipo: 'evento', texto: 'material de ponto de venda para bares parceiros', entregas: ['Display de balcão A5', 'Adesivo de geladeira', 'Cardápio de mesa (porta-cardápio)', 'Wobbler de gôndola', 'Guia de onde colocar cada peça'], problemas: ['o produto fica escondido no bar', 'o cliente não sabe que o bar vende a marca'], objetivos: ['vender 20% mais nos bares parceiros', 'estar em 10 bares até o fim do ano'], kpis: ['litros vendidos por bar', 'número de bares parceiros'] },
    ],
  },
  web: {
    label: 'Site e web',
    demandas: [
      { tipo: 'site', texto: 'uma página de links e catálogo online', entregas: ['Página com 6 botões principais', 'Catálogo com fotos, preços e botão de pedir', 'Botão de WhatsApp com mensagem pronta', 'Configuração do domínio'], problemas: ['manda foto por foto no WhatsApp para cada cliente', 'o link da bio é bagunçado'], objetivos: ['receber pedidos já com o produto escolhido', 'dobrar os cliques do link da bio'], kpis: ['cliques no link da bio', 'pedidos vindos do catálogo'] },
      { tipo: 'site', texto: 'um site institucional simples', entregas: ['Site de 4 páginas (início, sobre, serviços, contato)', 'Textos com palavras que as pessoas buscam', 'Perfil no Google ligado ao site', 'Formulário de orçamento'], problemas: ['ninguém acha a empresa no Google', 'empresas grandes pedem site antes de contratar'], objetivos: ['aparecer na primeira página do Google da cidade', 'receber 10 pedidos de orçamento por mês pelo site'], kpis: ['visitas por mês', 'pedidos de orçamento pelo site', 'posição no Google'] },
    ],
  },
};

const PESSOAS: [string, 'a' | 'o'][] = [
  ['Carla', 'a'], ['Marcos', 'o'], ['Juliana', 'a'], ['Rafael', 'o'], ['Patrícia', 'a'], ['Diego', 'o'],
  ['Fernanda', 'a'], ['Lucas', 'o'], ['Aline', 'a'], ['Thiago', 'o'], ['Renata', 'a'], ['Bruno', 'o'],
];
const CARGOS = { a: ['dona', 'sócia', 'gerente'], o: ['dono', 'sócio', 'gerente'] };
const RESTRICOES_CONTABIL = [
  'tudo explicado sem termos técnicos',
  'só tem celular, não usa computador',
  'não quer pagar sistema de gestão agora',
  'o DAS deste mês ainda não foi pago',
  'a sócia precisa entender os relatórios também',
];
const TONS = ['divertido e próximo, com gírias leves', 'elegante e acolhedor, sem exageros', 'direto e confiável, frases curtas', 'jovem e cheio de energia', 'simples e familiar, como conversa de vizinho'];
const CANAIS = ['Instagram e WhatsApp', 'Instagram, WhatsApp e Google', 'Instagram e panfletos no bairro', 'Instagram, TikTok e WhatsApp'];
const RESTRICOES = [
  'não usar a cor vermelha, lembra o concorrente',
  'não fazer piada com política nem religião',
  'não mostrar preço nos posts, só no WhatsApp',
  'não usar fotos de banco de imagem com pessoas',
  'não prometer prazo de entrega no mesmo dia',
  'manter o logo atual, só pode mudar o resto',
  'tudo precisa funcionar bem no celular',
  'não citar concorrentes pelo nome',
];
const REFERENCIAS = [
  'perfis de cafeterias de São Paulo com fotos claras e muito branco',
  'marcas que usam humor nos stories e respondem todo mundo',
  'feeds com fotos reais da equipe em vez de artes',
  'sites simples de uma página com botão de WhatsApp',
  'campanhas de bairro com clientes reais como modelos',
  'marcas regionais que valorizam a cidade',
];

export type BriefingTreino = {
  area: AreaTreino;
  contabil?: InfoContabil;
  cliente: string;
  segmento: string;
  responsavel: string;
  cargo: string;
  tipo: TipoBriefing;
  demanda: string;
  historia: string;
  numeros: string;
  produtos: string;
  diferencial: string;
  situacao: string;
  problema: string;
  objetivo: string;
  kpis: string[];
  publico: string;
  persona: string;
  concorrentes: string[];
  tom: string;
  canais: string;
  referencias: string;
  restricoes: string[];
  entregas: string[];
  clienteEnvia: string[];
  verba: number;
  verbaExtra: string;
  prazoDias: number;
  cronograma: string[];
  aprovacao: string;
  dificuldade: 'Fácil' | 'Médio' | 'Desafiador';
  mensagemCliente: string;
};

const rnd = (a: number, b: number) => Math.round(a + Math.random() * (b - a));

type InfoContabil = { resumo: string; regime: string; faturamento: string; controles: string; contas: string; notas: string; funcionarios: string };

const contabilCache = new WeakMap<Negocio, InfoContabil>();
function contabilDe(n: Negocio): InfoContabil {
  const c = contabilCache.get(n);
  if (c) return c;
  const fat = rnd(45, 92) * 100;
  const ano = fat * 12;
  const pctLim = Math.round((ano / 81000) * 100);
  const pix = rnd(60, 90);
  const info: InfoContabil = {
    regime: `MEI há ${Math.min(n.anos, 5)} anos, atividade de ${n.seg}.`,
    faturamento: `Cerca de R$ ${fat.toLocaleString('pt-BR')} por mês, R$ ${ano.toLocaleString('pt-BR')} no ano (${pctLim}% do limite do MEI de R$ 81.000).`,
    controles: pick(['Só pelo extrato do banco, sem planilha.', 'Caderno no balcão, anotado quando lembra.', 'Uma planilha antiga que ninguém atualiza desde março.']),
    contas: `Usa a conta pessoal para tudo. Recebe ${pix}% em Pix, ${100 - pix - 5}% em cartão e 5% em dinheiro.`,
    notas: pick(['Emite nota só quando o cliente pede (umas 5 por mês).', 'Nunca emitiu nota de serviço.', 'Recebe notas dos fornecedores mas não guarda.']),
    funcionarios: `${Math.max(0, n.equipe - 1)} ajudantes sem registro, pagos por semana. Retira dinheiro do caixa quando precisa, sem valor fixo.`,
    resumo: '',
  };
  info.resumo = `${info.regime} ${info.faturamento} ${info.controles}`;
  contabilCache.set(n, info);
  return info;
}

function situacaoAtual(area: AreaTreino, n: Negocio): string {
  const seg = rnd(300, 2400);
  switch (area) {
    case 'social':
      return `Tem ${seg} seguidores (cerca de ${rnd(30, 60)}% da cidade). Posta ${pick(['1 vez por semana', 'quando lembra', '2 vezes por mês'])}, alcance médio de ${rnd(150, 600)} contas por post e ${rnd(0, 4)} mensagens por semana vindas do Instagram.`;
    case 'marketing':
      return `Atende cerca de ${n.clientesMes} clientes por mês, ticket médio de R$ ${n.ticket}. ${rnd(55, 80)}% vêm por indicação. Nunca mediu de onde vem cada venda. Tem ${seg} seguidores no Instagram.`;
    case 'design':
      return `Hoje usa artes feitas em aplicativo pelo sobrinho, cada uma com uma fonte diferente. Material impresso tem ${rnd(2, 6)} anos e está desatualizado nos preços.`;
    case 'branding':
      return `Logo criado há ${n.anos} anos num site gratuito, sem manual. Usa ${rnd(4, 7)} cores diferentes entre fachada, uniforme e redes. Clientes confundem com outra marca da cidade.`;
    case 'uiux':
      return `Recebe ${rnd(40, 120)} pedidos ou agendamentos por semana, quase todos por WhatsApp. ${rnd(25, 45)}% dos clientes usam o celular para tudo e ${rnd(10, 25)}% têm mais de 50 anos.`;
    case 'contabil':
      return contabilDe(n).resumo;
    case 'trade':
      return `Faz ${rnd(1, 4)} eventos ou ações por ano. No último, gastou R$ ${rnd(8, 30) * 100} em materiais e não mediu o resultado. Está em ${rnd(2, 6)} pontos de venda parceiros.`;
    case 'web':
      return `Não tem site. O link da bio leva direto para o WhatsApp. Aparece no Google só pelo endereço, com ${rnd(5, 40)} avaliações e nota ${(3.8 + Math.random() * 1.1).toFixed(1)}.`;
  }
}

export function gerarBriefingTreino(area: AreaTreino): BriefingTreino {
  const n = pick(NEGOCIOS);
  const d = pick(AREAS_TREINO[area].demandas);
  const prob = pick(d.problemas);
  const objetivo = pick(d.objetivos);
  const [resp, gen] = pick(PESSOAS);
  const cargo = pick(CARGOS[gen]);
  const verba = pick([600, 800, 1200, 1500, 2000, 2500, 3500, 4800]);
  const prazoDias = pick([7, 10, 15, 20, 30, 45]);
  const dificuldade = verba < 1000 && prazoDias < 15 ? 'Desafiador' : verba >= 2500 && prazoDias >= 20 ? 'Fácil' : 'Médio';
  const restricoes = [...(area === 'contabil' ? RESTRICOES_CONTABIL : RESTRICOES)].sort(() => Math.random() - 0.5).slice(0, 2);
  const p1 = Math.max(2, Math.round(prazoDias * 0.4));
  const p2 = Math.max(p1 + 1, Math.round(prazoDias * 0.7));
  const extra =
    area === 'marketing' || (area === 'social' && Math.random() > 0.5)
      ? `mais R$ ${pick([300, 500, 800])} por mês para anúncios (pagos direto pelo cliente)`
      : area === 'design' || area === 'trade'
        ? `impressão por conta do cliente (orçar com a gráfica, cerca de R$ ${pick([250, 400, 700])})`
        : 'sem verba extra';
  return {
    area,
    contabil: area === 'contabil' ? contabilDe(n) : undefined,
    cliente: n.nome,
    segmento: n.seg,
    responsavel: resp,
    cargo,
    tipo: d.tipo,
    demanda: d.texto,
    historia: `${n.nome} é ${n.seg} no bairro ${n.bairro}, aberto há ${n.anos} anos.`,
    numeros: `${n.equipe} pessoas na equipe, cerca de ${n.clientesMes} clientes por mês, ticket médio de R$ ${n.ticket}.`,
    produtos: n.produtos,
    diferencial: n.diferencial,
    situacao: situacaoAtual(area, n),
    problema: prob,
    objetivo,
    kpis: d.kpis,
    publico: n.pub,
    persona: n.persona,
    concorrentes: n.concorrentes,
    tom: pick(TONS),
    canais: pick(CANAIS),
    referencias: pick(REFERENCIAS),
    restricoes,
    entregas: d.entregas,
    clienteEnvia:
      area === 'contabil'
        ? [`Extratos dos últimos 12 meses até o dia ${Math.max(2, p1 - 2)}`, 'Notas fiscais emitidas e recebidas', 'Comprovantes das despesas fixas', 'Código de acesso do Simples Nacional / gov.br']
        : area === 'uiux'
          ? ['Acesso ao site ou sistema atual', `Contato de 5 clientes para entrevista até o dia ${Math.max(2, p1 - 2)}`, 'Logo e cores da marca', 'Lista do que mais reclamam']
          : ['Logo em boa qualidade (PNG ou PDF)', `Fotos dos produtos até o dia ${Math.max(2, p1 - 2)}`, 'Acesso às redes ou ao sistema', 'Lista de preços atualizada'],
    verba,
    verbaExtra: extra,
    prazoDias,
    cronograma: [`Dia 1: reunião de briefing (30 min)`, `Dia ${p1}: primeira versão para aprovação`, `Dia ${p2}: ajustes da rodada 1 e 2`, `Dia ${prazoDias}: entrega final com arquivos`],
    aprovacao: `${resp} (${cargo}) aprova pelo WhatsApp e responde em até 48 h. Estão incluídas 2 rodadas de ajuste; ajustes a mais são cobrados à parte.`,
    dificuldade,
    mensagemCliente: `Oi! Aqui é ${resp}, ${cargo} do ${n.nome}. Estou precisando de ${d.texto}, porque ${prob}. Meu objetivo é ${objetivo}. Tenho uns R$ ${verba.toLocaleString('pt-BR')} e preciso em ${prazoDias} dias. Consegue me mandar uma proposta?`,
  };
}

/** Converte um briefing de treino nas respostas do modelo correspondente. */
export function respostasDoTreino(b: BriefingTreino, brl: (n: number) => string): Record<string, string> {
  const entregas = b.entregas.map((e) => `• ${e}`).join('\n');
  const conc = b.concorrentes.map((c) => `• ${c}`).join('\n');
  const regras = b.restricoes.map((r) => `• ${r}`).join('\n');
  return {
    empresa: `${b.cliente}: ${b.segmento}.`,
    contato: `${b.responsavel} (${b.cargo}), responsável e quem aprova.`,
    historia: `${b.historia} Diferencial: ${b.diferencial}.`,
    numeros: b.numeros,
    produtos: b.produtos,
    contexto: `${b.situacao}\nProblema: ${b.problema}.`,
    funciona: `${b.situacao}\nProblema: ${b.problema}.`,
    redes: `${b.canais}. ${b.situacao}`,
    regime: b.contabil?.regime ?? '',
    faturamento: b.contabil?.faturamento ?? '',
    controles: b.contabil?.controles ?? '',
    contas: b.contabil?.contas ?? '',
    notas: b.contabil?.notas ?? '',
    funcionarios: b.contabil?.funcionarios ?? '',
    dores: `${b.problema}.`,
    pendencias: b.tipo === 'contabil' ? `${b.problema}.` : '',
    objetivo: b.objetivo,
    publico: b.area === 'contabil' ? '' : `${b.publico}.\nPersona: ${b.persona}.`,
    tom: b.tom,
    personalidade: b.tom,
    canais: b.canais,
    concorrentes: conc,
    diferencial: b.diferencial,
    referencias: b.referencias,
    restricoes: regras,
    naogosta: regras,
    entregaveis: entregas,
    pecas: entregas,
    paginas: entregas,
    funcionalidades: entregas,
    peca: b.demanda,
    prazo: `${b.prazoDias} dias`,
    cronograma: b.cronograma.join('\n'),
    verba: `${brl(b.verba)} pelo trabalho; ${b.verbaExtra}.`,
    responsabilidades: b.clienteEnvia.map((c) => `• ${c}`).join('\n'),
    aprovacao: b.aprovacao,
    sucesso: `${b.objetivo}.\nIndicadores: ${b.kpis.join(', ')}.`,
  };
}

