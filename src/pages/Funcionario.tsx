import { useState } from 'react';
import { ArrowLeft, ArrowRight, Copy } from 'lucide-react';
import { setConfig, useConfig } from '../data/store';
import type { FuncionarioId } from '../data/types';
import { AvisoCard } from '../components/AvisoCard';
import { Badge, Card, Empty, Field, NumInput, Tabs, toast } from '../components/ui';
import { FUNCIONARIOS, QUEM, textoParaClaude, useEquipe } from '../lib/equipe';
import { Avatar } from '../lib/equipeIcones';
import { copyText, fmtDate } from '../lib/format';
import { go } from '../lib/nav';
import { DadosAdministrativo, DadosEstoque, DadosRotas } from './EquipeDados';

type Aba = 'avisos' | 'alimentar' | 'funcao' | 'claude';
const ABAS: Aba[] = ['avisos', 'alimentar', 'funcao', 'claude'];
const DECISAO = { feito: 'Já fiz', adiado: 'Adiado', dispensado: 'Não precisa' };

export default function Funcionario({ id, aba: pedida }: { id: string; aba?: string }) {
  const cfg = useConfig();
  const { avisos, decisoes, vendasMes } = useEquipe();
  const [pedido, setPedido] = useState('');
  const f = FUNCIONARIOS.find((x) => x.id === id);
  if (!f) return <Empty title="Funcionário não encontrado" action={<a className="btn" href="#/equipe">Voltar para a equipe</a>} />;

  const aba = ABAS.find((x) => x === pedida) ?? 'avisos';
  const seus = avisos.filter((a) => a.de === f.id);
  const folga = cfg.equipeFolga.includes(f.id);
  const alternar = () => {
    setConfig({ equipeFolga: folga ? cfg.equipeFolga.filter((x) => x !== f.id) : [...cfg.equipeFolga, f.id as FuncionarioId] });
    toast(folga ? `${f.nome} voltou ao trabalho` : `${f.nome} está de folga e não vai avisar`);
  };
  const historico = decisoes.filter((x) => x.funcionario === f.id).slice(-5).reverse();
  const texto = textoParaClaude(f, avisos, cfg, vendasMes, pedido);

  return (
    <>
      <a href="#/equipe" className="btn small subtle mb"><ArrowLeft size={14} /> Equipe</a>
      <header className="row gap wrap mb func-topo">
        <Avatar id={f.id} size={60} />
        <div className="grow">
          <h1>{f.nome}</h1>
          <p className="muted">{f.resumo}</p>
        </div>
        <button className="btn small" onClick={alternar}>{folga ? 'Chamar de volta' : 'Dar folga'}</button>
      </header>

      <Tabs
        value={aba}
        onChange={(v) => go(`equipe/${f.id}/${v}`)}
        tabs={[
          { id: 'avisos', label: `Avisos${seus.length ? ` (${seus.length})` : ''}` },
          { id: 'alimentar', label: 'Alimentar' },
          { id: 'funcao', label: 'O que faz' },
          { id: 'claude', label: 'Pedir à Claude' },
        ]}
      />

      {aba === 'avisos' && (
        <>
          {folga && <div className="alert mb">De folga: não gera avisos até você chamar de volta.</div>}
          {!folga && seus.length === 0 && <div className="card"><Empty title="Tudo em dia" text="Nenhum aviso com os dados que tenho agora." /></div>}
          <div className="avisos">{seus.map((a) => <AvisoCard key={a.id + (a.mensagem ?? '')} a={a} />)}</div>
          {historico.length > 0 && (
            <>
              <div className="section-title">Suas últimas decisões</div>
              <div className="card list">
                {historico.map((h) => (
                  <div key={h.id} className="list-item">
                    <span className="grow">{h.titulo}</span>
                    <small className="muted">{DECISAO[h.decisao]}, {fmtDate(h.em)}</small>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {aba === 'alimentar' && (
        <div className="col gap">
          <Card title="O que preciso de você">
            <div className="list">
              {f.alimentar.map((x) => (
                <div key={x.texto} className="list-item">
                  <span className="grow">{x.texto}<br /><small className="muted">{x.quando}</small></span>
                  {x.rota && <a className="btn small" href={`#/${x.rota}`}>Abrir <ArrowRight size={14} /></a>}
                </div>
              ))}
            </div>
          </Card>
          {f.id === 'gerente' && (
            <Card title="Meta de vendas do mês">
              <Field label="Quanto quer vender por mês (R$)" hint="Compare com as vendas lançadas no Contábil. Deixe vazio para não usar meta.">
                <NumInput prefix="R$" value={cfg.metaFaturamentoMes} onChange={(n) => setConfig({ metaFaturamentoMes: n })} />
              </Field>
            </Card>
          )}
          {f.id === 'estoque' && <DadosEstoque />}
          {f.id === 'rotas' && <DadosRotas />}
          {f.id === 'administrativo' && <DadosAdministrativo />}
        </div>
      )}

      {aba === 'funcao' && (
        <div className="col gap">
          <div className="grid grid-2">
            {f.subsetores.map((s) => (
              <Card key={s.nome} title={s.nome}>
                <div className="list">
                  {s.tarefas.map((t) => (
                    <div key={t.texto} className="list-item">
                      <span className="grow">{t.texto}<br /><small className="muted">{t.quando}</small></span>
                      <Badge cor={QUEM[t.quem].cor}>{QUEM[t.quem].label}</Badge>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
          <div className="alert info"><span><b>Limite:</b> {f.limite}</span></div>
        </div>
      )}

      {aba === 'claude' && (
        <Card title="Pedir algo que precisa de texto ou análise">
          <ol className="passos">
            <li>Escolha ou escreva o pedido.</li>
            <li>Copie o texto. Ele já leva a função, as regras e as pendências.</li>
            <li>Cole em uma conversa com a Claude.</li>
          </ol>
          <div className="row gap-s wrap mb">
            {f.pedidos.map((p) => <button key={p} className="chip" style={{ textAlign: 'left' }} onClick={() => setPedido(p)}>{p}</button>)}
          </div>
          <Field label="Seu pedido">
            <textarea rows={3} value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="Escreva do seu jeito" />
          </Field>
          <button className="btn primary mt" onClick={() => copyText(texto).then(() => toast('Copiado. Agora cole na Claude'))}><Copy size={16} /> Copiar pedido completo</button>
          <details className="mt">
            <summary>Ver o texto que será copiado</summary>
            <p className="pre small muted mt">{texto}</p>
          </details>
          <p className="small muted mt">O texto pode ter nomes de clientes e valores. Cole só onde você confia.</p>
        </Card>
      )}
    </>
  );
}
