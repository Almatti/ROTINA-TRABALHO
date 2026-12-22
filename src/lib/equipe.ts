// Equipe virtual: cada funcionário lê os dados do painel e devolve avisos com o próximo passo pronto.
// Tudo é regra fixa, roda no aparelho e não envia nada sozinho: quem decide é a pessoa.
import { useMemo } from 'react';
import { addItem, getCol, getConfig, setConfig, updateItem, useCol, useConfig } from '../data/store';
import type { Collections, Config, FuncionarioId, Orcamento, Produto, Servico } from '../data/types';
import { novoLanc } from '../pages/Contabil';
import { totais } from '../pages/Orcamentos';
import { novaPostagem } from '../pages/Postagens';
import { CHECKLIST_CONTADOR, LINK_AVALIACAO, TIPOS_SERVICO } from './constants';
import { addDays, brl, diffDays, fmtDate, fmtMonth, isoDate, monthKey, num, parseDate, pct, startOfWeek, today } from './format';
import { IDEIAS_POST } from './ideiasPost';

export type Quem = 'virtual' | 'voce' | 'gente';

export interface Funcionario {
  id: FuncionarioId;
  nome: string;
  setor: string;
  cor: string;
  resumo: string;
  subsetores: { nome: string; tarefas: { texto: string; quem: Quem; quando: string }[] }[];
  alimentar: { texto: string; rota?: string; quando: string }[];
  limite: string;
  pedidos: string[];
}

export const QUEM: Record<Quem, { label: string; cor: string }> = {
  virtual: { label: 'Funcionário virtual', cor: '#6c4fd8' },
  voce: { label: 'Você decide', cor: '#c77d22' },
  gente: { label: 'Precisa de gente', cor: '#2f9e6e' },
};

