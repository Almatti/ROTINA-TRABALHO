import { useState } from 'react';
import { Copy, FileText, Plus, Printer, Trash2, X, CheckCircle2 } from 'lucide-react';
import { addItem, getConfig, removeItem, uid, updateItem, useCol, useConfig } from '../data/store';
import type { Orcamento } from '../data/types';
import { addDays, brl, copyText, fmtDate, num, today } from '../lib/format';
import { Badge, Empty, Field, Modal, NumInput, PageHeader, Select, Stat, confirmar, toast } from '../components/ui';
import { useCustoFerramentas } from './Ferramentas';

const STATUS: Record<Orcamento['status'], { label: string; cor: string }> = {
  rascunho: { label: 'Rascunho', cor: '#8a8f98' },
  enviado: { label: 'Enviado', cor: '#3b6fb6' },
  aprovado: { label: 'Aprovado', cor: '#3f8a35' },
  recusado: { label: 'Recusado', cor: '#c23b3b' },
};

export function totais(o: Orcamento) {
  const subtotal = o.itens.reduce((s, i) => s + i.qtd * i.valorUnit, 0);
  const custo = o.itens.reduce((s, i) => s + i.qtd * i.custoUnit, 0);
  const total = Math.max(0, subtotal - o.desconto + o.frete);
  const lucro = total - custo - o.frete;
  const margem = total ? (lucro / total) * 100 : 0;
  return { subtotal, custo, total, lucro, margem };
}

