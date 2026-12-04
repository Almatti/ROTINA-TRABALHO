import { useState } from 'react';
import { ArrowLeft, ClipboardList, Copy, Dumbbell, FolderPlus, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol } from '../data/store';
import type { Area, Briefing } from '../data/types';
import { AREAS_TREINO, MODELOS, TIPOS_BRIEFING, gerarBriefingTreino, type AreaTreino, modeloDe, respostasDoTreino, type BriefingTreino, type TipoBriefing } from '../lib/briefing';
import { brl, copyText, fmtDate } from '../lib/format';
import { go } from '../lib/nav';
import { Attachments, Badge, CheckListEditor, Empty, Field, PageHeader, Progress, Select, Tabs, confirmar, toast } from '../components/ui';
import { novoProjeto } from './Projetos';

const AREA_DO_TIPO: Record<TipoBriefing, Area> = {
  social: 'social', branding: 'branding', campanha: 'marketing', design: 'design', evento: 'trade', site: 'marketing', uiux: 'design', contabil: 'contabil',
};

export function novoBriefing(p: Partial<Briefing> = {}): Omit<Briefing, 'id' | 'createdAt' | 'updatedAt'> {
  return { titulo: 'Novo briefing', tipo: 'social', cliente: '', ficticio: false, status: 'rascunho', respostas: {}, extras: [], anexos: [], ...p };
}

export function progressoBriefing(b: Briefing) {
  const ids = modeloDe(b.tipo).secoes.flatMap((s) => s.perguntas.map((q) => q.id));
  const feitas = ids.filter((id) => (b.respostas[id] ?? '').trim()).length;
  return { feitas, total: ids.length };
}

export function briefingComoTexto(b: Briefing) {
  const m = modeloDe(b.tipo);
  const linhas = [`BRIEFING: ${b.titulo}`, `Tipo: ${m.nome}${b.cliente ? ` · Cliente: ${b.cliente}` : ''}`, ''];
  for (const s of m.secoes) {
    linhas.push(s.titulo.toUpperCase());
    for (const q of s.perguntas) linhas.push(`• ${q.texto}: ${(b.respostas[q.id] ?? '').trim() || '—'}`);
    linhas.push('');
  }
  if (b.extras.length) {
    linhas.push('COMBINADOS');
    b.extras.forEach((e) => linhas.push(`${e.done ? '✓' : '•'} ${e.text}`));
  }
  return linhas.join('\n').trim();
}

const perguntasComoTexto = (tipo: TipoBriefing) => {
  const m = modeloDe(tipo);
  return [`Briefing de ${m.nome}`, 'Pode responder do seu jeito, com áudio ou texto:', '', ...m.secoes.flatMap((s) => [s.titulo.toUpperCase(), ...s.perguntas.map((q, i) => `${i + 1}. ${q.texto}`), ''])].join('\n').trim();
};

/** Cria um projeto ligado ao briefing e volta o id. */
export function criarProjetoDoBriefing(b: Briefing) {
  const resumo = ['objetivo', 'publico', 'mensagem', 'entregaveis', 'pecas', 'prazo', 'verba']
    .map((k) => (b.respostas[k] ? `${k[0].toUpperCase() + k.slice(1)}: ${b.respostas[k]}` : ''))
    .filter(Boolean)
    .join('\n');
  const p = addItem('projetos', {
    ...novoProjeto(),
    nome: b.titulo,
    cliente: b.cliente + (b.ficticio ? ' (treino)' : ''),
    area: AREA_DO_TIPO[b.tipo],
    descricao: resumo || 'Veja o briefing ligado a este projeto.',
  });
  updateItem('briefings', b.id, { projetoId: p.id });
  return p.id;
}