export const FUNCIONARIOS: Funcionario[] = [
  {
    id: 'gerente',
    nome: 'Gerente',
    setor: 'Gestão',
    cor: '#6c4fd8',
    resumo: 'Junta os avisos de todos, mostra o que vem primeiro e acompanha a meta do mês.',
    subsetores: [
      {
        nome: 'Prioridades',
        tarefas: [
          { texto: 'Separar as 3 coisas mais importantes do dia', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Avisar tarefas atrasadas e aprovações paradas', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Escolher o que fazer, adiar ou dispensar', quem: 'voce', quando: 'Todo dia' },
        ],
      },
      {
        nome: 'Metas e processos',
        tarefas: [
          { texto: 'Comparar as vendas com a meta', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Definir a meta do mês e o foco da semana', quem: 'voce', quando: 'Semana e mês' },
          { texto: 'Conversar com cliente em problema grave', quem: 'gente', quando: 'Quando acontecer' },
        ],
      },
    ],
    alimentar: [
      { texto: 'Meta de vendas do mês (nesta tela)', quando: 'Todo mês' },
      { texto: 'Foco da semana', rota: 'rotina', quando: 'Segunda-feira' },
      { texto: 'Tarefas e prazos', rota: 'tarefas', quando: 'Quando surgir' },
    ],
    limite: 'Organiza e sugere. As decisões da empresa são suas.',
    pedidos: ['Monte meu plano para hoje, com horários.', 'O que está travando a JK esta semana?', 'Quais 3 metas fazem sentido para o próximo mês?'],
  },
  {
    id: 'comercial',
    nome: 'Comercial',
    setor: 'Vendas e atendimento',
    cor: '#2f9e6e',
    resumo: 'Lembra quem precisa de retorno e deixa a mensagem escrita para você enviar.',
    subsetores: [
      {
        nome: 'Atendimento',
        tarefas: [
          { texto: 'Escrever a retomada de orçamento após 1 e 3 dias', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Avisar orçamento vencendo ou esquecido em rascunho', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Conferir e enviar a mensagem no WhatsApp', quem: 'voce', quando: 'Todo dia' },
        ],
      },
      {
        nome: 'Eventos e pontos fixos',
        tarefas: [
          { texto: 'Avisar ponto fixo que parou de comprar', quem: 'virtual', quando: 'Toda semana' },
          { texto: 'Lembrar dos leads que ninguém chamou', quem: 'virtual', quando: 'Toda semana' },
          { texto: 'Visitar bares e negociar', quem: 'gente', quando: 'Toda semana' },
        ],
      },
      {
        nome: 'Pós-venda',
        tarefas: [{ texto: 'Escrever a mensagem de "como foi?" depois da entrega', quem: 'virtual', quando: '1 dia após a entrega' }],
      },
    ],
    alimentar: [
      { texto: 'Clientes e data do próximo contato', rota: 'crm', quando: 'A cada conversa' },
      { texto: 'Orçamentos e a situação de cada um', rota: 'orcamentos', quando: 'A cada pedido' },
      { texto: 'Leads que você quer chamar', rota: 'leads', quando: 'Toda semana' },
    ],
    limite: 'Não envia mensagem nem dá desconto sozinho.',
    pedidos: ['Escreva uma resposta para este cliente: [COLE A CONVERSA]', 'Como responder quando dizem que está caro?', 'Crie uma proposta para um bar que quer ser ponto fixo.'],
  },
  {
    id: 'financeiro',
    nome: 'Financeiro',
    setor: 'Caixa, contas e margem',
    cor: '#3b6fb6',
    resumo: 'Cuida dos vencimentos, prepara cobranças e avisa quando a margem ou o MEI pedem atenção.',
    subsetores: [
      {
        nome: 'Contas',
        tarefas: [
          { texto: 'Avisar contas vencidas e dos próximos 3 dias', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Escrever a cobrança de quem está devendo', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Pagar e receber no banco', quem: 'voce', quando: 'No vencimento' },
        ],
      },
      {
        nome: 'Margem e preços',
        tarefas: [
          { texto: 'Avisar orçamento ou produto abaixo da margem mínima', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Aprovar preço e desconto', quem: 'voce', quando: 'Quando mudar' },
        ],
      },
      {
        nome: 'Fechamento e impostos',
        tarefas: [
          { texto: 'Lembrar do DAS, do limite do MEI e do fechamento', quem: 'virtual', quando: 'Todo mês' },
          { texto: 'Orientar mudança de MEI para ME', quem: 'gente', quando: 'Com um contador' },
        ],
      },
    ],
    alimentar: [
      { texto: 'Vendas e gastos do dia', rota: 'contabil', quando: 'Todo dia, à noite' },
      { texto: 'Contas a pagar e a receber, com vencimento', rota: 'contabil', quando: 'Quando combinar' },
      { texto: 'Custo e preço por litro', rota: 'contabil', quando: 'Quando o fornecedor mudar' },
    ],
    limite: 'Não acessa seu banco e não faz pagamentos. Não substitui um contador.',
    pedidos: ['Explique o resultado deste mês como se eu nunca tivesse visto uma DRE.', 'Onde estou gastando mais e o que posso rever?', 'Que perguntas devo levar ao contador sobre sair do MEI?'],
  },
  {
    id: 'marketing',
    nome: 'Marketing',
    setor: 'Conteúdo, Google e campanhas',
    cor: '#d9558f',
    resumo: 'Olha o calendário, cria rascunhos quando a semana está vazia e cobra o que falta em cada post.',
    subsetores: [
      {
        nome: 'Conteúdo',
        tarefas: [
          { texto: 'Criar rascunhos com legenda e roteiro', quem: 'virtual', quando: 'Semana com menos de 3 posts' },
          { texto: 'Avisar post sem legenda, sem mídia ou sem aprovação', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Gravar e fotografar', quem: 'gente', quando: '2 a 3 vezes por semana' },
          { texto: 'Aprovar e publicar', quem: 'voce', quando: 'No dia do post' },
        ],
      },
      {
        nome: 'Campanhas e métricas',
        tarefas: [
          { texto: 'Avisar datas fortes com antecedência', quem: 'virtual', quando: '3 semanas antes' },
          { texto: 'Pedir os números do mês', quem: 'virtual', quando: 'Todo mês' },
        ],
      },
    ],
    alimentar: [
      { texto: 'Fotos, vídeos e aprovação dos posts', rota: 'postagens', quando: 'Toda semana' },
      { texto: 'Números do Instagram, Google e WhatsApp', rota: 'metricas', quando: 'Todo mês' },
    ],
    limite: 'Não publica nem responde avaliações. Preço e estoque precisam da sua confirmação.',
    pedidos: ['Crie 5 ideias de Reels para esta semana.', 'Melhore esta legenda, sem hashtags: [COLE A LEGENDA]', 'Monte uma campanha simples para a próxima data comemorativa.'],
  },
  {
    id: 'estoque',
    nome: 'Estoque e compras',
    setor: 'Produtos, gás e barris vazios',
    cor: '#c77d22',
    resumo: 'Avisa o que está acabando, o que vence e quais barris ainda não voltaram.',
    subsetores: [
      {
        nome: 'Estoque e compras',
        tarefas: [
          { texto: 'Comparar o estoque com o mínimo e com as entregas marcadas', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Escrever a lista de compra', quem: 'virtual', quando: 'Quando faltar' },
          { texto: 'Aprovar a compra', quem: 'voce', quando: 'Toda semana' },
          { texto: 'Contar, receber e carregar barris', quem: 'gente', quando: 'Toda semana' },
        ],
      },
      {
        nome: 'Barris vazios',
        tarefas: [
          { texto: 'Avisar atraso e escrever o pedido de devolução', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Buscar e conferir os barris', quem: 'gente', quando: 'Na rota' },
        ],
      },
    ],
    alimentar: [
      { texto: 'Contagem do estoque (nesta tela)', quando: 'Toda semana' },
      { texto: 'Entradas, saídas e barris com clientes (nesta tela)', quando: 'Todo dia' },
    ],
    limite: 'Só sabe o que foi contado e anotado. Não compra sozinho.',
    pedidos: ['Monte minha lista de compra para esta semana.', 'Qual estoque mínimo faz sentido para cada chopp?', 'Escreva uma mensagem pedindo cotação ao fornecedor.'],
  },
  {
    id: 'rotas',
    nome: 'Rotas e agenda técnica',
    setor: 'Logística e técnico',
    cor: '#4f7be0',
    resumo: 'Organiza entregas, recolhas e assepsias, e escreve a confirmação para cada cliente.',
    subsetores: [
      {
        nome: 'Rotas',
        tarefas: [
          { texto: 'Montar a lista do dia por horário e cidade', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Escrever a confirmação da entrega', quem: 'virtual', quando: 'Na véspera' },
          { texto: 'Dirigir, entregar e recolher', quem: 'gente', quando: 'Todo dia' },
        ],
      },
      {
        nome: 'Técnico',
        tarefas: [
          { texto: 'Lembrar e reagendar as assepsias', quem: 'virtual', quando: 'No prazo que você definir' },
          { texto: 'Instalar, limpar e consertar', quem: 'gente', quando: 'Por atendimento' },
        ],
      },
    ],
    alimentar: [
      { texto: 'Entregas, recolhas e assepsias (nesta tela)', quando: 'A cada pedido fechado' },
      { texto: 'Marcar o que foi feito (nesta tela)', quando: 'No fim do dia' },
    ],
    limite: 'Organiza por horário e cidade. Não calcula trânsito nem distância.',
    pedidos: ['Organize estas entregas na melhor ordem: [COLE OS ENDEREÇOS]', 'Crie um checklist de saída para o motorista.', 'Crie um checklist de instalação em evento.'],
  },
  {
    id: 'administrativo',
    nome: 'Administrativo',
    setor: 'Documentos, prazos e cadastros',
    cor: '#7a6a58',
    resumo: 'Controla vencimento de documentos, cadastros incompletos e a cópia de segurança.',
    subsetores: [
      {
        nome: 'Documentos',
        tarefas: [
          { texto: 'Avisar documentos que vencem em até 30 dias', quem: 'virtual', quando: 'Todo dia' },
          { texto: 'Renovar e assinar', quem: 'voce', quando: 'No vencimento' },
        ],
      },
      {
        nome: 'Sistema e cadastros',
        tarefas: [
          { texto: 'Lembrar do backup e de cadastros sem telefone', quem: 'virtual', quando: 'Toda semana' },
          { texto: 'Contratar e treinar pessoas', quem: 'gente', quando: 'Quando precisar' },
        ],
      },
    ],
    alimentar: [
      { texto: 'Documentos e vencimentos (nesta tela)', quando: 'Uma vez, e ao renovar' },
      { texto: 'Backup', rota: 'config', quando: 'Toda semana' },
    ],
    limite: 'Lembra dos prazos. Dúvida de lei ou contrato é com contador ou advogado.',
    pedidos: ['Que documentos uma distribuidora de chopp precisa conferir?', 'Crie um modelo simples de recibo de entrega.', 'Escreva o passo a passo de uma tarefa para ensinar alguém.'],
  },
];

export const funcionario = (id: FuncionarioId) => FUNCIONARIOS.find((f) => f.id === id)!;

// ---------- Avisos ----------

export type PrioridadeAviso = 'alta' | 'media' | 'baixa';
export const PRIORIDADE_COR: Record<PrioridadeAviso, string> = { alta: '#d9445a', media: '#d4892a', baixa: '#8a8f98' };
export const PRIORIDADE_LABEL: Record<PrioridadeAviso, string> = { alta: 'Primeiro', media: 'Hoje', baixa: 'Quando der' };

export interface Aviso {
  id: string;
  de: FuncionarioId;
  prioridade: PrioridadeAviso;
  titulo: string;
  porque: string;
  /** Texto pronto. Com telefone, abre o WhatsApp já preenchido (a pessoa ainda aperta enviar). */
  mensagem?: string;
  telefone?: string;
  rota?: string;
  rotaLabel?: string;
  acao?: { label: string; run: () => string };
  /** Dias até voltar a avisar depois de "Já fiz", se a situação continuar igual. */
  voltaEm?: number;
}

type Dados = Pick<
  Collections,
  | 'contatos' | 'orcamentos' | 'leads' | 'lancamentos' | 'produtos' | 'postagens' | 'metricas' | 'tarefas' | 'focos' | 'projetos'
  | 'estoque' | 'barris' | 'servicos' | 'documentos'
>;

const ORDEM: Record<PrioridadeAviso, number> = { alta: 0, media: 1, baixa: 2 };
const diaLocal = (iso: string) => isoDate(new Date(iso));
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const mesmoNome = (a: string, b: string) => !!a.trim() && a.trim().toLowerCase() === b.trim().toLowerCase();
const aberto = (s: Servico) => s.status === 'agendado' || s.status === 'confirmado';
const primeiroNome = (nome: string) => nome.trim().split(' ')[0];
const oi = (nome: string) => (nome.trim() ? `Oi, ${primeiroNome(nome)}, tudo bem?` : 'Oi, tudo bem?');

const telefoneDe = (d: Dados, nome: string, contatoId?: string) =>
  (d.contatos.find((c) => c.id === contatoId) ?? d.contatos.find((c) => mesmoNome(c.nome, nome) || mesmoNome(c.empresa, nome)))?.telefone || undefined;

export const margemProduto = (p: Produto, cfg: Config) => (p.preco ? ((p.preco - p.custo - cfg.custoExtraUnidade) / p.preco) * 100 : 0);

/** Litros de cada item do estoque pedidos em um orçamento. */
export function litrosDoOrcamento(o: Orcamento, nomeProduto: string) {
  const nome = nomeProduto.trim().toLowerCase();
  if (!nome) return 0;
  return o.itens
    .filter((i) => ['l', 'litro', 'litros'].includes(i.unidade.trim().toLowerCase()) && i.descricao.toLowerCase().replace(/^chopp\s+/, '').trim() === nome)
    .reduce((s, i) => s + i.qtd, 0);
}

export const novoServico = (p: Partial<Servico> = {}): Omit<Servico, 'id' | 'createdAt' | 'updatedAt'> => ({
  tipo: 'entrega', clienteNome: '', telefone: '', endereco: '', cidade: 'Araçatuba', data: today(), detalhes: '', responsavel: '',
  barris: 0, repetirDias: 0, status: 'agendado', ...p,
});

/** Marca o serviço como feito e prepara o que vem depois: barris na rua, devolução ou próxima assepsia. */
export function concluirServico(s: Servico, dia = today()): string {
  updateItem('servicos', s.id, { status: 'feito', feitoEm: dia });
  if (s.tipo === 'entrega' && s.barris > 0) {
    addItem('barris', { clienteNome: s.clienteNome, telefone: s.telefone, qtd: s.barris, descricao: s.detalhes, saiuEm: dia, voltaEm: addDays(dia, 3) });
    return `Feito. ${plural(s.barris, 'barril anotado', 'barris anotados')} com o cliente`;
  }
  if (s.tipo === 'recolha' && s.barrilId) {
    updateItem('barris', s.barrilId, { devolvidoEm: dia });
    return 'Feito. Barris marcados como devolvidos';
  }
  if (s.repetirDias > 0) {
    const { id: _i, createdAt: _c, updatedAt: _u, feitoEm: _f, ...resto } = s;
    const data = addDays(dia, s.repetirDias);
    addItem('servicos', { ...resto, data, status: 'agendado' });
    return `Feito. Próxima marcada para ${fmtDate(data)}`;
  }
  return 'Marcado como feito';
}

export const roteiro = (lista: Servico[]) =>
  [...lista]
    .sort((a, b) => (a.hora ?? '99').localeCompare(b.hora ?? '99') || a.cidade.localeCompare(b.cidade))
    .map((s, i) =>
      [
        `${i + 1}. ${s.hora || 'Sem horário'} | ${TIPOS_SERVICO[s.tipo]} | ${s.clienteNome || 'Sem cliente'}`,
        `   ${[s.endereco || 'ENDEREÇO FALTANDO', s.cidade].filter(Boolean).join(', ')}`,
        s.detalhes && `   ${s.detalhes}`,
        s.telefone && `   Tel.: ${s.telefone}`,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n');

function pascoa(ano: number) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const x = h + l - 7 * m + 114;
  return isoDate(new Date(ano, Math.floor(x / 31) - 1, (x % 31) + 1));
}
/** n-ésimo dia da semana do mês (0 = domingo). */
const nDiaSemana = (ano: number, mes: number, dow: number, n: number) => {
  const d = new Date(ano, mes - 1, 1);
  return isoDate(new Date(ano, mes - 1, 1 + ((dow - d.getDay() + 7) % 7) + (n - 1) * 7));
};
export function datasFortes(ano: number) {
  return [
    { nome: 'Carnaval', data: addDays(pascoa(ano), -47) },
    { nome: 'Dia das Mães', data: nDiaSemana(ano, 5, 0, 2) },
    { nome: 'Dia dos Namorados', data: `${ano}-06-12` },
    { nome: 'São João', data: `${ano}-06-24` },
    { nome: 'Dia Internacional da Cerveja', data: nDiaSemana(ano, 8, 5, 1) },
    { nome: 'Dia dos Pais', data: nDiaSemana(ano, 8, 0, 2) },
    { nome: 'Natal', data: `${ano}-12-25` },
    { nome: 'Réveillon', data: `${ano}-12-31` },
  ];
}

type SemDono = Omit<Aviso, 'de'>;

function comercial(d: Dados, cfg: Config, hoje: string): SemDono[] {
  const out: SemDono[] = [];
  const assinatura = `Aqui é ${cfg.nomeUsuaria}, da ${cfg.empresa}.`;

  d.contatos
    .filter((c) => c.proximoContato && c.proximoContato <= hoje && !['fechado', 'perdido'].includes(c.etapa))
    .forEach((c) => {
      const nome = c.nome || c.empresa || 'cliente sem nome';
      const atraso = diffDays(hoje, c.proximoContato!);
      out.push({
        id: `retorno:${c.id}:${c.proximoContato}`,
        prioridade: atraso > 0 ? 'alta' : 'media',
        titulo: `Retornar para ${nome}`,
        porque: atraso > 0 ? `O retorno era em ${fmtDate(c.proximoContato)}. Atraso de ${plural(atraso, 'dia', 'dias')}.` : 'O retorno está marcado para hoje.',
        mensagem: `${oi(c.nome)} ${assinatura} Combinamos de conversar hoje. Você ainda tem interesse no chopp? Se quiser, me diga a data e a quantidade de pessoas que eu preparo a sugestão.`,
        telefone: c.telefone,
        rota: 'crm',
        acao: {
          label: 'Chamei, lembrar em 3 dias',
          run: () => {
            updateItem('contatos', c.id, {
              proximoContato: addDays(today(), 3),
              interacoes: [...c.interacoes, { id: Math.random().toString(36).slice(2), text: 'Mensagem de retorno enviada.', at: new Date().toISOString() }],
            });
            return 'Novo lembrete em 3 dias';
          },
        },
      });
    });

  d.orcamentos.forEach((o) => {
    const quem = o.clienteNome || 'cliente sem nome';
    const dias = diffDays(hoje, o.data);
    if (o.status === 'rascunho' && diffDays(hoje, diaLocal(o.createdAt)) >= 1)
      out.push({
        id: `rascunho:${o.id}`, prioridade: 'media', titulo: `Terminar o orçamento nº ${o.numero} (${quem})`,
        porque: 'Está em rascunho desde ' + fmtDate(diaLocal(o.createdAt)) + '. Se já enviou, mude a situação para “Enviado”.', rota: 'orcamentos', voltaEm: 2,
      });
    if (o.status !== 'enviado') return;
    const tel = telefoneDe(d, o.clienteNome, o.contatoId);
    const ref = o.titulo ? ` para ${o.titulo}` : '';
    if (o.validade < hoje)
      out.push({
        id: `orc-vencido:${o.id}:${o.validade}`, prioridade: 'media', titulo: `Orçamento nº ${o.numero} venceu (${quem})`,
        porque: `Valia até ${fmtDate(o.validade)} e soma ${brl(totais(o).total)}. Confira os preços antes de renovar, ou marque como recusado.`,
        mensagem: `${oi(o.clienteNome)} ${assinatura} O orçamento${ref} venceu. Quer que eu confira os valores e a disponibilidade e te mande um atualizado?`,
        telefone: tel, rota: 'orcamentos', voltaEm: 7,
      });
    else if (dias >= 3)
      out.push({
        id: `orc-3d:${o.id}`, prioridade: 'alta', titulo: `Segunda retomada: ${quem}`,
        porque: `O orçamento nº ${o.numero}, de ${brl(totais(o).total)}, está sem resposta há ${dias} dias.`,
        mensagem: `${oi(o.clienteNome)} ${assinatura} Passando para saber se ficou alguma dúvida sobre o orçamento${ref}. Ele vale até ${fmtDate(o.validade)}. Se quiser ajustar produto ou quantidade, me avise.`,
        telefone: tel, rota: 'orcamentos', voltaEm: 4,
      });
    else if (dias >= 1)
      out.push({
        id: `orc-1d:${o.id}`, prioridade: 'media', titulo: `Primeira retomada: ${quem}`,
        porque: `O orçamento nº ${o.numero}, de ${brl(totais(o).total)}, foi feito em ${fmtDate(o.data)}.`,
        mensagem: `${oi(o.clienteNome)} ${assinatura} Conseguiu ver o orçamento${ref}? Fico à disposição para tirar dúvidas.`,
        telefone: tel, rota: 'orcamentos', voltaEm: 2,
      });
  });

  d.servicos
    .filter((s) => s.tipo === 'entrega' && s.status === 'feito' && s.feitoEm && diffDays(hoje, s.feitoEm) >= 1 && diffDays(hoje, s.feitoEm) <= 7)
    .forEach((s) =>
      out.push({
        id: `posvenda:${s.id}`, prioridade: 'media', titulo: `Perguntar como foi para ${s.clienteNome || 'o cliente'}`,
        porque: `A entrega foi feita em ${fmtDate(s.feitoEm)}.`,
        mensagem: `${oi(s.clienteNome)} ${assinatura} Deu tudo certo com o chopp? Sua opinião nos ajuda a melhorar. Se puder, deixe também uma avaliação sincera no Google: ${LINK_AVALIACAO}`,
        telefone: s.telefone || telefoneDe(d, s.clienteNome), voltaEm: 30,
      }),
    );

  d.contatos
    .filter((c) => c.tipo === 'ponto_fixo' && c.etapa === 'fechado')
    .forEach((c) => {
      const ultima = d.lancamentos
        .filter((l) => l.tipo === 'receita' && l.data <= hoje && (mesmoNome(l.contatoNome, c.nome) || mesmoNome(l.contatoNome, c.empresa)))
        .reduce((m, l) => (l.data > m ? l.data : m), '');
      if (ultima && diffDays(hoje, ultima) >= 14)
        out.push({
          id: `parado:${c.id}:${ultima}`, prioridade: 'media', titulo: `${c.empresa || c.nome} parou de comprar`,
          porque: `A última venda lançada foi em ${fmtDate(ultima)}, há ${diffDays(hoje, ultima)} dias.`,
          mensagem: `${oi(c.nome)} ${assinatura} Como está o estoque de chopp por aí? Quer que eu já programe a próxima entrega?`,
          telefone: c.telefone, rota: 'crm', voltaEm: 7,
        });
    });

  const novos = d.leads.filter((l) => l.status === 'novo');
  if (novos.length)
    out.push({
      id: 'leads-novos', prioridade: 'baixa', titulo: `Chamar ${plural(novos.length, 'lead salvo', 'leads salvos')}`,
      porque: `Ainda sem contato: ${novos.slice(0, 3).map((l) => l.nome).join(', ')}${novos.length > 3 ? ' e outros' : ''}. A mensagem está pronta na tela Leads.`, rota: 'leads', voltaEm: 3,
    });
  const semPasso = d.contatos.filter((c) => !['fechado', 'perdido'].includes(c.etapa) && !c.proximoContato && !['fornecedor', 'parceiro'].includes(c.tipo));
  if (semPasso.length)
    out.push({
      id: 'sem-proximo-passo', prioridade: 'baixa', titulo: `Marcar o próximo contato de ${plural(semPasso.length, 'cliente', 'clientes')}`,
      porque: `Sem data, eu não consigo lembrar você: ${semPasso.slice(0, 3).map((c) => c.nome || c.empresa || 'sem nome').join(', ')}${semPasso.length > 3 ? ' e outros' : ''}.`, rota: 'crm', voltaEm: 3,
    });
  if (!d.contatos.length && !d.orcamentos.length)
    out.push({
      id: 'comercial-comecar', prioridade: 'baixa', titulo: 'Cadastre seus primeiros clientes', porque: 'Comece pelos 5 que mais compram. Com nome, telefone e próxima data, eu passo a lembrar você.', rota: 'crm', voltaEm: 7,
    });
  return out;
}

const lancadoNoFinanceiro = (d: Dados, o: Orcamento) => d.lancamentos.some((l) => new RegExp(`^Orçamento nº ${o.numero}(\\D|$)`).test(l.descricao));

function financeiro(d: Dados, cfg: Config, hoje: string): SemDono[] {
  const out: SemDono[] = [];
  const mes = monthKey(hoje);
  const dia = parseDate(hoje).getDate();

  d.lancamentos
    .filter((l) => !l.pago)
    .forEach((l) => {
      const venc = l.vencimento ?? l.data;
      const falta = diffDays(venc, hoje);
      const nome = l.descricao || l.categoria;
      if (l.tipo === 'despesa' && falta <= 3)
        out.push({
          id: `pagar:${l.id}:${venc}`, prioridade: falta <= 0 ? 'alta' : 'media',
          titulo: `${falta < 0 ? 'Conta vencida' : falta === 0 ? 'Pagar hoje' : 'Separar dinheiro para pagar'}: ${nome}`,
          porque: `${brl(l.valor)}, ${falta < 0 ? 'venceu' : 'vence'} em ${fmtDate(venc)}.`, rota: 'contabil', voltaEm: 1,
          acao: { label: 'Já paguei', run: () => (updateItem('lancamentos', l.id, { pago: true, dataPagamento: today() }), 'Marcado como pago') },
        });
      if (l.tipo === 'receita' && falta < 0)
        out.push({
          id: `cobrar:${l.id}:${venc}`, prioridade: 'alta', titulo: `Cobrar ${l.contatoNome || nome}`,
          porque: `${brl(l.valor)}, venceu em ${fmtDate(venc)} (${plural(-falta, 'dia', 'dias')}). Confira o Pix antes de enviar.`,
          mensagem: `${oi(l.contatoNome)} Aqui é ${cfg.nomeUsuaria}, da ${cfg.empresa}. Vi aqui um valor de ${brl(l.valor)} com vencimento em ${fmtDate(venc)} (${nome}). Se já pagou, me mande o comprovante, por favor. Se não, qual o melhor dia para acertarmos?`,
          telefone: telefoneDe(d, l.contatoNome), rota: 'contabil', voltaEm: 3,
          acao: { label: 'Já recebi', run: () => (updateItem('lancamentos', l.id, { pago: true, dataPagamento: today() }), 'Marcado como recebido') },
        });
    });

  d.orcamentos.forEach((o) => {
    const t = totais(o);
    if (['rascunho', 'enviado'].includes(o.status) && t.total > 0 && t.margem < cfg.margemMinima)
      out.push({
        id: `margem-orc:${o.id}:${Math.round(t.margem * 10)}`, prioridade: 'alta', titulo: `Orçamento nº ${o.numero} está com margem baixa`,
        porque: `A margem é ${pct(t.margem)}. O mínimo da ${cfg.empresa} é ${pct(cfg.margemMinima, 0)}. De cada R$ 100 vendidos, sobram ${brl(t.margem)} depois do custo.`, rota: 'orcamentos', voltaEm: 7,
      });
    if (o.status === 'aprovado' && t.total > 0 && !lancadoNoFinanceiro(d, o))
      out.push({
        id: `lancar:${o.id}`, prioridade: 'media', titulo: `Lançar a venda do orçamento nº ${o.numero}`,
        porque: `${o.clienteNome || 'O cliente'} aprovou ${brl(t.total)}, mas o valor ainda não está no Contábil.`, voltaEm: 30,
        acao: {
          label: 'Lançar em “a receber”',
          run: () => {
            addItem('lancamentos', novoLanc({
              descricao: `Orçamento nº ${o.numero} — ${o.titulo || o.clienteNome}`, valor: t.total, pago: false, dataPagamento: undefined, vencimento: today(), contatoNome: o.clienteNome,
            }));
            return 'Lançado. Confira o vencimento no Contábil';
          },
        },
      });
  });

  const fracos = d.produtos.filter((p) => p.preco > 0 && margemProduto(p, cfg) < cfg.margemMinima);
  if (fracos.length)
    out.push({
      id: `margem-prod:${fracos.map((p) => p.id + p.preco + p.custo).join()}`, prioridade: 'media', titulo: `Rever preço: ${fracos.map((p) => p.nome).join(', ')}`,
      porque: `A margem está abaixo de ${pct(cfg.margemMinima, 0)}, já contando ${brl(cfg.custoExtraUnidade)} de custo extra por litro.`, rota: 'contabil', voltaEm: 14,
    });

  const saldo = d.lancamentos
    .filter((l) => l.pago && (l.dataPagamento ?? l.data).startsWith(mes))
    .reduce((s, l) => s + (l.tipo === 'receita' ? l.valor : -l.valor), 0);
  if (saldo < 0)
    out.push({ id: `saldo:${mes}`, prioridade: 'alta', titulo: 'Este mês saiu mais do que entrou', porque: `Pelo que foi lançado, a diferença é de ${brl(-saldo)}. Veja se falta lançar alguma venda.`, rota: 'contabil', voltaEm: 3 });

  const fatAno = d.lancamentos.filter((l) => l.tipo === 'receita' && l.data.startsWith(hoje.slice(0, 4))).reduce((s, l) => s + l.valor, 0);
  const uso = cfg.limiteMei ? (fatAno / cfg.limiteMei) * 100 : 0;
  if (uso >= 80)
    out.push({
      id: `mei:${mes}`, prioridade: 'alta', titulo: uso >= 100 ? 'As vendas passaram do limite do MEI' : 'Limite do MEI chegando',
      porque: `${brl(fatAno)} lançados no ano, ou ${pct(uso, 0)} do limite de ${brl(cfg.limiteMei)}. Leve esses números a um contador.`, rota: 'contabil', voltaEm: 15,
    });

  if (!cfg.dasPagos.includes(mes) && dia >= 10)
    out.push({
      id: `das:${mes}`, prioridade: dia >= 18 ? 'alta' : 'media', titulo: dia > 20 ? 'DAS deste mês não está marcado como pago' : 'Pagar o DAS até o dia 20',
      porque: dia > 20 ? 'Venceu no dia 20. Se já pagou, marque para eu parar de avisar.' : 'É a guia mensal do MEI.', rota: 'contabil', voltaEm: 2,
      acao: { label: 'Já paguei', run: () => { marcarDas(mes); return 'DAS marcado como pago'; } },
    });

  const anterior = monthKey(addDays(mes + '-01', -1));
  const feitos = cfg.checklistContador[anterior]?.length ?? 0;
  if (dia <= 10 && feitos < CHECKLIST_CONTADOR.length && d.lancamentos.some((l) => l.data.startsWith(anterior)))
    out.push({ id: `fechamento:${anterior}`, prioridade: 'media', titulo: `Fechar ${fmtMonth(anterior).toLowerCase()}`, porque: `O checklist está em ${feitos} de ${CHECKLIST_CONTADOR.length}.`, rota: 'contabil', voltaEm: 2 });

  const ultimo = d.lancamentos.reduce((m, l) => (diaLocal(l.createdAt) > m ? diaLocal(l.createdAt) : m), '');
  if (!ultimo) out.push({ id: 'caixa-comecar', prioridade: 'media', titulo: 'Lance as vendas e os gastos de hoje', porque: 'Ainda não tenho nenhum lançamento. Sem isso, não sei quanto entrou nem quanto sobrou.', rota: 'contabil', voltaEm: 1 });
  else if (diffDays(hoje, ultimo) >= 2)
    out.push({ id: `caixa:${ultimo}`, prioridade: 'media', titulo: 'Atualize o caixa', porque: `O último lançamento foi feito em ${fmtDate(ultimo)}. Meus avisos dependem disso.`, rota: 'contabil', voltaEm: 1 });
  return out;
}

function marketing(d: Dados, _cfg: Config, hoje: string): SemDono[] {
  const out: SemDono[] = [];
  const pend = d.postagens.filter((p) => p.status !== 'publicado');
  const nome = (t: string) => t || 'post sem título';

  pend.filter((p) => p.status === 'aprovacao').forEach((p) =>
    out.push({
      id: `aprovar:${p.id}`, prioridade: 'media', titulo: `Aprovar: ${nome(p.titulo)}`, porque: p.data ? `Está marcado para ${fmtDate(p.data)}.` : 'Está esperando a sua aprovação.', rota: 'postagens', voltaEm: 2,
      acao: { label: 'Aprovar', run: () => (updateItem('postagens', p.id, { status: 'agendado' }), 'Aprovado. A publicação continua com você') },
    }),
  );
  pend.filter((p) => p.data && p.data <= hoje && p.status !== 'aprovacao').forEach((p) => {
    const atraso = diffDays(hoje, p.data!);
    out.push({
      id: `publicar:${p.id}:${p.data}`, prioridade: atraso === 0 ? 'alta' : 'media', titulo: `${atraso === 0 ? 'Publicar hoje' : 'Post atrasado'}: ${nome(p.titulo)}`,
      porque: atraso === 0 ? `Horário: ${p.hora || 'não definido'}. Confirme preço e estoque antes.` : `Era para ${fmtDate(p.data)}. Publique, mude a data ou apague.`,
      mensagem: p.legenda || undefined, rota: 'postagens', voltaEm: 1,
      acao: { label: 'Já publiquei', run: () => (updateItem('postagens', p.id, { status: 'publicado' }), 'Marcado como publicado') },
    });
  });
  pend.filter((p) => p.data && diffDays(p.data, hoje) >= 1 && diffDays(p.data, hoje) <= 2).forEach((p) => {
    const falta = [!p.legenda.trim() && 'legenda', !p.midias.length && 'foto ou vídeo'].filter(Boolean);
    if (falta.length)
      out.push({ id: `falta:${p.id}:${falta.length}`, prioridade: 'media', titulo: `Falta ${falta.join(' e ')}: ${nome(p.titulo)}`, porque: `O post sai em ${fmtDate(p.data)}.`, rota: 'postagens', voltaEm: 1 });
  });

  const semana = pend.filter((p) => p.data && diffDays(p.data, hoje) >= 0 && diffDays(p.data, hoje) <= 7).length;
  if (semana < 3) {
    const usados = new Set(d.postagens.map((p) => p.titulo));
    const livres = IDEIAS_POST.filter((i) => !usados.has(i.titulo));
    const criar = livres.slice(0, 3 - semana);
    out.push({
      id: `semana-vazia:${startOfWeek(hoje)}`, prioridade: 'media', titulo: 'Os próximos 7 dias têm poucos posts',
      porque: `${semana === 0 ? 'Não há nenhum programado' : `Há só ${semana}`}. A sugestão é ter 3 por semana.${criar.length ? ` Posso criar: ${criar.map((i) => i.titulo).join('; ')}` : ' Minhas ideias prontas acabaram. Use “Pedir à Claude” para criar novas.'}`,
      rota: 'postagens', voltaEm: 7,
      acao: criar.length
        ? {
            label: `Criar ${plural(criar.length, 'rascunho', 'rascunhos')}`,
            run: () => {
              criar.forEach((i, n) => addItem('postagens', novaPostagem({ ...i, proporcao: i.formato === 'reels' || i.formato === 'story' ? '9:16' : '4:5', data: addDays(today(), 2 + n * 2), hora: '18:00', status: 'roteiro' })));
              return 'Rascunhos criados em Postagens';
            },
          }
        : undefined,
    });
  }

  const ano = Number(hoje.slice(0, 4));
  [...datasFortes(ano), ...datasFortes(ano + 1)]
    .filter((x) => diffDays(x.data, hoje) >= 0 && diffDays(x.data, hoje) <= 21)
    .forEach((x) =>
      out.push({
        id: `data:${x.nome}:${x.data}`, prioridade: diffDays(x.data, hoje) <= 7 ? 'media' : 'baixa', titulo: `${x.nome} é em ${fmtDate(x.data)}`,
        porque: 'Confirme estoque e agenda de entregas antes de divulgar.', rota: 'postagens', voltaEm: 30,
        acao: {
          label: 'Criar post da data',
          run: () => {
            const data = addDays(x.data, -5) > today() ? addDays(x.data, -5) : today();
            addItem('postagens', novaPostagem({ titulo: `${x.nome}: garanta o seu chopp`, data, hora: '18:00', status: 'ideia', pilar: 'Datas comemorativas', objetivo: 'Gerar pedidos para a data', cta: 'Chame no WhatsApp (18) 99630-5019' }));
            return 'Ideia criada em Postagens';
          },
        },
      }),
    );

  const anterior = monthKey(addDays(hoje.slice(0, 7) + '-01', -1));
  if (!d.metricas.some((m) => m.periodo === anterior && Object.keys(m.valores).length))
    out.push({ id: `metricas:${anterior}`, prioridade: 'baixa', titulo: `Anote os números de ${fmtMonth(anterior).toLowerCase()}`, porque: 'Com alcance, conversas e vendas, dá para saber o que trouxe cliente.', rota: 'metricas', voltaEm: 7 });
  return out;
}

function estoque(d: Dados, cfg: Config, hoje: string): SemDono[] {
  const out: SemDono[] = [];
  const rota = 'equipe/estoque/alimentar';
  if (!d.estoque.length)
    out.push({
      id: 'estoque-comecar', prioridade: 'media', titulo: 'Monte a lista do estoque', porque: 'Eu coloco os chopps da sua tabela de preços e o gás. Depois você conta e digita quanto tem.', voltaEm: 7,
      acao: {
        label: 'Montar a lista',
        run: () => {
          getCol('produtos').forEach((p) => addItem('estoque', { nome: p.nome, tipo: 'chopp', unidade: 'L', qtd: 0, minimo: 0 }));
          addItem('estoque', { nome: 'Cilindro de gás (CO₂)', tipo: 'insumo', unidade: 'un', qtd: 0, minimo: 1 });
          return 'Lista pronta. Agora falta contar';
        },
      },
    });

  const proximas = d.servicos.filter((s) => s.tipo === 'entrega' && aberto(s) && s.orcamentoId && diffDays(s.data, hoje) <= 7);
  const pedidos = proximas.map((s) => d.orcamentos.find((o) => o.id === s.orcamentoId)).filter((o): o is Orcamento => !!o);
  const contados = d.estoque.filter((e) => e.contadoEm);
  const comprar: string[] = [];
  let faltaPedido = false;
  contados.forEach((e) => {
    const reservado = e.tipo === 'chopp' ? pedidos.reduce((s, o) => s + litrosDoOrcamento(o, e.nome), 0) : 0;
    const sobra = e.qtd - reservado;
    if (sobra < 0) faltaPedido = true;
    if (sobra < 0 || (e.minimo > 0 && sobra < e.minimo))
      comprar.push(`• ${e.nome}: tem ${num(e.qtd)} ${e.unidade}${reservado ? `, reservado ${num(reservado)}` : ''}, comprar pelo menos ${num(e.minimo - sobra)} ${e.unidade}`);
  });
  if (comprar.length)
    out.push({
      id: `comprar:${comprar.join()}`, prioridade: faltaPedido ? 'alta' : 'media', titulo: `Comprar ${plural(comprar.length, 'item', 'itens')}`,
      porque: faltaPedido ? 'O estoque não cobre as entregas dos próximos 7 dias.' : 'O estoque está abaixo do mínimo que você definiu.',
      mensagem: `Lista de compra ${cfg.empresa}, ${fmtDate(hoje)}\n${comprar.join('\n')}`, rota, voltaEm: 2,
    });

  d.estoque.filter((e) => e.qtd > 0 && e.validade && diffDays(e.validade, hoje) <= 15).forEach((e) =>
    out.push({
      id: `validade:${e.id}:${e.validade}`, prioridade: e.validade! < hoje ? 'alta' : 'media', titulo: `${e.nome} ${e.validade! < hoje ? 'está vencido' : 'vence logo'}`,
      porque: `Validade: ${fmtDate(e.validade)}. ${e.validade! < hoje ? 'Separe e não venda.' : 'Coloque esse na frente dos outros.'}`, rota, voltaEm: 3,
    }),
  );

  const recolhas = new Set(d.servicos.filter((s) => s.tipo === 'recolha' && aberto(s)).map((s) => s.barrilId));
  d.barris.filter((b) => !b.devolvidoEm && b.voltaEm && b.voltaEm < hoje && !recolhas.has(b.id)).forEach((b) =>
    out.push({
      id: `barril:${b.id}:${b.voltaEm}`, prioridade: diffDays(hoje, b.voltaEm!) > 7 ? 'alta' : 'media', titulo: `Buscar ${plural(b.qtd, 'barril', 'barris')} com ${b.clienteNome || 'cliente sem nome'}`,
      porque: `Saiu em ${fmtDate(b.saiuEm)} e devia voltar em ${fmtDate(b.voltaEm)}.`,
      mensagem: `${oi(b.clienteNome)} Aqui é ${cfg.nomeUsuaria}, da ${cfg.empresa}. ${b.qtd === 1 ? 'O barril já está vazio' : `Os ${b.qtd} barris já estão vazios`}? Qual o melhor horário para passarmos aí e recolher?`,
      telefone: b.telefone || telefoneDe(d, b.clienteNome), rota, voltaEm: 2,
      acao: {
        label: 'Marcar recolha amanhã',
        run: () => {
          const entrega = getCol('servicos').filter((s) => s.tipo === 'entrega' && mesmoNome(s.clienteNome, b.clienteNome)).pop();
          addItem('servicos', novoServico({ tipo: 'recolha', clienteNome: b.clienteNome, telefone: b.telefone, endereco: entrega?.endereco ?? '', cidade: entrega?.cidade ?? 'Araçatuba', data: addDays(today(), 1), detalhes: `Recolher ${plural(b.qtd, 'barril', 'barris')}`, barrilId: b.id }));
          return 'Recolha marcada em Rotas';
        },
      },
    }),
  );

  d.servicos.filter((s) => s.tipo === 'entrega' && s.status === 'feito' && s.orcamentoId && !s.baixado).forEach((s) => {
    const o = d.orcamentos.find((x) => x.id === s.orcamentoId);
    const saidas = o ? contados.map((e) => ({ e, l: litrosDoOrcamento(o, e.nome) })).filter((x) => x.l > 0) : [];
    if (saidas.length)
      out.push({
        id: `baixa:${s.id}`, prioridade: 'media', titulo: `Tirar do estoque a entrega de ${s.clienteNome || 'cliente'}`, porque: saidas.map((x) => `${num(x.l)} L de ${x.e.nome}`).join(', ') + '. Se você já contou depois da entrega, toque em “Não precisa”.', voltaEm: 60,
        acao: {
          label: 'Dar baixa',
          run: () => {
            saidas.forEach(({ e, l }) => {
              const atual = getCol('estoque').find((x) => x.id === e.id);
              if (atual) updateItem('estoque', e.id, { qtd: Math.max(0, atual.qtd - l) });
            });
            updateItem('servicos', s.id, { baixado: true });
            return 'Estoque atualizado';
          },
        },
      });
  });

  d.servicos.filter((s) => s.tipo === 'entrega' && s.status === 'feito' && !s.barris && s.feitoEm && diffDays(hoje, s.feitoEm) <= 7 && !d.barris.some((b) => mesmoNome(b.clienteNome, s.clienteNome) && b.saiuEm >= s.feitoEm!)).forEach((s) =>
    out.push({ id: `ficaram:${s.id}`, prioridade: 'media', titulo: `Ficou barril com ${s.clienteNome || 'o cliente'}?`, porque: `A entrega de ${fmtDate(s.feitoEm)} não tem barris anotados. Se ficou algum, anote para eu cobrar a volta.`, rota, voltaEm: 60 }),
  );

  const ultima = d.estoque.reduce((m, e) => (e.contadoEm && e.contadoEm > m ? e.contadoEm : m), '');
  if (d.estoque.length && !ultima) out.push({ id: 'contar-primeira', prioridade: 'media', titulo: 'Faça a primeira contagem', porque: 'Conte os barris cheios, digite quanto tem e qual é o mínimo de cada um.', rota, voltaEm: 1 });
  else if (ultima && diffDays(hoje, ultima) >= 7) out.push({ id: `contar:${ultima}`, prioridade: 'media', titulo: 'Hora de contar o estoque', porque: `A última contagem foi em ${fmtDate(ultima)}.`, rota, voltaEm: 2 });
  return out;
}

function rotas(d: Dados, cfg: Config, hoje: string): SemDono[] {
  const out: SemDono[] = [];
  const rota = 'equipe/rotas/alimentar';
  const abertos = d.servicos.filter(aberto);
  const deHoje = abertos.filter((s) => s.data === hoje);
  const amanha = addDays(hoje, 1);
  if (deHoje.length)
    out.push({
      id: `roteiro:${hoje}:${deHoje.map((s) => s.id).join()}`, prioridade: 'alta', titulo: `Rota de hoje: ${plural(deHoje.length, 'parada', 'paradas')}`,
      porque: 'Lista por horário, pronta para mandar a quem vai fazer a rota.', mensagem: `Rota ${fmtDate(hoje)}\n\n${roteiro(deHoje)}`, rota,
    });
  abertos.filter((s) => s.data === amanha && s.status === 'agendado').forEach((s) =>
    out.push({
      id: `confirmar:${s.id}:${s.data}`, prioridade: 'media', titulo: `Confirmar amanhã: ${s.clienteNome || 'cliente sem nome'}`,
      porque: `${TIPOS_SERVICO[s.tipo]}${s.hora ? ` às ${s.hora}` : ', sem horário definido'}.`,
      mensagem: `${oi(s.clienteNome)} Aqui é ${cfg.nomeUsuaria}, da ${cfg.empresa}. Posso confirmar ${{ entrega: 'a entrega', recolha: 'a retirada dos barris', instalacao: 'a instalação', assepsia: 'a limpeza do equipamento', manutencao: 'a manutenção', visita: 'a visita' }[s.tipo]} amanhã, ${fmtDate(s.data)}${s.hora ? `, às ${s.hora}` : ''}?${s.endereco ? ` Endereço: ${s.endereco}, ${s.cidade}.` : ' Pode me passar o endereço completo?'} Quem vai receber?`,
      telefone: s.telefone || telefoneDe(d, s.clienteNome), rota, voltaEm: 1,
      acao: { label: 'Cliente confirmou', run: () => (updateItem('servicos', s.id, { status: 'confirmado' }), 'Confirmado') },
    }),
  );
  abertos.filter((s) => s.data < hoje).forEach((s) =>
    out.push({
      id: `feito?:${s.id}:${s.data}`, prioridade: 'alta', titulo: `Foi feito? ${TIPOS_SERVICO[s.tipo]} de ${s.clienteNome || 'cliente sem nome'}`, porque: `Estava marcado para ${fmtDate(s.data)}. Se não foi, mude a data.`, rota, voltaEm: 1,
      acao: { label: 'Sim, foi feito', run: () => concluirServico(s, s.data) },
    }),
  );
  abertos.filter((s) => !s.endereco.trim() && diffDays(s.data, hoje) >= 0 && diffDays(s.data, hoje) <= 2).forEach((s) =>
    out.push({ id: `endereco:${s.id}`, prioridade: 'alta', titulo: `Falta o endereço de ${s.clienteNome || 'um cliente'}`, porque: `${TIPOS_SERVICO[s.tipo]} em ${fmtDate(s.data)}.`, rota, voltaEm: 1 }),
  );
  d.orcamentos
    .filter((o) => o.status === 'aprovado' && diffDays(hoje, o.data) <= 60 && !d.servicos.some((s) => s.orcamentoId === o.id && s.status !== 'cancelado'))
    .forEach((o) =>
      out.push({
        id: `agendar:${o.id}`, prioridade: 'alta', titulo: `Agendar a entrega de ${o.clienteNome || `orçamento nº ${o.numero}`}`, porque: `O orçamento nº ${o.numero} foi aprovado e ainda não tem entrega marcada. Confira data, horário e endereço depois de criar.`, voltaEm: 60,
        acao: {
          label: 'Criar entrega',
          run: () => {
            const c = d.contatos.find((x) => x.id === o.contatoId);
            addItem('servicos', novoServico({ clienteNome: o.clienteNome, telefone: telefoneDe(d, o.clienteNome, o.contatoId) ?? '', cidade: c?.cidade || 'Araçatuba', data: addDays(today(), 1), detalhes: o.itens.map((i) => `${num(i.qtd)} ${i.unidade} ${i.descricao}`).join(', '), orcamentoId: o.id }));
            return 'Entrega criada para amanhã. Ajuste a data e o endereço';
          },
        },
      }),
    );
  const semLimpeza = d.contatos.filter((c) => c.tipo === 'ponto_fixo' && c.etapa === 'fechado' && !d.servicos.some((s) => s.tipo === 'assepsia' && aberto(s) && (mesmoNome(s.clienteNome, c.nome) || mesmoNome(s.clienteNome, c.empresa))));
  if (semLimpeza.length)
    out.push({ id: `assepsia:${semLimpeza.map((c) => c.id).join()}`, prioridade: 'baixa', titulo: `${plural(semLimpeza.length, 'ponto fixo', 'pontos fixos')} sem assepsia marcada`, porque: semLimpeza.map((c) => c.empresa || c.nome).slice(0, 4).join(', ') + '. Marque a data e de quantos em quantos dias repete.', rota, voltaEm: 7 });
  if (!d.servicos.length) out.push({ id: 'rotas-comecar', prioridade: 'baixa', titulo: 'Anote as próximas entregas', porque: 'Com data, horário e endereço, eu monto a rota e escrevo as confirmações.', rota, voltaEm: 3 });
  return out;
}

const DOCS_INICIAIS: [string, string][] = [
  ['Certificado do MEI (CCMEI)', 'Empresa'], ['Alvará ou licença de funcionamento', 'Licenças'], ['Documento do veículo', 'Veículo'],
  ['CNH de quem dirige', 'Veículo'], ['Seguro do veículo', 'Seguro'], ['Contratos com pontos fixos', 'Contratos'],
];

function administrativo(d: Dados, cfg: Config, hoje: string): SemDono[] {
  const out: SemDono[] = [];
  const rota = 'equipe/administrativo/alimentar';
  if (!d.documentos.length)
    out.push({
      id: 'docs-comecar', prioridade: 'baixa', titulo: 'Monte a lista de documentos', porque: 'Eu crio uma lista inicial. Você apaga o que não se aplica e preenche os vencimentos.', voltaEm: 7,
      acao: { label: 'Criar a lista', run: () => { DOCS_INICIAIS.forEach(([nome, categoria]) => addItem('documentos', { nome, categoria, semVencimento: categoria === 'Empresa', notas: '' })); return 'Lista criada'; } },
    });
  d.documentos.filter((x) => !x.semVencimento && x.vencimento && diffDays(x.vencimento, hoje) <= 30).forEach((x) => {
    const falta = diffDays(x.vencimento!, hoje);
    out.push({
      id: `doc:${x.id}:${x.vencimento}`, prioridade: falta <= 7 ? 'alta' : 'media', titulo: `${x.nome || 'Documento'} ${falta < 0 ? 'venceu' : 'vence logo'}`,
      porque: `Vencimento: ${fmtDate(x.vencimento)}. Depois de renovar, coloque a nova data.`, rota, voltaEm: 5,
    });
  });
  const semData = d.documentos.filter((x) => !x.semVencimento && !x.vencimento);
  if (semData.length) out.push({ id: 'docs-sem-data', prioridade: 'baixa', titulo: `Preencher o vencimento de ${plural(semData.length, 'documento', 'documentos')}`, porque: semData.slice(0, 3).map((x) => x.nome || 'sem nome').join(', ') + (semData.length > 3 ? ' e outros.' : '.'), rota, voltaEm: 5 });

  const temDados = d.lancamentos.length + d.contatos.length + d.orcamentos.length + d.servicos.length > 0 || d.tarefas.length > 3;
  if (temDados && (!cfg.ultimoBackup || diffDays(hoje, diaLocal(cfg.ultimoBackup)) >= 7))
    out.push({ id: 'backup', prioridade: 'media', titulo: 'Fazer a cópia de segurança', porque: `Os dados ficam só neste aparelho. ${cfg.ultimoBackup ? `A última cópia foi em ${fmtDate(diaLocal(cfg.ultimoBackup))}.` : 'Você ainda não fez nenhuma cópia.'}`, rota: 'config', voltaEm: 2 });

  const semTel = d.contatos.filter((c) => !c.telefone.trim() && !['perdido'].includes(c.etapa));
  if (semTel.length) out.push({ id: 'sem-telefone', prioridade: 'baixa', titulo: `Completar o telefone de ${plural(semTel.length, 'contato', 'contatos')}`, porque: semTel.slice(0, 3).map((c) => c.nome || c.empresa || 'sem nome').join(', ') + (semTel.length > 3 ? ' e outros.' : '.'), rota: 'crm', voltaEm: 7 });

  const mes = Number(hoje.slice(5, 7));
  const ano = Number(hoje.slice(0, 4));
  if (mes <= 5) out.push({ id: `dasn:${ano}`, prioridade: mes === 5 ? 'alta' : 'baixa', titulo: 'Declaração anual do MEI', porque: `O prazo é 31 de maio. Ela informa as vendas de ${ano - 1}. Converse antes com um contador se passou do limite.`, rota: 'contabil', voltaEm: 300 });
  return out;
}

function gerente(d: Dados, cfg: Config, hoje: string): SemDono[] {
  const out: SemDono[] = [];
  const atrasadas = d.tarefas.filter((t) => t.status !== 'feito' && t.prazo && t.prazo < hoje);
  if (atrasadas.length)
    out.push({ id: `tarefas:${hoje}`, prioridade: 'media', titulo: `${plural(atrasadas.length, 'tarefa atrasada', 'tarefas atrasadas')}`, porque: `${atrasadas.slice(0, 3).map((t) => t.titulo).join(', ')}. Faça, mude a data ou apague.`, rota: 'tarefas', voltaEm: 1 });
  d.projetos.filter((p) => !p.arquivado).forEach((p) =>
    p.aprovacoes.filter((a) => a.status === 'pendente').forEach((a) => out.push({ id: `aprovacao:${a.id}`, prioridade: 'media', titulo: `Aprovação parada: ${a.titulo || 'sem título'}`, porque: `Projeto ${p.nome}.`, rota: `projetos/${p.id}`, voltaEm: 2 })),
  );
  if (!d.focos.find((f) => f.semana === startOfWeek(hoje))?.prioridades.length)
    out.push({ id: `foco:${startOfWeek(hoje)}`, prioridade: 'baixa', titulo: 'Escolha o foco da semana', porque: 'Anote até 3 prioridades. Fica mais fácil dizer não ao resto.', rota: 'rotina', voltaEm: 7 });
  if (!cfg.metaFaturamentoMes) out.push({ id: `meta:${monthKey(hoje)}`, prioridade: 'baixa', titulo: 'Defina a meta de vendas do mês', porque: 'Com a meta, eu mostro quanto falta e quanto vender por dia.', rota: 'equipe/gerente/alimentar', voltaEm: 7 });
  return out;
}

const REGRAS: Record<FuncionarioId, (d: Dados, cfg: Config, hoje: string) => SemDono[]> = { gerente, comercial, financeiro, marketing, estoque, rotas, administrativo };

export function trabalhar(d: Dados, cfg: Config, hoje: string): Aviso[] {
  return FUNCIONARIOS.filter((f) => !cfg.equipeFolga.includes(f.id))
    .flatMap((f) => REGRAS[f.id](d, cfg, hoje).map((a) => ({ ...a, de: f.id })))
    .sort((a, b) => ORDEM[a.prioridade] - ORDEM[b.prioridade]);
}

function marcarDas(mes: string) {
  const c = getConfig();
  if (!c.dasPagos.includes(mes)) setConfig({ dasPagos: [...c.dasPagos, mes] });
}

/** Esconde o aviso pelo tempo certo: "feito" volta se nada mudar, "adiado" volta amanhã. */
export function decidir(a: Aviso, decisao: 'feito' | 'adiado' | 'dispensado') {
  const dias = decisao === 'adiado' ? 1 : decisao === 'feito' ? a.voltaEm ?? 1 : 60;
  addItem('decisoesEquipe', { avisoId: a.id, funcionario: a.de, titulo: a.titulo, decisao, em: today(), ate: addDays(today(), dias) });
}

/** Avisos da equipe que ainda esperam uma decisão. */
export function useEquipe() {
  const cfg = useConfig();
  const contatos = useCol('contatos');
  const orcamentos = useCol('orcamentos');
  const leads = useCol('leads');
  const lancamentos = useCol('lancamentos');
  const produtos = useCol('produtos');
  const postagens = useCol('postagens');
  const metricas = useCol('metricas');
  const tarefas = useCol('tarefas');
  const focos = useCol('focos');
  const projetos = useCol('projetos');
  const itens = useCol('estoque');
  const barris = useCol('barris');
  const servicos = useCol('servicos');
  const documentos = useCol('documentos');
  const decisoes = useCol('decisoesEquipe');
  const hoje = today();

  const todos = useMemo(
    () => trabalhar({ contatos, orcamentos, leads, lancamentos, produtos, postagens, metricas, tarefas, focos, projetos, estoque: itens, barris, servicos, documentos }, cfg, hoje),
    [contatos, orcamentos, leads, lancamentos, produtos, postagens, metricas, tarefas, focos, projetos, itens, barris, servicos, documentos, cfg, hoje],
  );
  const avisos = useMemo(() => {
    const escondidos = new Set(decisoes.filter((x) => x.ate > hoje).map((x) => x.avisoId));
    return todos.filter((a) => !escondidos.has(a.id));
  }, [todos, decisoes, hoje]);

  const mes = monthKey(hoje);
  const vendasMes = lancamentos.filter((l) => l.tipo === 'receita' && l.data.startsWith(mes)).reduce((s, l) => s + l.valor, 0);
  return { avisos, decisoes, vendasMes };
}

/** Texto para colar em uma conversa com a Claude, já com a função, as regras e a situação atual. */
export function textoParaClaude(f: Funcionario, avisos: Aviso[], cfg: Config, vendasMes: number, pedido: string) {
  const fila = avisos.filter((a) => f.id === 'gerente' || a.de === f.id).slice(0, 15);
  return [
    `Você é o funcionário virtual "${f.nome}" (${f.setor}) da ${cfg.empresa}, distribuidora de chopp em barris em Araçatuba/SP, que atende pontos fixos e eventos.`,
    `Sua função: ${f.resumo}`,
    '',
    'Regras:',
    '- Responda em português do Brasil, com palavras simples e passos curtos.',
    '- Não invente números, clientes, preços ou estoque. Se faltar dado, diga qual.',
    `- Margem mínima: ${cfg.margemMinima}%. Não sugira desconto sem checar a margem.`,
    '- Não ofereça aluguel de chopeira. Não use hashtags em legendas.',
    `- ${f.limite}`,
    '',
    `Hoje é ${fmtDate(today())}.`,
    ...(f.id === 'gerente' || f.id === 'financeiro' ? [`Vendas lançadas no mês: ${brl(vendasMes)}.${cfg.metaFaturamentoMes ? ` Meta: ${brl(cfg.metaFaturamentoMes)}.` : ''}`] : []),
    fila.length ? 'Pendências no meu painel:' : 'Não há pendências no meu painel.',
    ...fila.map((a) => `- ${a.titulo}${/[?!.]$/.test(a.titulo) ? '' : '.'} ${a.porque}`),
    '',
    `Meu pedido: ${pedido.trim() || '[ESCREVA AQUI O QUE VOCÊ PRECISA]'}`,
  ].join('\n');
}
