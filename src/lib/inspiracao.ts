// Conteúdo do dia no Início: muda a cada dia, igual para o dia inteiro.

export function diaDoAno(d = new Date()) {
  const inicio = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d.getTime() - inicio.getTime()) / 86400000);
}

/** Escolhe um item da lista pelo dia (com deslocamento opcional para ver o próximo). */
export function doDia<T>(lista: T[], desloc = 0, salto = 1): T {
  const i = (diaDoAno() * salto + desloc) % lista.length;
  return lista[(i + lista.length) % lista.length];
}

export const FRASES = [
  'Feito é melhor que perfeito. Comece pelo primeiro passo.',
  'Uma tarefa de cada vez já é um dia produtivo.',
  'Constância vence talento que não aparece.',
  'Você não precisa de motivação para começar. Precisa começar para ter motivação.',
  'Seu trabalho de hoje é a vitrine de amanhã.',
  'Pequenos avanços todo dia viram grandes resultados no fim do mês.',
  'Planejar é cuidar do seu eu de amanhã.',
  'Criatividade aparece quando você está trabalhando, não esperando.',
  'Não compare o seu começo com o meio de outra pessoa.',
  'Clareza vem da ação, não do pensamento infinito.',
  'Uma boa ideia executada vale mais que dez guardadas.',
  'Descansar também faz parte do trabalho bem feito.',
  'Quem mostra o que faz é lembrado quando precisam.',
  'O cliente compra confiança antes de comprar o produto.',
  'Errar rápido ensina mais do que travar no perfeito.',
  'Organize o dia antes que o dia organize você.',
  'Você já resolveu coisas mais difíceis do que essa.',
  'Bom design resolve um problema. Ótimo design faz isso parecer fácil.',
  'Cada post é uma conversa. Fale com uma pessoa, não com a multidão.',
  'Ninguém chega lá sozinha: peça ajuda, troque ideias.',
  'Seu ritmo é válido. Continue no seu passo.',
  'Hoje é um ótimo dia para terminar aquilo que ficou para depois.',
  'Ideias boas nascem de muitas ideias, inclusive das ruins.',
  'Faça o simples muito bem feito.',
  'Respire. Priorize. Execute.',
  'O que é medido melhora. Anote seus números.',
  'Uma marca forte é feita de promessas cumpridas.',
  'Seja a profissional que você gostaria de contratar.',
  'Coragem é fazer mesmo com um pouco de medo.',
  'Prospectar hoje é faturar no mês que vem.',
  'Sua história é o que te diferencia. Conte ela.',
  'Escolha três prioridades. O resto pode esperar.',
  'Progresso, não perfeição.',
  'Toda grande campanha começou com uma página em branco.',
  'Celebre as pequenas vitórias. Elas sustentam as grandes.',
  'Quem planta conteúdo com constância colhe clientes.',
  'Ouça o cliente: a resposta quase sempre está no briefing.',
  'Seu valor não está no preço, está no resultado que você entrega.',
  'Dias ruins passam. O que você constrói fica.',
  'Foco no que depende de você.',
];

export type Inspiracao = { tipo: string; texto: string };

