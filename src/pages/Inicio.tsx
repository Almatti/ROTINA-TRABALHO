import { useState } from 'react';
import { AlertTriangle, ArrowRight, Check, ChevronRight, Lightbulb, Palette, Quote } from 'lucide-react';
import { useCol, useConfig } from '../data/store';
import type { Evento, Tarefa } from '../data/types';
import { FORMATOS, STATUS_POST } from '../lib/constants';
import { copyText, addDays, brl, diffDays, fmtDateLong, monthKey, pct, relDay, startOfWeek, today } from '../lib/format';
import { Badge, Card, Progress, Stat, ThemeToggle, toast } from '../components/ui';
import { FRASES, INSPIRACOES, PALETAS, corTexto, doDia } from '../lib/inspiracao';
import { TaskModal, TaskRow } from './Tarefas';
import { rotinaNoDia, toggleRotina } from './Rotina';
import { EventoModal, useAgendaItens } from './Agenda';
import { PRIORIDADE_COR, funcionario, useEquipe } from '../lib/equipe';

function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

const StatDestaque = ({ label, value, hint }: { label: string; value: number; hint: string; tone?: string }) => (
  <div className="stat destaque">
    <span className="stat-label">{label}</span>
    <strong className="stat-value">{value}</strong>
    <span className="stat-hint">{hint}</span>
  </div>
);

function InspiracaoDoDia() {
  const [n, setN] = useState(0);
  const frase = doDia(FRASES, n);
  const insp = doDia(INSPIRACOES, n, 7);
  const pal = doDia(PALETAS, n, 3);
  return (
    <div className="grid grid-3 inspira">
      <div className="card frase-card">
        <div className="row between gap-s">
          <span className="eyebrow"><Quote size={14} /> Frase do dia</span>
          <button className="icon-btn subtle" onClick={() => setN(n + 1)} aria-label="Ver outra" title="Ver outra">
            <ChevronRight size={16} />
          </button>
        </div>
        <p className="frase">{frase}</p>
      </div>
      <div className="card">
        <span className="eyebrow"><Lightbulb size={14} /> Inspiração · {insp.tipo}</span>
        <p className="mt">{insp.texto}</p>
      </div>
      <div className="card">
        <span className="eyebrow"><Palette size={14} /> Paleta do dia · {pal.nome}</span>
        <div className="paleta-dia mt">
          {pal.cores.map((c) => (
            <button key={c} style={{ background: c, color: corTexto(c) }} onClick={() => copyText(c).then(() => toast(`${c} copiado`))} title="Copiar código">
              {c}
            </button>
          ))}
        </div>
        <small className="muted">Toque numa cor para copiar o código.</small>
      </div>
    </div>
  );
}

const Ver = ({ to, children = 'Ver tudo' }: { to: string; children?: string }) => (
  <a href={`#/${to}`} className="btn small">
    {children} <ArrowRight size={14} />
  </a>
);