function EscolherArea({ onEscolher }: { onEscolher: (a: AreaTreino) => void }) {
  return (
    <div className="card">
      <h2>Para qual área você quer treinar?</h2>
      <p className="small muted mb">Escolha uma área e eu invento um cliente com um pedido dessa área.</p>
      <div className="areas-treino">
        {(Object.keys(AREAS_TREINO) as AreaTreino[]).map((a) => (
          <button key={a} className="area-btn" onClick={() => onEscolher(a)}>
            <b>{AREAS_TREINO[a].label}</b>
            <small>{AREAS_TREINO[a].demandas.map((d) => d.texto).slice(0, 2).join(' · ')}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

function Treino() {
  const [b, setB] = useState<BriefingTreino | null>(null);
  if (!b) return <EscolherArea onEscolher={(a) => setB(gerarBriefingTreino(a))} />;
  const aceitar = (comProjeto: boolean) => {
    const novo = addItem(
      'briefings',
      novoBriefing({ titulo: `${b.demanda[0].toUpperCase() + b.demanda.slice(1)} · ${b.cliente}`, tipo: b.tipo, cliente: b.cliente, ficticio: true, respostas: respostasDoTreino(b, brl), extras: b.entregas.map((t, i) => ({ id: 'e' + i, text: t, done: false })) }),
    );
    if (comProjeto) criarProjetoDoBriefing(novo);
    toast(comProjeto ? 'Desafio aceito: briefing e projeto de treino criados' : 'Briefing de treino salvo');
    go('briefing/' + novo.id);
  };
  const Lista = ({ itens }: { itens: string[] }) => (
    <ul className="lista-treino">
      {itens.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
  const semMarca = b.area === 'contabil';
  return (
    <div className="col gap">
      <div className="card">
        <div className="row between gap-s mb">
          <span className="row gap-s">
            <Badge cor="#9b6bff">Cliente fictício</Badge>
            <Badge cor="#4f7be0">{AREAS_TREINO[b.area].label}</Badge>
          </span>
          <Badge cor={b.dificuldade === 'Desafiador' ? '#c23b3b' : b.dificuldade === 'Médio' ? '#c77d22' : '#2f9e6e'}>{b.dificuldade}</Badge>
        </div>
        <div className="bolha-cliente">
          <small>{b.responsavel} ({b.cargo}) · {b.cliente}</small>
          <p>{b.mensagemCliente}</p>
        </div>
        <div className="row gap-s wrap mt">
          <button className="btn" onClick={() => setB(gerarBriefingTreino(b.area))}>
            <RefreshCw size={16} /> Gerar outro
          </button>
          <button className="btn subtle" onClick={() => setB(null)}>
            Trocar área
          </button>
          <button className="btn" onClick={() => aceitar(false)}>
            <ClipboardList size={16} /> Salvar briefing
          </button>
          <button className="btn primary" onClick={() => aceitar(true)}>
            <Dumbbell size={16} /> Aceitar desafio
          </button>
        </div>
        <p className="small muted mt">Aceitar desafio cria o briefing já preenchido e um projeto de treino, para você praticar planejamento, criação e orçamento.</p>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <span className="eyebrow">1 · O cliente</span>
          <h2 className="mt">{b.cliente}</h2>
          <dl className="dl mt">
            <dt>História</dt><dd>{b.historia}</dd>
            <dt>Números</dt><dd>{b.numeros}</dd>
            <dt>Mais vende</dt><dd>{b.produtos}</dd>
            <dt>Diferencial</dt><dd>{b.diferencial}</dd>
            <dt>Contato</dt><dd>{b.responsavel} ({b.cargo}), quem aprova</dd>
          </dl>
        </div>
        <div className="card">
          <span className="eyebrow">2 · Situação e objetivo</span>
          <dl className="dl mt">
            <dt>Hoje</dt><dd>{b.situacao}</dd>
            <dt>Problema</dt><dd>{b.problema}</dd>
            <dt>Objetivo</dt><dd>{b.objetivo}</dd>
            <dt>Indicadores</dt><dd>{b.kpis.join(' · ')}</dd>
          </dl>
        </div>
        {!semMarca && (
          <div className="card">
            <span className="eyebrow">3 · {b.area === 'uiux' ? 'Usuários' : 'Público'} e mercado</span>
            <dl className="dl mt">
              <dt>{b.area === 'uiux' ? 'Usuários' : 'Público'}</dt><dd>{b.publico}</dd>
              <dt>Persona</dt><dd>{b.persona}</dd>
              <dt>Concorrentes</dt><dd><Lista itens={b.concorrentes} /></dd>
              {b.area !== 'uiux' && (<><dt>Tom de voz</dt><dd>{b.tom}</dd><dt>Canais</dt><dd>{b.canais}</dd></>)}
              <dt>Referências</dt><dd>{b.referencias}</dd>
            </dl>
          </div>
        )}
        <div className="card">
          <span className="eyebrow">{semMarca ? '3' : '4'} · O que entregar</span>
          <Lista itens={b.entregas} />
          <p className="small muted mt"><b>Cuidados:</b> {b.restricoes.join('; ')}.</p>
        </div>
        <div className="card">
          <span className="eyebrow">{semMarca ? '4' : '5'} · Prazo e cronograma</span>
          <Lista itens={b.cronograma} />
          <p className="small mt"><b>O cliente envia:</b></p>
          <Lista itens={b.clienteEnvia} />
        </div>
        <div className="card">
          <span className="eyebrow">{semMarca ? '5' : '6'} · Verba e aprovação</span>
          <dl className="dl mt">
            <dt>Seu trabalho</dt><dd>{brl(b.verba)}</dd>
            <dt>Extra</dt><dd>{b.verbaExtra}</dd>
            <dt>Aprovação</dt><dd>{b.aprovacao}</dd>
          </dl>
          <p className="small muted mt">Desafio: monte o orçamento em Orçamentos e veja se {brl(b.verba)} cobre seu custo por hora, as ferramentas e a margem mínima.</p>
        </div>
      </div>
    </div>
  );
}

function Modelos() {
  const usar = (tipo: TipoBriefing) => {
    const b = addItem('briefings', novoBriefing({ tipo, titulo: `Briefing de ${modeloDe(tipo).nome}` }));
    go('briefing/' + b.id);
  };
  return (
    <div className="cards">
      {MODELOS.map((m) => (
        <div key={m.tipo} className="card">
          <h2>{m.nome}</h2>
          <p className="small muted">{m.resumo}</p>
          <ul className="small mt modelo-lista">
            {m.secoes.map((s) => (
              <li key={s.titulo}>
                <b>{s.titulo}</b>: {s.perguntas.map((q) => q.texto.toLowerCase()).join('; ')}.
              </li>
            ))}
          </ul>
          <div className="row gap-s wrap mt">
            <button className="btn small primary" onClick={() => usar(m.tipo)}>
              <Plus size={14} /> Usar este modelo
            </button>
            <button className="btn small" onClick={() => copyText(perguntasComoTexto(m.tipo)).then(() => toast('Perguntas copiadas. Cole no WhatsApp do cliente.'))}>
              <Copy size={14} /> Copiar perguntas
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function Lista({ ficticios }: { ficticios: boolean }) {
  const briefings = useCol('briefings');
  const projetos = useCol('projetos');
  const lista = briefings.filter((b) => b.ficticio === ficticios).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (!lista.length)
    return (
      <Empty
        icon={<ClipboardList size={32} />}
        title={ficticios ? 'Nenhum briefing de treino salvo' : 'Nenhum briefing ainda'}
        text={ficticios ? 'Vá em Treino e aceite um desafio.' : 'Quando chegar uma demanda de verdade, crie um briefing a partir de um modelo.'}
      />
    );
  return (
    <div className="cards">
      {lista.map((b) => {
        const { feitas, total } = progressoBriefing(b);
        const proj = projetos.find((p) => p.id === b.projetoId);
        return (
          <a key={b.id} href={`#/briefing/${b.id}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="row between gap-s">
              <h2 className="ellipsis">{b.titulo}</h2>
              <Badge cor={b.status === 'aprovado' ? '#2f9e6e' : '#8a8f98'}>{b.status === 'aprovado' ? 'Aprovado' : 'Rascunho'}</Badge>
            </div>
            <div className="kcard-meta mt">
              <span>{TIPOS_BRIEFING[b.tipo]}</span>
              {b.cliente && <span>{b.cliente}</span>}
              {proj && <span>Projeto: {proj.nome}</span>}
              <span>{fmtDate(b.updatedAt.slice(0, 10))}</span>
            </div>
            <div className="row gap-s mt small muted">
              <Progress value={(feitas / total) * 100} />
              <span>{feitas}/{total}</span>
            </div>
          </a>
        );
      })}
    </div>
  );
}

function Editor({ id }: { id: string }) {
  const briefings = useCol('briefings');
  const projetos = useCol('projetos');
  const b = briefings.find((x) => x.id === id);
  if (!b) return <Empty title="Briefing não encontrado" action={<a className="btn" href="#/briefing">Voltar</a>} />;
  const up = (p: Partial<Briefing>) => updateItem('briefings', b.id, p);
  const m = modeloDe(b.tipo);
  const { feitas, total } = progressoBriefing(b);
  return (
    <>
      <a href="#/briefing" className="btn small subtle mb">
        <ArrowLeft size={14} /> Briefings
      </a>
      <PageHeader
        title={b.titulo || 'Briefing'}
        subtitle={`${m.nome}${b.ficticio ? ' · treino com cliente fictício' : ''}`}
        actions={
          <>
            <button className="btn" onClick={() => copyText(briefingComoTexto(b)).then(() => toast('Briefing copiado'))}>
              <Copy size={16} /> Copiar
            </button>
            <button
              className="btn danger"
              onClick={() => {
                if (confirmar('Apagar este briefing?')) {
                  removeItem('briefings', b.id);
                  go('briefing');
                }
              }}
            >
              <Trash2 size={16} />
            </button>
          </>
        }
      />
      <div className="row gap-s mb small muted">
        <Progress value={(feitas / total) * 100} />
        <span>{feitas} de {total} respondidas</span>
      </div>
      <div className="card mb">
        <div className="form">
          <Field label="Nome do briefing">
            <input value={b.titulo} onChange={(e) => up({ titulo: e.target.value })} />
          </Field>
          <Field label="Cliente">
            <input value={b.cliente} onChange={(e) => up({ cliente: e.target.value })} />
          </Field>
          <Field label="Modelo" hint="Trocar de modelo mantém as respostas que se repetem.">
            <Select value={b.tipo} onChange={(v) => up({ tipo: v })} options={TIPOS_BRIEFING} />
          </Field>
          <Field label="Situação">
            <Select value={b.status} onChange={(v) => up({ status: v })} options={{ rascunho: 'Rascunho', aprovado: 'Aprovado pelo cliente' }} />
          </Field>
          <Field label="Projeto ligado" full>
            <div className="row gap-s">
              <Select
                value={b.projetoId ?? ''}
                onChange={(v) => up({ projetoId: v || undefined })}
                options={[['', 'Nenhum'], ...projetos.map((p) => [p.id, p.nome] as [string, string])]}
              />
              {b.projetoId ? (
                <a className="btn" href={`#/projetos/${b.projetoId}`}>Abrir</a>
              ) : (
                <button className="btn" onClick={() => go('projetos/' + criarProjetoDoBriefing(b))}>
                  <FolderPlus size={16} /> Criar projeto
                </button>
              )}
            </div>
          </Field>
        </div>
      </div>

      {m.secoes.map((s) => (
        <div key={s.titulo} className="card mb">
          <h2 className="mb">{s.titulo}</h2>
          <div className="col gap">
            {s.perguntas.map((q) => (
              <Field key={q.id} label={q.texto} hint={q.dica} full>
                <textarea rows={Math.min(8, Math.max(2, (b.respostas[q.id] ?? '').split('\n').length + 1))} value={b.respostas[q.id] ?? ''} onChange={(e) => up({ respostas: { ...b.respostas, [q.id]: e.target.value } })} />
              </Field>
            ))}
          </div>
        </div>
      ))}

      <div className="grid grid-2">
        <div className="card">
          <h2 className="mb">Combinados e entregas</h2>
          <CheckListEditor items={b.extras} onChange={(extras) => up({ extras })} placeholder="Ex.: 12 posts por mês" />
        </div>
        <div className="card">
          <h2 className="mb">Referências e arquivos</h2>
          <Attachments items={b.anexos} onChange={(anexos) => up({ anexos })} />
        </div>
      </div>
    </>
  );
}

export default function BriefingPage({ id }: { id?: string }) {
  const [aba, setAba] = useState<'meus' | 'treino' | 'salvosTreino' | 'modelos'>('meus');
  const nTreino = useCol('briefings').filter((b) => b.ficticio).length;
  if (id) return <Editor id={id} />;
  return (
    <>
      <PageHeader
        title="Briefing"
        subtitle="Monte briefings de verdade com modelos prontos e treine com clientes fictícios."
        actions={
          <button className="btn primary" onClick={() => setAba('modelos')}>
            <Plus size={16} /> Novo briefing
          </button>
        }
      />
      <Tabs
        value={aba}
        onChange={setAba}
        tabs={[
          { id: 'meus', label: 'Meus briefings' },
          { id: 'treino', label: 'Treino' },
          { id: 'salvosTreino', label: `Treinos salvos (${nTreino})` },
          { id: 'modelos', label: 'Modelos' },
        ]}
      />
      {aba === 'meus' && <Lista ficticios={false} />}
      {aba === 'treino' && <Treino />}
      {aba === 'salvosTreino' && <Lista ficticios />}
      {aba === 'modelos' && <Modelos />}
    </>
  );
}