export const INSPIRACOES: Inspiracao[] = [
  { tipo: 'Desafio de post', texto: 'Mostre um bastidor real de hoje: preparação, entrega ou montagem. Nada de produção, só verdade.' },
  { tipo: 'Desafio de design', texto: 'Crie uma arte usando só duas cores e uma fonte. Limitação gera criatividade.' },
  { tipo: 'Ideia de conteúdo', texto: 'Faça um carrossel "3 erros na hora de calcular a bebida da festa" e mostre como evitar.' },
  { tipo: 'Prospecção', texto: 'Mande mensagem para um cliente antigo só para saber como ele está. Relacionamento gera indicação.' },
  { tipo: 'Desafio de copy', texto: 'Escreva a mesma legenda de três jeitos: divertido, direto e emocional. Escolha a melhor.' },
  { tipo: 'Referência', texto: 'Salve 5 posts que você amou esta semana e anote o que eles têm em comum.' },
  { tipo: 'Ideia de reels', texto: 'Antes e depois: o espaço vazio e o espaço pronto para a festa, em 7 segundos.' },
  { tipo: 'Trade', texto: 'Pense em um material de ponto de venda que ajudaria o cliente a vender mais. Rascunhe em 10 minutos.' },
  { tipo: 'Desafio de design', texto: 'Recrie uma arte antiga sua com o olhar de hoje. Compare e veja sua evolução.' },
  { tipo: 'Ideia de conteúdo', texto: 'Responda nos stories uma pergunta que clientes sempre fazem no WhatsApp.' },
  { tipo: 'Branding', texto: 'Escreva em 3 palavras como você quer que a marca seja lembrada. Suas artes passam isso?' },
  { tipo: 'Organização', texto: 'Separe 15 minutos para limpar a pasta de downloads e organizar os arquivos dos projetos.' },
  { tipo: 'Ideia de reels', texto: 'Um dia na rotina em 5 cenas rápidas, com texto na tela explicando cada uma.' },
  { tipo: 'Desafio de copy', texto: 'Escreva uma chamada para ação que não use as palavras "clique" nem "saiba mais".' },
  { tipo: 'Prospecção', texto: 'Escolha um tipo de negócio que você ainda não atende e liste 3 deles na sua cidade.' },
  { tipo: 'Ideia de conteúdo', texto: 'Prova social: peça a um cliente feliz uma foto ou um áudio contando a experiência.' },
  { tipo: 'Desafio de design', texto: 'Monte uma paleta tirada de uma foto do seu dia e use num post.' },
  { tipo: 'Estudo', texto: 'Assista a um vídeo curto sobre tipografia e aplique uma dica na próxima arte.' },
  { tipo: 'Planejamento', texto: 'Liste as datas comemorativas dos próximos 30 dias que combinam com a marca.' },
  { tipo: 'Ideia de conteúdo', texto: 'Educativo: quantos litros por pessoa numa festa? Faça uma tabelinha fácil de salvar.' },
  { tipo: 'Branding', texto: 'Olhe o feed de longe: as cores conversam entre si? Ajuste uma coisa pequena.' },
  { tipo: 'Desafio de post', texto: 'Apresente a pessoa por trás da marca. Rosto gera conexão.' },
  { tipo: 'Trade', texto: 'Visite mentalmente o balcão de um cliente: o que chamaria a atenção de quem chega?' },
  { tipo: 'Desafio de copy', texto: 'Resuma o que você faz em uma frase que uma criança entenderia.' },
  { tipo: 'Ideia de reels', texto: 'Tendência + marca: pegue um áudio em alta e adapte para a realidade do seu negócio.' },
  { tipo: 'Organização', texto: 'Revise os orçamentos enviados e veja quem ainda não respondeu. Um lembrete gentil resolve.' },
  { tipo: 'Estudo', texto: 'Analise o perfil de uma marca que você admira: frequência, formatos e tom de voz.' },
  { tipo: 'Desafio de design', texto: 'Crie três capas de carrossel para o mesmo tema e peça opinião de alguém.' },
  { tipo: 'Planejamento', texto: 'Defina um objetivo único para o conteúdo desta semana: vender, engajar ou educar.' },
  { tipo: 'Ideia de conteúdo', texto: 'Mostre o cuidado com a qualidade: temperatura, limpeza, armazenamento.' },
];

export type Paleta = { nome: string; cores: string[] };

