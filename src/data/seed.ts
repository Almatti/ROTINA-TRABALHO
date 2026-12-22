import type { Collections, Config } from './types';

export function defaultConfig(): Config {
  return {
    id: 'config',
    nomeUsuaria: 'Bru',
    empresa: 'JK CHOPP',
    tema: 'auto',
    horasTrabalhoMes: 160,
    margemMinima: 20,
    custoExtraUnidade: 1.2,
    taxaMaquininha: 2.5,
    limiteMei: 81000,
    atividadeMei: 'comercio',
    dasPagos: [],
    checklistContador: {},
    metaFaturamentoMes: 0,
    equipeFolga: [],
    perfilInsta: {
      nome: 'JK CHOPP',
      usuario: 'jkchopp',
      bio: 'Chopp em barris para pontos fixos e eventos\nAraçatuba e região\nBora tomar um chopp? Disk JK',
      link: 'jkcompartilha.vercel.app',
      seguidores: '0',
      seguindo: '0',
    },
  };
}

const t = () => new Date().toISOString();
const base = (id: string) => ({ id, createdAt: t(), updatedAt: t() });
const hoje = () => new Date().toISOString().slice(0, 10);
const emDias = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Dados iniciais úteis (não são métricas nem clientes inventados). */
export function seedData(): Partial<Collections> {
  return {
    produtos: [
      ['Amstel', 10.95, 17], ['Heineken', 15.1, 22], ['Brahma', 13.1, 19], ['Antarctica', 13.1, 19],
      ['JK Brasser', 4.8, 12], ['JK Gold', 6, 12], ['Vinho Brasser', 7.9, 16],
      ['Vinho Branco/Rosé Brasser', 6.5, 17], ['JK IPA', 6.11, 16], ['JK Black', 4.9, 14],
    ].map(([nome, custo, preco], i) => ({ ...base('p' + i), nome: nome as string, unidade: 'litro', custo: custo as number, preco: preco as number })),
    rotinas: [
      { titulo: 'Responder directs e comentários do Instagram', frequencia: 'diaria', periodo: 'manha', area: 'social' },
      { titulo: 'Lançar vendas e despesas do dia', frequencia: 'diaria', periodo: 'noite', area: 'contabil' },
      { titulo: 'Conferir tarefas do dia e prazos', frequencia: 'diaria', periodo: 'manha', area: 'pessoal' },
      { titulo: 'Publicar stories (bastidores, produto ou entrega)', frequencia: 'diaria', periodo: 'tarde', area: 'social' },
      { titulo: 'Planejar posts da próxima semana', frequencia: 'semanal', periodo: 'manha', area: 'social', diasSemana: [1] },
      { titulo: 'Anotar métricas da semana', frequencia: 'semanal', periodo: 'tarde', area: 'marketing', diasSemana: [5] },
      { titulo: 'Responder avaliações do Google', frequencia: 'semanal', periodo: 'qualquer', area: 'marketing', diasSemana: [3] },
      { titulo: 'Fechamento do mês (checklist do contador)', frequencia: 'mensal', periodo: 'qualquer', area: 'contabil', diaMes: 5 },
    ].map((r, i) => ({
      ...base('r' + i),
      diasSemana: [],
      feitos: [],
      ativa: true,
      ...r,
    })) as Collections['rotinas'],
    prompts: [
      {
        titulo: 'Legenda para post de produto',
        categoria: 'Legendas',
        texto:
          'Escreva 3 opções de legenda para um post do Instagram da JK CHOPP sobre [PRODUTO]. Tom: próximo, confiante e profissional, sem exageros. Público: [PÚBLICO]. Objetivo: [OBJETIVO]. Termine com um convite para pedir pelo WhatsApp (18) 99630-5019. Não use hashtags. Máximo de 600 caracteres cada.',
      },
      {
        titulo: 'Roteiro de Reels (até 30s)',
        categoria: 'Roteiros',
        texto:
          'Crie um roteiro de Reels de até 30 segundos para a JK CHOPP sobre [TEMA]. Divida em cenas com: tempo, o que aparece na tela, texto na tela e fala/narração. Gancho forte nos 3 primeiros segundos. CTA final: pedir pelo WhatsApp.',
      },
      {
        titulo: 'Ideias de conteúdo do mês',
        categoria: 'Planejamento',
        texto:
          'Sugira 12 ideias de conteúdo para o Instagram da JK CHOPP em [MÊS], misturando Reels, carrosséis e stories. Considere datas comemorativas do mês, eventos em Araçatuba e região, e os pilares: produto, bastidores, eventos, educativo e oferta. Para cada ideia: formato, objetivo, mensagem e CTA.',
      },
      {
        titulo: 'Resposta a avaliação do Google',
        categoria: 'Atendimento',
        texto:
          'Escreva uma resposta curta, educada e humana para esta avaliação do Google da JK CHOPP: "[COLE A AVALIAÇÃO]". Agradeça pelo nome, cite algo específico da avaliação e convide a voltar. Se for negativa, peça desculpas, sem discutir, e ofereça contato pelo WhatsApp.',
      },
      {
        titulo: 'Briefing de arte para o designer',
        categoria: 'Design',
        texto:
          'Monte um briefing de arte para [PEÇA] da JK CHOPP. Inclua: objetivo, público, formato e tamanho (ex.: 1080x1350 para feed 4:5, 1080x1920 para story), texto da arte (título curto + apoio), paleta e fontes da marca, elementos obrigatórios (logo, WhatsApp), referências e o que evitar.',
      },
      {
        titulo: 'Análise de métricas do mês',
        categoria: 'Métricas',
        texto:
          'Analise estas métricas do Instagram da JK CHOPP de [MÊS] comparadas a [MÊS ANTERIOR]: [COLE OS NÚMEROS]. Diga o que melhorou, o que piorou, possíveis motivos (como hipóteses) e 3 ações para o próximo mês. Não trate correlação como causa.',
      },
    ].map((p, i) => ({ ...base('pr' + i), favorito: false, usos: 0, ...p })),
    favoritos: [
      { titulo: 'Site JK CHOPP', url: 'https://jkcompartilha.vercel.app/', categoria: 'JK', descricao: 'Site oficial' },
      { titulo: 'Instagram @jkchopp', url: 'https://www.instagram.com/jkchopp', categoria: 'JK', descricao: '' },
      { titulo: 'Link de avaliações no Google', url: 'https://g.page/r/CaD92qTla_VkEAI/review', categoria: 'JK', descricao: 'Mandar para clientes satisfeitos' },
      { titulo: 'Portal do Empreendedor (MEI)', url: 'https://www.gov.br/empresas-e-negocios/pt-br/empreendedor', categoria: 'Contábil', descricao: 'DAS, declaração anual, certificado' },
      { titulo: 'Teto do MEI (gov.br)', url: 'https://www.gov.br/memp/pt-br/teto-do-mei', categoria: 'Contábil', descricao: 'Regras do limite de faturamento' },
      { titulo: 'Meta Business Suite', url: 'https://business.facebook.com/', categoria: 'Ferramentas', descricao: 'Agendar posts e ver métricas' },
      { titulo: 'Perfil da Empresa no Google', url: 'https://business.google.com/', categoria: 'Ferramentas', descricao: '' },
      { titulo: 'Canva', url: 'https://www.canva.com/', categoria: 'Ferramentas', descricao: '' },
    ].map((f, i) => ({ ...base('f' + i), ...f })),
    projetos: [
      {
        ...base('exemplo'),
        nome: 'Exemplo — Campanha de fim de ano',
        area: 'marketing',
        status: 'andamento',
        cliente: 'JK CHOPP',
        inicio: hoje(),
        prazo: emDias(25),
        descricao:
          'Projeto de exemplo para você ver como funciona. Pode editar ou apagar. Objetivo: aumentar pedidos para confraternizações, Natal e Réveillon.',
        cor: '#6c4fd8',
        metas: [
          { id: 'm1', titulo: 'Orçamentos de eventos', atual: 0, alvo: 20, unidade: 'orçamentos' },
          { id: 'm2', titulo: 'Publicações da campanha', atual: 0, alvo: 12, unidade: 'posts' },
        ],
        etapas: [
          { id: 'e1', titulo: 'Planejamento e briefing', feito: true },
          { id: 'e2', titulo: 'Criação das artes', feito: false, prazo: emDias(5) },
          { id: 'e3', titulo: 'Aprovação', feito: false, prazo: emDias(7) },
          { id: 'e4', titulo: 'Publicação e anúncios', feito: false, prazo: emDias(10) },
          { id: 'e5', titulo: 'Relatório de resultados', feito: false, prazo: emDias(25) },
        ],
        checklist: [
          { id: 'c1', text: 'Confirmar preços e estoque antes de divulgar', done: false },
          { id: 'c2', text: 'Conferir margem mínima de 20% em qualquer oferta', done: false },
        ],
        aprovacoes: [],
        links: [],
        anexos: [],
        comentarios: [],
        branding: { paleta: [], fontes: [], elementos: [], fotos: [], tomDeVoz: '', regras: '' },
      },
    ],
    tarefas: [
      {
        ...base('t1'),
        titulo: 'Explorar o Painel 360 (pode apagar esta tarefa)',
        descricao: 'Abra cada item do menu e veja como funciona. Tudo fica salvo neste navegador.',
        area: 'pessoal',
        status: 'afazer',
        prioridade: 'media',
        prazo: hoje(),
        subtarefas: [
          { id: 's1', text: 'Abrir Projetos e ver o exemplo', done: false },
          { id: 's2', text: 'Subir uma arte no Simulador do Instagram', done: false },
          { id: 's3', text: 'Cadastrar as ferramentas que você paga', done: false },
          { id: 's4', text: 'Lançar uma venda no Contábil', done: false },
        ],
        comentarios: [],
        anexos: [],
        etiquetas: [],
      },
      {
        ...base('t2'),
        titulo: 'Criar as artes da campanha de fim de ano',
        descricao: '',
        projetoId: 'exemplo',
        area: 'design',
        status: 'fazendo',
        prioridade: 'alta',
        prazo: emDias(5),
        subtarefas: [],
        comentarios: [],
        anexos: [],
        etiquetas: ['campanha'],
      },
    ],
  };
}
