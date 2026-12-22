import type { FormatoPost } from '../data/types';

/**
 * Rascunhos que o Marketing virtual usa quando a semana está vazia.
 * Sem preços, sem hashtags e sem promessas: preço e estoque sempre são confirmados antes de publicar.
 */
export interface IdeiaPost {
  titulo: string;
  formato: FormatoPost;
  pilar: string;
  objetivo: string;
  legenda: string;
  roteiro: string;
  cta: string;
}

const CTA = 'Chame no WhatsApp (18) 99630-5019';
const MODERACAO = 'Beba com moderação. Venda proibida para menores de 18 anos.';

export const IDEIAS_POST: IdeiaPost[] = [
  {
    titulo: 'Quantos litros de chopp para a minha festa?',
    formato: 'carrossel',
    pilar: 'Educativo',
    objetivo: 'Gerar pedidos de orçamento para eventos',
    legenda: `A pergunta que mais ajuda a planejar a festa: quantos litros pedir?\n\nDepende do número de convidados que bebem chopp, da duração e das outras bebidas. Conte esses três pontos para a gente e montamos a sugestão com você.\n\n${CTA}.\n\n${MODERACAO}`,
    roteiro: '1. Capa: Quantos litros para a sua festa?\n2. Quantas pessoas bebem chopp?\n3. Quantas horas de festa?\n4. Vai ter outra bebida?\n5. Mande as respostas no WhatsApp',
    cta: CTA,
  },
  {
    titulo: 'Bastidores: separando os barris do dia',
    formato: 'reels',
    pilar: 'Bastidores',
    objetivo: 'Mostrar organização e gerar confiança',
    legenda: `Antes do primeiro copo, tem muito cuidado que quase ninguém vê.\n\nHoje mostramos um pedacinho da preparação dos pedidos.\n\n${CTA}.\n\n${MODERACAO}`,
    roteiro: '0 a 3s: close no barril, texto "O que acontece antes do brinde"\n3 a 10s: conferindo o pedido\n10 a 18s: carregando com segurança\n18 a 25s: saída para a entrega e chamada para o WhatsApp',
    cta: CTA,
  },
  {
    titulo: 'Enquete: pilsen, vinho ou IPA?',
    formato: 'story',
    pilar: 'Produto',
    objetivo: 'Interação e descobrir a preferência do público',
    legenda: `Qual vai no seu copo hoje?\n\n${MODERACAO}`,
    roteiro: 'Tela 1: foto dos copos com enquete\nTela 2: resposta da equipe\nTela 3: convite para pedir no WhatsApp',
    cta: CTA,
  },
  {
    titulo: 'Checklist para receber o chopp no evento',
    formato: 'carrossel',
    pilar: 'Eventos',
    objetivo: 'Ajudar quem vai fazer evento e reduzir imprevistos',
    legenda: `Vai ter chopp na festa? Salve esta lista:\n\n• endereço completo e ponto de referência\n• horário para receber\n• tomada perto do equipamento\n• local na sombra e com espaço\n• nome de quem vai receber\n\n${CTA}.\n\n${MODERACAO}`,
    roteiro: 'Um item por página, com foto real. Última página: salve e mande para quem está organizando.',
    cta: CTA,
  },
  {
    titulo: 'Como servir um copo com colarinho',
    formato: 'reels',
    pilar: 'Educativo',
    objetivo: 'Ensinar e gerar salvamentos',
    legenda: `Copo limpo, inclinado no começo e reto no final. O colarinho faz parte da experiência.\n\nSalve para lembrar na próxima festa.\n\n${MODERACAO}`,
    roteiro: '0 a 3s: copo cheio, texto "Você serve assim?"\n3 a 8s: copo inclinado\n8 a 14s: endireita e forma o colarinho\n14 a 18s: brinde',
    cta: 'Salve e mande para quem vai servir',
  },
  {
    titulo: 'Tem um bar? Vamos conversar',
    formato: 'feed',
    pilar: 'Produto',
    objetivo: 'Atrair pontos fixos',
    legenda: `Bares, restaurantes e lanchonetes de Araçatuba e região: quer servir chopp no seu espaço?\n\nConte para a gente como é o seu movimento e conversamos sobre produtos e entrega.\n\n${CTA}.\n\n${MODERACAO}`,
    roteiro: 'Foto real de torneira ou copo servido. Título curto: "Chopp no seu bar".',
    cta: CTA,
  },
  {
    titulo: 'Conheça um chopp da casa',
    formato: 'feed',
    pilar: 'Produto',
    objetivo: 'Apresentar um produto da linha JK',
    legenda: `Hoje a apresentação é de um dos chopps da casa: [PRODUTO].\n\n[Uma frase sobre o sabor, confirmada com a equipe.]\n\n${CTA} e consulte a disponibilidade.\n\n${MODERACAO}`,
    roteiro: 'Foto do copo em luz natural. Trocar [PRODUTO] e confirmar o estoque antes de publicar.',
    cta: CTA,
  },
  {
    titulo: 'Avaliação real de cliente',
    formato: 'story',
    pilar: 'Prova social',
    objetivo: 'Gerar confiança com avaliação verdadeira',
    legenda: `Obrigada pela confiança!\n\n${MODERACAO}`,
    roteiro: 'Print de uma avaliação real do Google. Pedir autorização antes de mostrar nome ou foto. Não alterar o texto.',
    cta: CTA,
  },
];