export const PALETAS: Paleta[] = [
  { nome: 'Lavanda suave', cores: ['#efe9fb', '#cdbcf5', '#9b7bf0', '#6c4fd8', '#2e1d63'] },
  { nome: 'Pôr do sol', cores: ['#ffe5d0', '#ffb38a', '#ff7f5c', '#e0475b', '#7a1f4a'] },
  { nome: 'Floresta', cores: ['#e8f1e4', '#a9cba0', '#5f9a5a', '#2f6b3a', '#173d23'] },
  { nome: 'Oceano', cores: ['#e3f4f8', '#9fd6e3', '#3fa7c4', '#1d6f92', '#0d3550'] },
  { nome: 'Café com leite', cores: ['#f6efe6', '#e2cdb1', '#b98b5e', '#7b5232', '#3d2a1c'] },
  { nome: 'Cítrico', cores: ['#fffbe0', '#fff176', '#ffc93c', '#ff9a3c', '#2b2d42'] },
  { nome: 'Rosa chique', cores: ['#fff0f3', '#ffc2d1', '#ff8fab', '#d9558f', '#5c1a3a'] },
  { nome: 'Noite neon', cores: ['#0f0c29', '#302b63', '#7b2ff7', '#f107a3', '#00f5d4'] },
  { nome: 'Terracota', cores: ['#f8ede3', '#e9b996', '#d0815a', '#a94f2c', '#4a2617'] },
  { nome: 'Menta fresca', cores: ['#f0fff8', '#b8f2d8', '#5cd6a9', '#1fa37a', '#0b4d3b'] },
  { nome: 'Dourado e preto', cores: ['#fdf6e3', '#f2d27a', '#d4a52c', '#2b2b2b', '#111111'] },
  { nome: 'Algodão doce', cores: ['#fdf2ff', '#f3c4fb', '#cdb4ff', '#a2d2ff', '#bde0fe'] },
  { nome: 'Vinho', cores: ['#f9ecef', '#d9a5b3', '#a4475f', '#6d1f35', '#360d1a'] },
  { nome: 'Areia e mar', cores: ['#fbf3e4', '#f0d9b5', '#9ccfd8', '#3c8dad', '#1b4965'] },
  { nome: 'Cervejaria', cores: ['#fff8e1', '#ffd54f', '#f2a900', '#8d5b1a', '#2e1b0e'] },
  { nome: 'Berry', cores: ['#f6e9f5', '#d6a2e8', '#9b5de5', '#5f2c82', '#2a1036'] },
  { nome: 'Minimalista', cores: ['#ffffff', '#f2f2f2', '#bdbdbd', '#4f4f4f', '#111111'] },
  { nome: 'Tropical', cores: ['#fef9ef', '#ffcb77', '#fe6d73', '#17c3b2', '#227c9d'] },
  { nome: 'Pêssego', cores: ['#fff4ec', '#ffd6ba', '#ffb4a2', '#e5989b', '#6d6875'] },
  { nome: 'Céu de inverno', cores: ['#f1f5fb', '#c9d6ea', '#8ea8d6', '#4f6fb0', '#1f2f5c'] },
  { nome: 'Oliva', cores: ['#f5f5e9', '#d6d6a8', '#a3a36b', '#6b6b3a', '#33331c'] },
  { nome: 'Coral moderno', cores: ['#fff1ee', '#ffb5a7', '#ff7b6b', '#e8505b', '#14213d'] },
  { nome: 'Uva e limão', cores: ['#f4f1fb', '#b8a4ec', '#6c4fd8', '#c6f432', '#1a1033'] },
  { nome: 'Retrô', cores: ['#f4e9d8', '#e9c46a', '#f4a261', '#e76f51', '#264653'] },
  { nome: 'Nórdico', cores: ['#f7f7f2', '#e4e6c3', '#89a894', '#4f6d7a', '#2f3e46'] },
  { nome: 'Cereja', cores: ['#fff0f0', '#ffb3b3', '#ff4d6d', '#c9184a', '#590d22'] },
  { nome: 'Pastel lilás', cores: ['#faf7ff', '#e9e1ff', '#d4c4fb', '#b49cf2', '#8a6fd9'] },
  { nome: 'Esmeralda', cores: ['#e9f7f2', '#99e2c6', '#2ec4a0', '#118a6f', '#05392f'] },
  { nome: 'Chocolate', cores: ['#f6ede6', '#d7b8a0', '#9c6644', '#5e3a23', '#2a1a10'] },
  { nome: 'Galáxia', cores: ['#e0d7ff', '#9d8df1', '#5e4ae3', '#2c1b6b', '#0b0624'] },
];

/** Cor do texto (preto ou branco) que fica legível em cima de uma cor. */
export function corTexto(hex: string) {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#1a1033' : '#ffffff';
}