function textoWhats(o: Orcamento) {
  const cfg = getConfig();
  const t = totais(o);
  return [
    `*Orçamento ${cfg.empresa} nº ${o.numero}*`,
    o.clienteNome && `Cliente: ${o.clienteNome}`,
    o.titulo && `Referente a: ${o.titulo}`,
    '',
    ...o.itens.map((i) => `• ${num(i.qtd, 2)} ${i.unidade} ${i.descricao} — ${brl(i.qtd * i.valorUnit)}`),
    '',
    o.desconto ? `Desconto: -${brl(o.desconto)}` : '',
    o.frete ? `Entrega/frete: ${brl(o.frete)}` : '',
    `*Total: ${brl(t.total)}*`,
    o.condicoes && `Condições: ${o.condicoes}`,
    `Válido até ${fmtDate(o.validade)}`,
  ]
    .filter((l) => typeof l === 'string')
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

function imprimir(o: Orcamento) {
  const cfg = getConfig();
  const t = totais(o);
  const w = window.open('', '_blank');
  if (!w) return toast('Libere pop-ups para imprimir');
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Orçamento ${o.numero}</title>
  <style>body{font-family:Inter,Arial,sans-serif;color:#1d1f1e;max-width:760px;margin:32px auto;padding:0 20px}h1{margin:0;font-size:22px}
  .top{display:flex;justify-content:space-between;border-bottom:3px solid #1f6f5c;padding-bottom:12px;margin-bottom:18px}
  table{width:100%;border-collapse:collapse;margin:18px 0}th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left}th{font-size:12px;text-transform:uppercase;color:#666}
  .n{text-align:right}.tot td{font-weight:700;font-size:16px;border-top:2px solid #1f6f5c}small{color:#666}.box{background:#f4f3ef;padding:12px;border-radius:8px;margin-top:12px;white-space:pre-wrap}</style></head><body>
  <div class="top"><div><h1>${esc(cfg.empresa)}</h1><small>Orçamento nº ${o.numero}</small></div><div class="n"><small>Data: ${fmtDate(o.data)}<br>Válido até: ${fmtDate(o.validade)}</small></div></div>
  <p><b>Cliente:</b> ${esc(o.clienteNome || '—')}<br><b>Referente a:</b> ${esc(o.titulo || '—')}</p>
  <table><thead><tr><th>Descrição</th><th class="n">Qtd</th><th class="n">Valor unit.</th><th class="n">Total</th></tr></thead><tbody>
  ${o.itens.map((i) => `<tr><td>${esc(i.descricao)}</td><td class="n">${num(i.qtd, 2)} ${esc(i.unidade)}</td><td class="n">${brl(i.valorUnit)}</td><td class="n">${brl(i.qtd * i.valorUnit)}</td></tr>`).join('')}
  <tr><td colspan="3" class="n">Subtotal</td><td class="n">${brl(t.subtotal)}</td></tr>
  ${o.desconto ? `<tr><td colspan="3" class="n">Desconto</td><td class="n">-${brl(o.desconto)}</td></tr>` : ''}
  ${o.frete ? `<tr><td colspan="3" class="n">Entrega/frete</td><td class="n">${brl(o.frete)}</td></tr>` : ''}
  <tr class="tot"><td colspan="3" class="n">Total</td><td class="n">${brl(t.total)}</td></tr></tbody></table>
  ${o.condicoes ? `<div class="box"><b>Condições:</b> ${esc(o.condicoes)}</div>` : ''}
  ${o.observacoes ? `<div class="box">${esc(o.observacoes)}</div>` : ''}
  <script>setTimeout(()=>print(),300)</script></body></html>`);
  w.document.close();
}

function Editor({ o: inicial, onClose }: { o: Orcamento; onClose: () => void }) {
  const orcs = useCol('orcamentos');
  const contatos = useCol('contatos');
  const produtos = useCol('produtos');
  const cfg = useConfig();
  const ferr = useCustoFerramentas();
  const o = orcs.find((x) => x.id === inicial.id) ?? inicial;
  const up = (patch: Partial<Orcamento>) => updateItem('orcamentos', o.id, patch);
  const t = totais(o);
  const [horas, setHoras] = useState(0);
  const setItem = (id: string, patch: Partial<Orcamento['itens'][number]>) => up({ itens: o.itens.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const abaixo = t.total > 0 && t.margem < cfg.margemMinima;

  return (
    <Modal
      open
      wide
      title={`Orçamento nº ${o.numero}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" onClick={() => confirmar() && (removeItem('orcamentos', o.id), onClose())}>
            <Trash2 size={16} />
          </button>
          <button className="btn" onClick={() => copyText(textoWhats(o)).then(() => toast('Texto copiado para colar no WhatsApp'))}>
            <Copy size={16} /> Copiar p/ WhatsApp
          </button>
          <button className="btn" onClick={() => imprimir(o)}>
            <Printer size={16} /> Imprimir / PDF
          </button>
          {o.status === 'aprovado' && (
            <button
              className="btn"
              onClick={() => {
                addItem('lancamentos', {
                  tipo: 'receita', descricao: `Orçamento nº ${o.numero} — ${o.titulo || o.clienteNome}`, categoria: 'Eventos', valor: t.total, data: today(),
                  vencimento: today(), pago: false, forma: 'Pix', contatoNome: o.clienteNome, observacao: '',
                });
                toast('Lançado em Contábil como “a receber”');
              }}
            >
              <CheckCircle2 size={16} /> Lançar no financeiro
            </button>
          )}
          <button className="btn primary" onClick={onClose}>
            Pronto
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Referente a">
          <input value={o.titulo} onChange={(e) => up({ titulo: e.target.value })} placeholder="Ex.: Casamento 14/12 — 100 L" />
        </Field>
        <Field label="Cliente">
          <input
            list="clientes-orc"
            value={o.clienteNome}
            onChange={(e) => {
              const c = contatos.find((x) => (x.nome || x.empresa) === e.target.value);
              up({ clienteNome: e.target.value, contatoId: c?.id });
            }}
          />
          <datalist id="clientes-orc">
            {contatos.map((c) => (
              <option key={c.id} value={c.nome || c.empresa} />
            ))}
          </datalist>
        </Field>
        <Field label="Data">
          <input type="date" value={o.data} onChange={(e) => up({ data: e.target.value })} />
        </Field>
        <Field label="Válido até">
          <input type="date" value={o.validade} onChange={(e) => up({ validade: e.target.value })} />
        </Field>
        <Field label="Situação">
          <Select value={o.status} onChange={(v) => up({ status: v })} options={Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v.label]))} />
        </Field>
      </div>

      <div className="section-title">Itens</div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Descrição</th>
              <th>Qtd</th>
              <th>Un.</th>
              <th>Preço unit.</th>
              <th title="Só você vê">Custo unit.</th>
              <th className="num">Total</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {o.itens.map((i) => (
              <tr key={i.id}>
                <td style={{ minWidth: 160 }}>
                  <input value={i.descricao} onChange={(e) => setItem(i.id, { descricao: e.target.value })} />
                </td>
                <td style={{ width: 80 }}>
                  <NumInput value={i.qtd} onChange={(n) => setItem(i.id, { qtd: n })} />
                </td>
                <td style={{ width: 70 }}>
                  <input value={i.unidade} onChange={(e) => setItem(i.id, { unidade: e.target.value })} />
                </td>
                <td style={{ width: 110 }}>
                  <NumInput value={i.valorUnit} onChange={(n) => setItem(i.id, { valorUnit: n })} />
                </td>
                <td style={{ width: 110 }}>
                  <NumInput value={i.custoUnit} onChange={(n) => setItem(i.id, { custoUnit: n })} />
                </td>
                <td className="num">{brl(i.qtd * i.valorUnit)}</td>
                <td>
                  <button className="icon-btn subtle" onClick={() => up({ itens: o.itens.filter((x) => x.id !== i.id) })} aria-label="Remover">
                    <X size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row gap-s wrap mt">
        <button className="btn small" onClick={() => up({ itens: [...o.itens, { id: uid(), descricao: '', qtd: 1, unidade: 'un', valorUnit: 0, custoUnit: 0 }] })}>
          <Plus size={14} /> Item em branco
        </button>
        <select
          value=""
          onChange={(e) => {
            const p = produtos.find((x) => x.id === e.target.value);
            if (p) up({ itens: [...o.itens, { id: uid(), descricao: `Chopp ${p.nome}`, qtd: 50, unidade: 'L', valorUnit: p.preco, custoUnit: p.custo + cfg.custoExtraUnidade }] });
          }}
          style={{ width: 'auto' }}
        >
          <option value="">+ Produto da tabela de preços</option>
          {produtos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome} — {brl(p.preco)}/{p.unidade}
            </option>
          ))}
        </select>
      </div>
      <div className="row gap-s wrap mt small">
        <span className="muted">Incluir custo de ferramentas por horas de trabalho:</span>
        <div style={{ width: 80 }}>
          <NumInput value={horas} onChange={setHoras} placeholder="horas" />
        </div>
        <button
          className="btn small"
          disabled={!horas}
          onClick={() => up({ itens: [...o.itens, { id: uid(), descricao: 'Ferramentas e softwares', qtd: 1, unidade: 'un', valorUnit: ferr.hora * horas, custoUnit: ferr.hora * horas }] })}
        >
          Adicionar {brl(ferr.hora * horas)}
        </button>
      </div>

      <div className="grid grid-2 mt">
        <div className="form">
          <Field label="Desconto (R$)">
            <NumInput prefix="R$" value={o.desconto} onChange={(n) => up({ desconto: n })} />
          </Field>
          <Field label="Entrega/frete (R$)">
            <NumInput prefix="R$" value={o.frete} onChange={(n) => up({ frete: n })} />
          </Field>
          <Field label="Condições de pagamento" full>
            <input value={o.condicoes} onChange={(e) => up({ condicoes: e.target.value })} placeholder="Ex.: 50% na reserva, 50% na entrega. Pix." />
          </Field>
          <Field label="Observações" full>
            <textarea rows={2} value={o.observacoes} onChange={(e) => up({ observacoes: e.target.value })} />
          </Field>
        </div>
        <div className="col gap-s">
          <Stat label="Total para o cliente" value={brl(t.total)} />
          <div className={`stat ${abaixo ? 'alerta' : ''}`}>
            <span className="stat-label">Só para você: lucro e margem</span>
            <strong className={`stat-value ${abaixo ? 'bad' : 'good'}`}>
              {brl(t.lucro)} · {num(t.margem, 1)}%
            </strong>
            <span className="stat-hint">
              Custo {brl(t.custo)}. {abaixo ? `Abaixo da margem mínima de ${cfg.margemMinima}%. Reveja preço ou desconto.` : `Acima da margem mínima de ${cfg.margemMinima}%.`}
            </span>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default function Orcamentos() {
  const orcs = useCol('orcamentos');
  const [aberto, setAberto] = useState<Orcamento | null>(null);
  const novo = () => {
    const numero = Math.max(0, ...orcs.map((o) => o.numero)) + 1;
    setAberto(
      addItem('orcamentos', {
        numero, titulo: '', clienteNome: '', data: today(), validade: addDays(today(), 7), itens: [], desconto: 0, frete: 0,
        condicoes: '', observacoes: '', status: 'rascunho',
      }),
    );
  };
  const lista = [...orcs].sort((a, b) => b.numero - a.numero);
  const enviados = orcs.filter((o) => o.status !== 'rascunho');
  const aprov = orcs.filter((o) => o.status === 'aprovado');

  return (
    <>
      <PageHeader
        title="Orçamentos"
        subtitle="Monte, envie pelo WhatsApp ou em PDF, e veja sua margem antes de mandar."
        actions={
          <button className="btn primary" onClick={novo}>
            <Plus size={16} /> Novo orçamento
          </button>
        }
      />
      <div className="grid grid-3 mb">
        <Stat label="Enviados" value={enviados.length} />
        <Stat label="Aprovados" value={aprov.length} hint={brl(aprov.reduce((s, o) => s + totais(o).total, 0))} tone="bom" />
        <Stat label="Taxa de aprovação" value={enviados.length ? Math.round((aprov.length / enviados.length) * 100) + '%' : '—'} />
      </div>
      <div className="card table-wrap">
        {lista.length === 0 ? (
          <Empty icon={<FileText size={32} />} title="Nenhum orçamento" />
        ) : (
          <table>
            <thead>
              <tr>
                <th>Nº</th>
                <th>Cliente</th>
                <th>Referente a</th>
                <th>Validade</th>
                <th>Situação</th>
                <th className="num">Margem</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((o) => {
                const t = totais(o);
                return (
                  <tr key={o.id} className="click" onClick={() => setAberto(o)}>
                    <td>{o.numero}</td>
                    <td>{o.clienteNome || '—'}</td>
                    <td>{o.titulo}</td>
                    <td className={o.status === 'enviado' && o.validade < today() ? 'bad' : ''}>{fmtDate(o.validade)}</td>
                    <td>
                      <Badge cor={STATUS[o.status].cor}>{STATUS[o.status].label}</Badge>
                    </td>
                    <td className="num">{t.total ? num(t.margem, 1) + '%' : '—'}</td>
                    <td className="num">{brl(t.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {aberto && <Editor o={aberto} onClose={() => setAberto(null)} />}
    </>
  );
}
