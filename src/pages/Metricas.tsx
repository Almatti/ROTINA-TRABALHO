import { useMemo, useState } from 'react';
import { BarChart3, Plus, Trash2 } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol } from '../data/store';
import { CANAIS_METRICA } from '../lib/constants';
import { fmtMonth, monthKey, num } from '../lib/format';
import { Bars, Card, Empty, Field, NumInput, PageHeader, Tabs, confirmar } from '../components/ui';

function variacao(a?: number, b?: number) {
  if (a === undefined || b === undefined || !b) return null;
  return ((a - b) / Math.abs(b)) * 100;
}

export default function Metricas() {
  const metricas = useCol('metricas');
  const metas = useCol('metasMetricas');
  const [canal, setCanal] = useState('instagram');
  const [periodo, setPeriodo] = useState(monthKey());
  const def = CANAIS_METRICA[canal];

  const doCanal = useMemo(() => metricas.filter((m) => m.canal === canal).sort((a, b) => a.periodo.localeCompare(b.periodo)), [metricas, canal]);
  const atual = doCanal.find((m) => m.periodo === periodo);
  const anteriorKey = (() => {
    const [y, mm] = periodo.split('-').map(Number);
    return monthKey(new Date(y, mm - 2, 1));
  })();
  const anterior = doCanal.find((m) => m.periodo === anteriorKey);
  const [grafico, setGrafico] = useState(def.campos[0].chave);
  const campoGraf = def.campos.find((c) => c.chave === grafico) ? grafico : def.campos[0].chave;

  const setValor = (chave: string, v: number) => {
    if (atual) updateItem('metricas', atual.id, { valores: { ...atual.valores, [chave]: v } });
    else addItem('metricas', { canal, periodo, valores: { [chave]: v }, notas: '' });
  };
  const meta = (chave: string) => metas.find((m) => m.canal === canal && m.chave === chave);
  const setMeta = (chave: string, alvo: number) => {
    const m = meta(chave);
    if (m) updateItem('metasMetricas', m.id, { alvo });
    else addItem('metasMetricas', { canal, chave, alvo });
  };

  return (
    <>
      <PageHeader title="Métricas" subtitle="Anote os números de cada mês, compare com o mês anterior e com a meta." />
      <Tabs value={canal} onChange={setCanal} tabs={Object.entries(CANAIS_METRICA).map(([k, v]) => ({ id: k, label: v.label }))} />
      <div className="toolbar">
        <Field label="Mês">
          <input type="month" value={periodo} onChange={(e) => e.target.value && setPeriodo(e.target.value)} />
        </Field>
      </div>
      <div className="alert info mb">
        <span>
          Onde achar: {canal === 'instagram' ? 'Instagram → Painel profissional → Insights (escolha o mês).' : canal === 'google' ? 'Perfil da Empresa no Google → Desempenho.' : canal === 'anuncios' ? 'Gerenciador de Anúncios da Meta → Relatórios.' : 'Seu controle de pedidos/WhatsApp e a seção Contábil.'}{' '}
          Lembre: um número subir junto com outro não prova que um causou o outro.
        </span>
      </div>

      <div className="grid grid-2">
        <Card title={fmtMonth(periodo)}>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Métrica</th>
                  <th className="num">Valor</th>
                  <th className="num">Mês anterior</th>
                  <th className="num">Variação</th>
                  <th className="num">Meta</th>
                </tr>
              </thead>
              <tbody>
                {def.campos.map((c) => {
                  const v = atual?.valores[c.chave];
                  const a = anterior?.valores[c.chave];
                  const vr = variacao(v, a);
                  const mt = meta(c.chave);
                  return (
                    <tr key={c.chave}>
                      <td>{c.label}</td>
                      <td className="num" style={{ width: 120 }}>
                        <NumInput value={v ?? 0} onChange={(n) => setValor(c.chave, n)} placeholder="—" />
                      </td>
                      <td className="num muted">{a !== undefined ? num(a, 1) : '—'}</td>
                      <td className={`num ${vr === null ? 'muted' : vr >= 0 ? 'good' : 'bad'}`}>{vr === null ? '—' : `${vr >= 0 ? '+' : ''}${num(vr, 1)}%`}</td>
                      <td className="num" style={{ width: 110 }}>
                        <NumInput value={mt?.alvo ?? 0} onChange={(n) => setMeta(c.chave, n)} placeholder="—" />
                        {mt?.alvo && v !== undefined ? <small className={v >= mt.alvo ? 'good' : 'muted'}>{Math.round((v / mt.alvo) * 100)}% da meta</small> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Field label="O que aconteceu no mês (campanhas, eventos, mudanças)">
            <textarea
              rows={3}
              value={atual?.notas ?? ''}
              onChange={(e) => (atual ? updateItem('metricas', atual.id, { notas: e.target.value }) : addItem('metricas', { canal, periodo, valores: {}, notas: e.target.value }))}
            />
          </Field>
          {atual && (
            <button className="btn small danger mt" onClick={() => confirmar('Apagar os números deste mês?') && removeItem('metricas', atual.id)}>
              <Trash2 size={14} /> Apagar mês
            </button>
          )}
        </Card>

        <Card
          title="Evolução"
          actions={
            <select value={campoGraf} onChange={(e) => setGrafico(e.target.value)} style={{ width: 'auto' }}>
              {def.campos.map((c) => (
                <option key={c.chave} value={c.chave}>
                  {c.label}
                </option>
              ))}
            </select>
          }
        >
          {doCanal.length === 0 ? (
            <Empty icon={<BarChart3 size={28} />} title="Sem dados ainda" text="Preencha os números do mês ao lado." />
          ) : (
            <>
              <Bars
                height={200}
                format={(n) => num(n, 1)}
                data={doCanal.slice(-12).map((m) => ({
                  label: fmtMonth(m.periodo).slice(0, 3),
                  values: [{ v: m.valores[campoGraf] ?? 0, cor: 'var(--primary)' }],
                }))}
              />
              <div className="table-wrap mt">
                <table>
                  <tbody>
                    {doCanal.slice(-12).reverse().map((m) => (
                      <tr key={m.id} className="click" onClick={() => setPeriodo(m.periodo)}>
                        <td>{fmtMonth(m.periodo)}</td>
                        <td className="num">{m.valores[campoGraf] !== undefined ? num(m.valores[campoGraf], 1) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {canal === 'instagram' && atual && (atual.valores.alcance ?? 0) > 0 && (
            <div className="grid grid-2 mt">
              <div className="stat">
                <span className="stat-label">Taxa de interação</span>
                <strong className="stat-value">{num(((atual.valores.interacoes ?? 0) / atual.valores.alcance) * 100, 1)}%</strong>
                <span className="stat-hint">interações ÷ alcance</span>
              </div>
              <div className="stat">
                <span className="stat-label">Cliques por visita ao perfil</span>
                <strong className="stat-value">{atual.valores.visitasPerfil ? num(((atual.valores.cliquesLink ?? 0) / atual.valores.visitasPerfil) * 100, 1) + '%' : '—'}</strong>
                <span className="stat-hint">mostra se o perfil convence</span>
              </div>
            </div>
          )}
          {canal === 'anuncios' && atual && (atual.valores.investimento ?? 0) > 0 && (
            <div className="grid grid-2 mt">
              <div className="stat">
                <span className="stat-label">Custo por conversa</span>
                <strong className="stat-value">{atual.valores.conversas ? 'R$ ' + num(atual.valores.investimento / atual.valores.conversas, 2) : '—'}</strong>
              </div>
              <div className="stat">
                <span className="stat-label">Custo por resultado</span>
                <strong className="stat-value">{atual.valores.resultados ? 'R$ ' + num(atual.valores.investimento / atual.valores.resultados, 2) : '—'}</strong>
              </div>
            </div>
          )}
        </Card>
      </div>
      <p className="muted small mt">
        <Plus size={12} /> Dica: na Biblioteca existe um prompt pronto “Análise de métricas do mês” para colar estes números numa IA.
      </p>
    </>
  );
}