export default function Inicio() {
  const cfg = useConfig();
  const tarefas = useCol('tarefas');
  const rotinas = useCol('rotinas');
  const posts = useCol('postagens');
  const contatos = useCol('contatos');
  const lancs = useCol('lancamentos');
  const projetos = useCol('projetos');
  const focos = useCol('focos');
  const agenda = useAgendaItens();
  const { avisos } = useEquipe();
  const [task, setTask] = useState<Tarefa | null>(null);
  const [ev, setEv] = useState<Evento | null>(null);

  const hoje = today();
  const pendentesHoje = tarefas.filter((t) => t.status !== 'feito' && t.prazo && t.prazo <= hoje).sort((a, b) => a.prazo!.localeCompare(b.prazo!));
  const rotHoje = rotinas.filter((r) => rotinaNoDia(r, hoje));
  const rotFeitas = rotHoje.filter((r) => r.feitos.includes(hoje)).length;
  const compromissos = agenda.filter((i) => (i.tipo === 'evento' || i.tipo === 'etapa' || i.tipo === 'servico') && i.data >= hoje && diffDays(i.data, hoje) <= 7).sort((a, b) => a.data.localeCompare(b.data));
  const postsSemana = posts.filter((p) => p.data && p.data >= hoje && diffDays(p.data, hoje) <= 7 && p.status !== 'publicado').sort((a, b) => a.data!.localeCompare(b.data!));
  const retornos = contatos.filter((c) => c.proximoContato && c.proximoContato <= hoje && !['fechado', 'perdido'].includes(c.etapa));
  const contas = lancs.filter((l) => !l.pago && (l.vencimento ?? l.data) <= addDays(hoje, 7)).sort((a, b) => (a.vencimento ?? a.data).localeCompare(b.vencimento ?? b.data));
  const aprovs = projetos.flatMap((p) => p.aprovacoes.filter((a) => a.status === 'pendente').map((a) => ({ ...a, projeto: p })));
  const foco = focos.find((f) => f.semana === startOfWeek());

  const mes = monthKey();
  const doMes = lancs.filter((l) => l.pago && (l.dataPagamento ?? l.data).startsWith(mes));
  const entr = doMes.filter((l) => l.tipo === 'receita').reduce((s, l) => s + l.valor, 0);
  const said = doMes.filter((l) => l.tipo === 'despesa').reduce((s, l) => s + l.valor, 0);
  const fatAno = lancs.filter((l) => l.tipo === 'receita' && l.data.startsWith(hoje.slice(0, 4))).reduce((s, l) => s + l.valor, 0);
  const usoMei = (fatAno / cfg.limiteMei) * 100;
  const semBackup = !cfg.ultimoBackup || diffDays(hoje, cfg.ultimoBackup.slice(0, 10)) > 7;

  return (
    <>
      <section className="hero mb">
        <div className="hero-top">
          <small>{fmtDateLong(hoje)}</small>
          <ThemeToggle />
        </div>
        <h1>
          {saudacao()}, {cfg.nomeUsuaria}!
        </h1>
        <p>
          {pendentesHoje.length
            ? `Você tem ${pendentesHoje.length} tarefa${pendentesHoje.length > 1 ? 's' : ''} para hoje. Uma de cada vez.`
            : 'Nada pendente para hoje. Bom momento para planejar.'}
        </p>
        <div className="hero-pills">
          <a href="#/equipe">Equipe virtual</a>
          <a href="#/tarefas">Tarefas</a>
          <a href="#/postagens">Postagens</a>
          <a href="#/simulador">Simulador</a>
          <a href="#/leads">Leads</a>
          <a href="#/briefing">Briefing</a>
          <a href="#/contabil">Contábil</a>
        </div>
      </section>

      <div className="col gap">
        {usoMei >= 80 && (
          <a href="#/contabil" className="alert danger" style={{ textDecoration: 'none', color: 'inherit' }}>
            <AlertTriangle size={18} />
            <span>
              Faturamento do ano em <b>{pct(usoMei, 0)}</b> do limite do MEI. Toque para ver.
            </span>
          </a>
        )}
        {semBackup && (lancs.length > 0 || tarefas.length > 3) && (
          <a href="#/config" className="alert" style={{ textDecoration: 'none', color: 'inherit' }}>
            <AlertTriangle size={18} />
            <span>Seus dados ficam só neste aparelho. Faça um backup (leva 10 segundos).</span>
          </a>
        )}

        {avisos.length > 0 && (
          <Card title="Sua equipe separou para hoje" actions={<Ver to="equipe">{`Ver ${avisos.length}`}</Ver>}>
            <div className="list">
              {avisos.slice(0, 3).map((a) => (
                <a key={a.id} href={`#/equipe/${a.de}`} className="list-item click" style={{ color: 'inherit', textDecoration: 'none' }}>
                  <span className="dot" style={{ background: PRIORIDADE_COR[a.prioridade] }} />
                  <span className="grow">{a.titulo}</span>
                  <Badge>{funcionario(a.de).nome}</Badge>
                </a>
              ))}
            </div>
          </Card>
        )}

        <InspiracaoDoDia />

        <div className="grid grid-4">
          <StatDestaque label="Tarefas para hoje" value={pendentesHoje.length} hint={pendentesHoje.filter((t) => t.prazo! < hoje).length + ' atrasadas'} tone={pendentesHoje.some((t) => t.prazo! < hoje) ? 'alerta' : undefined} />
          <Stat label="Rotina de hoje" value={`${rotFeitas}/${rotHoje.length}`} />
          <Stat label="Entrou no mês" value={brl(entr)} hint={`Saiu ${brl(said)}`} />
          <Stat label="Sobrou no mês" value={brl(entr - said)} tone={entr - said >= 0 ? 'bom' : 'ruim'} />
        </div>

        <div className="grid grid-2">
          <Card title="Fazer hoje" actions={<Ver to="tarefas" />}>
            {pendentesHoje.length === 0 && <p className="muted">Nenhuma tarefa para hoje. 🎉</p>}
            {pendentesHoje.slice(0, 8).map((t) => (
              <TaskRow key={t.id} t={t} onOpen={setTask} />
            ))}
          </Card>

          <Card title="Rotina de hoje" actions={<Ver to="rotina" />}>
            <div className="row gap-s small muted mb">
              <Progress value={rotHoje.length ? (rotFeitas / rotHoje.length) * 100 : 0} />
            </div>
            {rotHoje.map((r) => {
              const ok = r.feitos.includes(hoje);
              return (
                <div key={r.id} className={`task ${ok ? 'done' : ''}`}>
                  <button className={`check round ${ok ? 'on' : ''}`} onClick={() => toggleRotina(r, hoje)} aria-label="Feito">
                    {ok && <Check size={14} />}
                  </button>
                  <div className="task-body" onClick={() => toggleRotina(r, hoje)}>
                    <span className="task-title">{r.titulo}</span>
                  </div>
                </div>
              );
            })}
          </Card>
        </div>

        {foco && foco.prioridades.length > 0 && (
          <Card title="Foco da semana" actions={<Ver to="rotina">Editar</Ver>}>
            {foco.prioridades.map((p) => (
              <div key={p.id} className={`row gap-s ${p.done ? 'strike' : ''}`} style={{ padding: '4px 0' }}>
                {p.done ? '✓' : '•'} {p.text}
              </div>
            ))}
          </Card>
        )}

        <div className="grid grid-3">
          <Card title="Próximos 7 dias" actions={<Ver to="agenda" />}>
            {compromissos.length === 0 && <p className="muted small">Nenhum compromisso.</p>}
            <div className="list">
              {compromissos.slice(0, 6).map((i) => (
                <div key={i.tipo + i.id} className="list-item click" onClick={() => (i.tipo === 'evento' ? setEv(i.ref as Evento) : (location.hash = '/agenda'))}>
                  <span className="dot" style={{ background: i.cor }} />
                  <span className="grow ellipsis">{i.titulo}</span>
                  <small className="muted">
                    {relDay(i.data)}
                    {i.hora ? ' ' + i.hora : ''}
                  </small>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Postagens da semana" actions={<Ver to="postagens" />}>
            {postsSemana.length === 0 && <p className="muted small">Nada programado. Que tal planejar?</p>}
            <div className="list">
              {postsSemana.slice(0, 6).map((p) => (
                <a key={p.id} href="#/postagens" className="list-item click" style={{ color: 'inherit', textDecoration: 'none' }}>
                  <span className="grow ellipsis">
                    {FORMATOS[p.formato]}: {p.titulo || 'Sem título'}
                  </span>
                  <Badge cor={STATUS_POST[p.status].cor}>{relDay(p.data)}</Badge>
                </a>
              ))}
            </div>
          </Card>

          <Card title="Pendências" actions={<Ver to="contabil">Financeiro</Ver>}>
            <div className="list">
              {contas.slice(0, 4).map((l) => (
                <a key={l.id} href="#/contabil" className="list-item click" style={{ color: 'inherit', textDecoration: 'none' }}>
                  <span className="grow ellipsis">
                    {l.tipo === 'despesa' ? '💸' : '💰'} {l.descricao}
                  </span>
                  <small className={(l.vencimento ?? l.data) < hoje ? 'bad' : 'muted'}>
                    {brl(l.valor)} · {relDay(l.vencimento ?? l.data)}
                  </small>
                </a>
              ))}
              {retornos.slice(0, 4).map((c) => (
                <a key={c.id} href="#/crm" className="list-item click" style={{ color: 'inherit', textDecoration: 'none' }}>
                  <span className="grow ellipsis">📞 Retornar {c.nome || c.empresa}</span>
                  <small className="muted">{relDay(c.proximoContato)}</small>
                </a>
              ))}
              {aprovs.slice(0, 4).map((a) => (
                <a key={a.id} href={`#/projetos/${a.projeto.id}`} className="list-item click" style={{ color: 'inherit', textDecoration: 'none' }}>
                  <span className="grow ellipsis">✍️ Aprovação: {a.titulo || 'sem título'}</span>
                  <small className="muted">{a.responsavel}</small>
                </a>
              ))}
              {contas.length + retornos.length + aprovs.length === 0 && <p className="muted small">Nada pendente.</p>}
            </div>
          </Card>
        </div>
      </div>
      <TaskModal task={task} onClose={() => setTask(null)} />
      <EventoModal ev={ev} onClose={() => setEv(null)} />
    </>
  );
}
