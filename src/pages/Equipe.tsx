import { useState } from 'react';
import { ChevronRight, Copy } from 'lucide-react';
import { useConfig } from '../data/store';
import type { FuncionarioId } from '../data/types';
import { AvisoCard } from '../components/AvisoCard';
import { Badge, Empty, PageHeader, Progress, Stat, toast } from '../components/ui';
import { FUNCIONARIOS, funcionario, useEquipe } from '../lib/equipe';
import { Avatar } from '../lib/equipeIcones';
import { brl, copyText, fmtDateLong, parseDate, pct, today } from '../lib/format';

export default function Equipe() {
  const cfg = useConfig();
  const { avisos, decisoes, vendasMes } = useEquipe();
  const [filtro, setFiltro] = useState<FuncionarioId | 'todos'>('todos');
  const [tudo, setTudo] = useState(false);
  const hoje = today();
  const primeiro = avisos.filter((a) => a.prioridade === 'alta').length;
  const resolvidos = decisoes.filter((x) => x.em === hoje && x.decisao === 'feito').length;
  const meta = cfg.metaFaturamentoMes;
  const d = parseDate(hoje);
  const diasRestantes = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1;
  const falta = Math.max(0, meta - vendasMes);

  const lista = avisos.filter((a) => filtro === 'todos' || a.de === filtro);
  const visiveis = tudo ? lista : lista.slice(0, 6);

  const resumo = [
    `Resumo da equipe, ${fmtDateLong(hoje)}`,
    `Vendas lançadas no mês: ${brl(vendasMes)}${meta ? ` de ${brl(meta)}` : ''}`,
    '',
    ...(avisos.length ? avisos.slice(0, 10).map((a, i) => `${i + 1}. [${funcionario(a.de).nome}] ${a.titulo}`) : ['Nenhuma pendência.']),
  ].join('\n');

  return (
    <>
      <PageHeader
        title="Equipe virtual"
        subtitle="Eles leem o que você anota aqui, avisam e deixam o próximo passo pronto. Nada é enviado, pago ou publicado sem você."
        actions={
          <button className="btn" onClick={() => copyText(resumo).then(() => toast('Resumo do dia copiado'))}>
            <Copy size={16} /> Copiar resumo do dia
          </button>
        }
      />

      <div className="grid grid-3 mb equipe-stats">
        <Stat label="Esperando você" value={avisos.length} hint={primeiro ? `${primeiro} para resolver primeiro` : 'nada urgente'} tone={primeiro ? 'alerta' : undefined} />
        <Stat label="Marcados como feitos hoje" value={resolvidos} />
        <div className="stat">
          <span className="stat-label">Vendas do mês</span>
          <strong className="stat-value">{brl(vendasMes)}</strong>
          {meta ? (
            <>
              <Progress value={(vendasMes / meta) * 100} />
              <span className="stat-hint">
                {falta ? `${pct((vendasMes / meta) * 100, 0)} da meta. Faltam ${brl(falta)}, ou ${brl(falta / diasRestantes)} por dia.` : 'Meta batida!'}
              </span>
            </>
          ) : (
            <a className="stat-hint" href="#/equipe/gerente/alimentar">Definir a meta do mês</a>
          )}
        </div>
      </div>

      <div className="func-grid mb">
        {FUNCIONARIOS.map((f) => {
          const n = avisos.filter((a) => a.de === f.id).length;
          const folga = cfg.equipeFolga.includes(f.id);
          return (
            <a key={f.id} href={`#/equipe/${f.id}`} className={`card func-card ${folga ? 'folga' : ''}`}>
              <Avatar id={f.id} />
              <span className="grow">
                <b>{f.nome}</b>
                <small className="muted">{f.setor}</small>
              </span>
              {folga ? <Badge>Folga</Badge> : n > 0 ? <Badge cor={f.cor}>{n}</Badge> : <Badge>Em dia</Badge>}
              <ChevronRight size={16} />
            </a>
          );
        })}
      </div>

      <div className="card-head">
        <h2>Para você decidir</h2>
        <select aria-label="Filtrar por funcionário" value={filtro} style={{ width: 'auto' }} onChange={(e) => (setFiltro(e.target.value as FuncionarioId | 'todos'), setTudo(false))}>
          <option value="todos">Todos os setores</option>
          {FUNCIONARIOS.map((f) => (
            <option key={f.id} value={f.id}>{f.nome}</option>
          ))}
        </select>
      </div>
      {lista.length === 0 && <div className="card"><Empty title="Tudo em dia" text="Quando você anotar algo novo, a equipe avisa o próximo passo." /></div>}
      <div className="avisos">
        {visiveis.map((a) => <AvisoCard key={a.id + (a.mensagem ?? '')} a={a} mostrarQuem />)}
      </div>
      {lista.length > visiveis.length && (
        <button className="btn mt" onClick={() => setTudo(true)}>Ver mais {lista.length - visiveis.length}</button>
      )}
    </>
  );
}
