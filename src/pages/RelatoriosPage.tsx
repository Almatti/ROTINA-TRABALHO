// Relatórios e métricas, com definições explícitas de cada indicador.
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3, Download, Info, Printer, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { db } from '../data/db';
import type { Sale } from '../domain/types';
import { addDays, daysBetweenInclusive, dayEndISO, dayStartISO, fmtDate, fmtDateTime, localDay } from '../domain/dates';
import { formatBRL, formatBp, formatQty, roundCents, sum } from '../domain/money';
import { byPaymentMethod, kpis, recurrence, returnedCents, salesSeries, type Bucket } from '../domain/reports';
import { centsToCsv, downloadText, toCsv } from '../domain/csv';
import { useApp } from '../app/context';
import { useCatalog, useLookups } from '../app/hooks';
import { recalcFees } from '../services/payments';
import { AreaChart, Badge, BarChart, Button, Card, Empty, Field, Input, Select, Stat, Tabs } from '../ui/kit';

type Tab = 'geral' | 'produtos' | 'recorrencia' | 'recebiveis' | 'caixa' | 'fiado' | 'estoque';

export function RelatoriosPage() {
  const { operators } = useApp();
  const { categories, methods } = useLookups();
  const { list, bySku } = useCatalog();
  const [from, setFrom] = useState(addDays(localDay(), -29));
  const [to, setTo] = useState(localDay());
  const [op, setOp] = useState('');
  const [cat, setCat] = useState('');
  const [sku, setSku] = useState('');
  const [method, setMethod] = useState('');
  const [tab, setTab] = useState<Tab>('geral');
  const [bucket, setBucket] = useState<Bucket>('dia');
  const days = daysBetweenInclusive(from, to);
  const prevFrom = addDays(from, -days);
  const prevTo = addDays(from, -1);

  const raw = useLiveQuery(async () => {
    const [sales, prevSales, payments, allSales] = await Promise.all([
      db.sales.where('completedAt').between(dayStartISO(from), dayEndISO(to), true, true).toArray(),
      db.sales.where('completedAt').between(dayStartISO(prevFrom), dayEndISO(prevTo), true, true).toArray(),
      db.payments.where('createdAt').between(dayStartISO(from), dayEndISO(to), true, true).toArray(),
      db.sales.toArray(),
    ]);
    return { sales, prevSales, payments, allSales };
  }, [from, to, prevFrom, prevTo]);

  // Filtros por operador/forma de pagamento valem para a venda inteira; categoria/produto filtram os itens.
  const applyFilters = (sales: Sale[]) => {
    const payBySale = new Map<string, string[]>();
    for (const p of raw?.payments ?? []) payBySale.set(p.saleId, [...(payBySale.get(p.saleId) ?? []), p.methodId]);
    return sales
      .filter((s) => (!op || s.operatorId === op) && (!method || (payBySale.get(s.id) ?? []).includes(method)))
      .map((s) => (cat || sku ? { ...s, items: s.items.filter((i) => (!cat || i.categoryId === cat) && (!sku || i.skuId === sku)) } : s))
      .filter((s) => s.items.length > 0);
  };
  const sales = useMemo(() => applyFilters(raw?.sales ?? []), [raw, op, cat, sku, method]); // eslint-disable-line react-hooks/exhaustive-deps
  const prevSales = useMemo(() => applyFilters(raw?.prevSales ?? []), [raw, op, cat, sku, method]); // eslint-disable-line react-hooks/exhaustive-deps
  const itemFiltered = !!(cat || sku);
  const k = kpis(sales.map((s) => (itemFiltered ? { ...s, totalCents: sum(s.items.map((i) => i.totalCents)) } : s)));
  const kp = kpis(prevSales);

  return (
    <>
      <Card className="no-print">
        <div className="row">
          <Field label="De"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Até"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <div className="row" style={{ alignSelf: 'flex-end' }}>
            {[7, 30, 90].map((n) => <button key={n} className="chip" onClick={() => { setFrom(addDays(localDay(), -(n - 1))); setTo(localDay()); }}>{n} dias</button>)}
            <button className="chip" onClick={() => { const d = localDay(); setFrom(d.slice(0, 8) + '01'); setTo(d); }}>Este mês</button>
          </div>
          <Field label="Operador"><Select value={op} onChange={setOp}><option value="">Todos</option>{operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
          <Field label="Categoria"><Select value={cat} onChange={setCat}><option value="">Todas</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Produto / variação"><Select value={sku} onChange={setSku} style={{ maxWidth: 240 }}><option value="">Todos</option>{list.map((e) => <option key={e.sku.id} value={e.sku.id}>{e.label}</option>)}</Select></Field>
          <Field label="Forma de pagamento"><Select value={method} onChange={setMethod}><option value="">Todas</option>{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
          <Button variant="ghost" style={{ alignSelf: 'flex-end' }} onClick={() => window.print()}><Printer size={16} /> Imprimir/PDF</Button>
        </div>
      </Card>
      <div className="no-print" style={{ overflowX: 'auto' }}>
        <Tabs value={tab} onChange={setTab} items={[
          { value: 'geral', label: 'Visão geral' },
          { value: 'produtos', label: 'Produtos' },
          { value: 'recorrencia', label: 'Recorrência' },
          { value: 'recebiveis', label: 'Taxas e recebíveis' },
          { value: 'caixa', label: 'Caixa' },
          { value: 'fiado', label: 'Fiado' },
          { value: 'estoque', label: 'Estoque' },
        ]} />
      </div>
      <p className="small muted">Período: {fmtDate(from)} a {fmtDate(to)} ({days} dias) · comparação com {fmtDate(prevFrom)} a {fmtDate(prevTo)}</p>
      {!raw ? <div className="spinner" /> : (
        <>
          {tab === 'geral' && <Geral k={k} kp={kp} sales={sales} from={from} to={to} bucket={bucket} setBucket={setBucket} payments={raw.payments.filter((p) => sales.some((s) => s.id === p.saleId))} operators={operators} />}
          {tab === 'produtos' && <Produtos sales={sales} from={from} to={to} list={list} minBp={0} />}
          {tab === 'recorrencia' && <Recorrencia sales={sales} prev={prevSales} all={raw.allSales} from={from} to={to} />}
          {tab === 'recebiveis' && <Recebiveis payments={raw.payments} from={from} to={to} />}
          {tab === 'caixa' && <CaixaRel from={from} to={to} operators={operators} />}
          {tab === 'fiado' && <FiadoRel />}
          {tab === 'estoque' && <EstoqueRel from={from} to={to} bySku={bySku} />}
        </>
      )}
    </>
  );
}

function delta(cur: number, prev: number) {
  if (!prev) return null;
  const d = ((cur - prev) / prev) * 100;
  return <span style={{ color: d >= 0 ? 'var(--ok)' : 'var(--danger)' }}>{d >= 0 ? '▲' : '▼'} {Math.abs(d).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% vs. anterior</span>;
}

function PriceChanges({ sales, operators }: { sales: Sale[]; operators: { id: string; name: string }[] }) {
  const rows = sales
    .filter((s) => s.status === 'concluida')
    .flatMap((s) => s.items.filter((i) => i.priceOverride && !i.stockMovedAtLaunch).map((i) => ({ s, i, o: i.priceOverride! })));
  if (!rows.length) return null;
  const name = (id: string) => operators.find((o) => o.id === id)?.name ?? '—';
  return (
    <Card title="Alterações de preço no PDV" sub="Valem só para a venda; o catálogo não muda.">
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Data e hora</th><th>Venda</th><th>Produto</th><th className="num">Preço original</th><th className="num">Novo preço</th><th>Operador</th><th>Motivo</th></tr></thead>
          <tbody>
            {rows.map(({ s, i, o }) => (
              <tr key={i.id}>
                <td className="small">{fmtDateTime(o.authorizedAt)}</td>
                <td className="small">nº {s.number}</td>
                <td className="small">{i.name}{i.variantName ? ` – ${i.variantName}` : ''}</td>
                <td className="num">{formatBRL(o.originalCents)}</td>
                <td className="num strong">{formatBRL(o.newCents)}</td>
                <td className="small">{name(o.operatorId)}</td>
                <td className="small">{o.reason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Geral({ k, kp, sales, from, to, bucket, setBucket, payments, operators }: { k: ReturnType<typeof kpis>; kp: ReturnType<typeof kpis>; sales: Sale[]; from: string; to: string; bucket: Bucket; setBucket: (b: Bucket) => void; payments: import('../domain/types').Payment[]; operators: { id: string; name: string }[] }) {
  const series = salesSeries(sales, from, to, bucket);
  const byOp = operators.map((o) => {
    const s = sales.filter((x) => x.operatorId === o.id && x.status === 'concluida');
    return { name: o.name, count: s.length, net: sum(s.map((x) => x.totalCents - returnedCents(x))) };
  }).filter((x) => x.count);
  const pm = byPaymentMethod(payments);
  return (
    <>
      <div className="grid cols-4 keep-2">
        <Stat label="Vendas líquidas (faturamento)" value={formatBRL(k.netCents)} hint={delta(k.netCents, kp.netCents)} />
        <Stat label="Nº de vendas" value={k.salesCount} hint={`${formatQty(k.itemsQty)} itens · ${k.canceledCount} cancelada(s)`} />
        <Stat label="Ticket médio" value={formatBRL(k.avgTicketCents)} hint={delta(k.avgTicketCents, kp.avgTicketCents)} />
        <Stat label="Margem estimada" value={k.marginEstimateBp == null ? '—' : formatBp(k.marginEstimateBp)} hint={`${formatBRL(k.marginEstimateCents)}${k.costKnown ? '' : ' · há itens sem custo'}`} />
        <Stat label="Vendas brutas" value={formatBRL(k.grossCents)} hint="Antes de descontos" />
        <Stat label="Descontos" value={formatBRL(k.discountCents)} hint={k.saleDiscountCents ? `${formatBRL(k.saleDiscountCents)} no total da venda` : 'Itens e total da venda'} />
        <Stat label="Promoções aplicadas" value={formatBRL(k.promoDiscountCents)} hint="Tabela − preço promocional" />
        <Stat label="Preços alterados no PDV" value={k.priceChangeCount} hint="Com senha da proprietária" />
        <Stat label="Devoluções" value={formatBRL(k.returnsCents)} />
        <Stat label="Vendido no fiado" value={formatBRL(k.fiadoCents)} hint="Pendente ≠ recebido" />
      </div>
      <Card title="Vendas no período" actions={<Tabs value={bucket} onChange={setBucket} items={[{ value: 'dia', label: 'Dia' }, { value: 'semana', label: 'Semana' }, { value: 'mes', label: 'Mês' }]} />}>
        {series.length > 1 ? <AreaChart data={series.map((s) => ({ label: bucket === 'mes' ? s.key.slice(5) + '/' + s.key.slice(2, 4) : fmtDate(s.key).slice(0, 5), value: s.netCents }))} format={formatBRL} height={220} /> : <BarChart data={series.map((s) => ({ label: s.key, value: s.netCents }))} format={formatBRL} />}
      </Card>
      <PriceChanges sales={sales} operators={operators} />
      <div className="grid cols-2">
        <Card title="Por forma de pagamento" sub="Recebido (bruto) · taxas estimadas" actions={<Button size="sm" variant="ghost" onClick={() => downloadText('formas_pagamento.csv', toCsv([['Forma', 'Qtd', 'Bruto', 'Taxa est.', 'Líquido est.'], ...pm.map((r) => [r.name, r.count, centsToCsv(r.grossCents), centsToCsv(r.feeCents), centsToCsv(r.netCents)])]))}><Download size={14} /></Button>}>
          {pm.length ? <div className="table-wrap"><table className="table"><thead><tr><th>Forma</th><th className="num">Qtd</th><th className="num">Bruto</th><th className="num">Líquido est.</th></tr></thead><tbody>{pm.map((r) => <tr key={r.name}><td className="small">{r.name}</td><td className="num">{r.count}</td><td className="num">{formatBRL(r.grossCents)}</td><td className="num">{formatBRL(r.netCents)}</td></tr>)}</tbody></table></div> : <Empty title="Sem pagamentos" />}
        </Card>
        <Card title="Por operador">
          {byOp.length ? <div className="table-wrap"><table className="table"><thead><tr><th>Operador</th><th className="num">Vendas</th><th className="num">Líquido</th><th className="num">Ticket</th></tr></thead><tbody>{byOp.map((r) => <tr key={r.name}><td className="small">{r.name}</td><td className="num">{r.count}</td><td className="num">{formatBRL(r.net)}</td><td className="num">{formatBRL(Math.round(r.net / r.count))}</td></tr>)}</tbody></table></div> : <Empty title="Sem vendas" />}
        </Card>
      </div>
      <Definitions />
    </>
  );
}

function Definitions() {
  return (
    <Card title={<span className="row nowrap"><Info size={16} /> Como cada indicador é calculado</span>}>
      <div className="grid cols-2 small">
        <div><b>Vendas brutas</b>: preço × quantidade dos itens de vendas concluídas, antes de descontos.</div>
        <div><b>Vendas líquidas (faturamento)</b>: brutas − descontos − devoluções. Canceladas não entram.</div>
        <div><b>Recebido</b>: soma dos pagamentos ativos (exclui fiado). <b>Pendente</b>: saldo de fiado em aberto.</div>
        <div><b>Ticket médio</b>: vendas líquidas ÷ nº de vendas concluídas.</div>
        <div><b>Custo estimado</b>: custo unitário registrado no momento da venda × quantidade líquida.</div>
        <div><b>Margem estimada</b>: (líquidas − custo) ÷ líquidas. Não considera impostos, taxas, perdas ou despesas — <b>não é lucro contábil</b>.</div>
        <div><b>Taxas e líquido</b>: calculados com as taxas cadastradas e vigentes na data de cada pagamento — são estimativas.</div>
        <div><b>Recorrência</b>: médias = unidades vendidas ÷ dias do período (semana = ×7, mês = ×30).</div>
      </div>
    </Card>
  );
}

function Produtos({ sales, from, to, list }: { sales: Sale[]; from: string; to: string; list: ReturnType<typeof useCatalog>['list']; minBp: number }) {
  const rows = useMemo(() => {
    const m = new Map<string, { skuId: string; name: string; qty: number; net: number; cost: number; disc: number }>();
    for (const s of sales) {
      if (s.status !== 'concluida') continue;
      for (const i of s.items) {
        const q = i.qty - i.returnedQty;
        const r = m.get(i.skuId) ?? { skuId: i.skuId, name: i.name + (i.variantName ? ` – ${i.variantName}` : ''), qty: 0, net: 0, cost: 0, disc: 0 };
        r.qty += q;
        r.net += roundCents((i.totalCents * q) / i.qty);
        r.cost += roundCents(i.unitCostCents * q);
        r.disc += i.discountCents;
        m.set(i.skuId, r);
      }
    }
    return [...m.values()].sort((a, b) => b.net - a.net);
  }, [sales]);
  const sold = new Set(rows.map((r) => r.skuId));
  const noSales = list.filter((e) => e.sku.active && e.product.active && !sold.has(e.sku.id));
  const low = [...rows].sort((a, b) => a.qty - b.qty).slice(0, 10);
  return (
    <>
      <Card title="Produtos vendidos" sub={`${fmtDate(from)} a ${fmtDate(to)} · ordenado por faturamento`} actions={<Button size="sm" variant="ghost" onClick={() => downloadText('produtos_vendidos.csv', toCsv([['Produto', 'Qtd', 'Líquido', 'Custo est.', 'Margem est. %'], ...rows.map((r) => [r.name, String(r.qty).replace('.', ','), centsToCsv(r.net), centsToCsv(r.cost), r.net ? ((r.net - r.cost) / r.net * 100).toFixed(1).replace('.', ',') : ''])]))}><Download size={14} /> CSV</Button>}>
        {rows.length ? (
          <>
            <BarChart data={rows.slice(0, 12).map((r) => ({ label: r.name.slice(0, 10), value: r.net }))} format={formatBRL} height={180} />
            <div className="table-wrap mt">
              <table className="table">
                <thead><tr><th>#</th><th>Produto / variação</th><th className="num">Qtd.</th><th className="num">Líquido</th><th className="num">Custo est.</th><th className="num">Margem est.</th></tr></thead>
                <tbody>{rows.map((r, i) => <tr key={r.skuId}><td>{i + 1}</td><td className="small">{r.name}</td><td className="num">{formatQty(r.qty)}</td><td className="num">{formatBRL(r.net)}</td><td className="num">{r.cost ? formatBRL(r.cost) : <Badge tone="warn">sem custo</Badge>}</td><td className="num">{r.net && r.cost ? formatBp(Math.round(((r.net - r.cost) / r.net) * 10000)) : '—'}</td></tr>)}</tbody>
              </table>
            </div>
          </>
        ) : <Empty title="Sem vendas no período" />}
      </Card>
      <div className="grid cols-2">
        <Card title="Menor saída (com venda)">{low.map((r) => <div key={r.skuId} className="row between small" style={{ padding: '4px 0' }}><span>{r.name}</span><b className="num">{formatQty(r.qty)}</b></div>)}</Card>
        <Card title={`Sem venda no período (${noSales.length})`}>{noSales.slice(0, 30).map((e) => <div key={e.sku.id} className="row between small" style={{ padding: '4px 0' }}><span>{e.label}</span><span className="muted">estoque {formatQty(e.sku.stockQty)}</span></div>)}</Card>
      </div>
    </>
  );
}

function Recorrencia({ sales, prev, all, from, to }: { sales: Sale[]; prev: Sale[]; all: Sale[]; from: string; to: string }) {
  const rows = recurrence(sales, prev, from, to, all);
  const days = daysBetweenInclusive(from, to);
  const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 1 : 0 });
  return (
    <Card title="Recorrência de compra por SKU" sub={`Médias calculadas a partir das vendas registradas em ${days} dia(s). Semana = média diária × 7; mês = × 30.`} actions={<Button size="sm" variant="ghost" onClick={() => downloadText('recorrencia.csv', toCsv([['SKU', 'Unidades', 'Dias com venda', 'Média/dia', 'Média/semana', 'Média/mês', 'Última venda', 'Período anterior', 'Variação %', 'Tendência'], ...rows.map((r) => [r.name, r.units, r.daysWithSale, r.perDay.toFixed(2).replace('.', ','), r.perWeek.toFixed(1).replace('.', ','), r.perMonth.toFixed(0), r.lastSale ? fmtDate(r.lastSale) : '', r.prevUnits, r.changePct == null ? '' : r.changePct.toFixed(1).replace('.', ','), r.trend])]))}><Download size={14} /> CSV</Button>}>
      {days < 7 && <div className="alert warn" style={{ marginBottom: 12 }}><Info size={18} /><div>Período curto ({days} dias): as médias semanais e mensais são apenas proporcionais e podem enganar. Prefira 30 dias ou mais.</div></div>}
      {rows.length === 0 ? <Empty icon={<BarChart3 size={26} />} title="Sem vendas no período" /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Produto / variação</th><th className="num">Unid.</th><th className="num">Dias c/ venda</th><th className="num">Por dia</th><th className="num">Por semana</th><th className="num">Por mês</th><th>Última venda</th><th className="num">Anterior</th><th>Tendência</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.skuId}>
                  <td className="small">{r.name}</td>
                  <td className="num strong">{formatQty(r.units)}</td>
                  <td className="num">{r.daysWithSale}</td>
                  <td className="num">{fmt(r.perDay)}</td>
                  <td className="num">{fmt(r.perWeek)}</td>
                  <td className="num">{fmt(r.perMonth)}</td>
                  <td className="small">{r.lastSale ? fmtDate(r.lastSale) : '—'}</td>
                  <td className="num">{formatQty(r.prevUnits)}{r.changePct != null && <div className="tiny" style={{ color: r.changePct >= 0 ? 'var(--ok)' : 'var(--danger)' }}>{r.changePct >= 0 ? '+' : ''}{r.changePct.toFixed(0)}%</div>}</td>
                  <td>{r.trend === 'alta' ? <Badge tone="ok"><TrendingUp size={12} /> alta</Badge> : r.trend === 'queda' ? <Badge tone="danger"><TrendingDown size={12} /> queda</Badge> : r.trend === 'estavel' ? <Badge tone="neutral"><Minus size={12} /> estável</Badge> : <Badge tone="warn">poucos dados</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="tiny muted mt">Uso: apoio à decisão de compra. Nenhum pedido é feito automaticamente. “Poucos dados” = menos de 3 dias com venda ou período menor que 7 dias.</p>
    </Card>
  );
}

function Recebiveis({ payments, from, to }: { payments: import('../domain/types').Payment[]; from: string; to: string }) {
  const { operator, toast, fail, confirm, isAdmin } = useApp();
  const active = payments.filter((p) => p.status === 'ativo');
  const rows = byPaymentMethod(active);
  const g = sum(active.map((p) => p.amountCents));
  const f = sum(active.map((p) => p.feeCents));
  const withActual = active.filter((p) => p.actualNetCents != null);
  const div = sum(withActual.map((p) => (p.actualNetCents ?? 0) - p.netCents));
  return (
    <>
      <div className="grid cols-4 keep-2">
        <Stat label="Recebido bruto" value={formatBRL(g)} hint="Inclui recebimentos de fiado" />
        <Stat label="Taxas estimadas" value={formatBRL(f)} />
        <Stat label="Líquido estimado" value={formatBRL(g - f)} />
        <Stat label="Divergência realizado × estimado" value={formatBRL(div)} hint={`${withActual.length} pagamento(s) conciliado(s)`} tone={div < 0 ? 'danger' : undefined} />
      </div>
      <Card title="Por modalidade e maquininha" sub="Estimativas com as taxas cadastradas e vigentes na data de cada pagamento" actions={
        <div className="row">
          <Button size="sm" variant="ghost" onClick={() => downloadText(`recebiveis_${from}_${to}.csv`, toCsv([['Forma/maquininha', 'Qtd', 'Bruto', 'Taxa', 'Líquido est.', 'Realizado informado'], ...rows.map((r) => [r.name, r.count, centsToCsv(r.grossCents), centsToCsv(r.feeCents), centsToCsv(r.netCents), centsToCsv(r.actualCents)])]))}><Download size={14} /> CSV</Button>
          {isAdmin && <Button size="sm" onClick={async () => {
            const r = await confirm({ title: 'Recalcular taxas do período', message: 'Aplica as tabelas de taxas vigentes às datas de cada pagamento deste período. Use somente se as taxas foram cadastradas/corrigidas depois das vendas. Cada alteração fica registrada no pagamento e na auditoria.', requireReason: true, confirmLabel: 'Recalcular' });
            if (!r) return;
            try {
              const n = await recalcFees(operator!.id, active.filter((p) => p.acquirerId).map((p) => p.id), r.reason);
              toast('success', `${n} pagamento(s) recalculado(s).`);
            } catch (e) {
              fail(e);
            }
          }}>Recalcular taxas…</Button>}
        </div>
      }>
        {rows.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Forma · maquininha</th><th className="num">Qtd</th><th className="num">Bruto</th><th className="num">Taxa</th><th className="num">Líquido est.</th><th className="num">Realizado</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.name}><td className="small">{r.name}</td><td className="num">{r.count}</td><td className="num">{formatBRL(r.grossCents)}</td><td className="num">{formatBRL(r.feeCents)}</td><td className="num">{formatBRL(r.netCents)}</td><td className="num">{r.actualCount ? `${formatBRL(r.actualCents)} (${r.actualCount})` : '—'}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <Empty title="Sem pagamentos" />}
        <p className="tiny muted mt">Para informar o valor efetivamente creditado, abra a venda no Histórico e use “Informar” no pagamento.</p>
      </Card>
    </>
  );
}

function CaixaRel({ from, to, operators }: { from: string; to: string; operators: { id: string; name: string }[] }) {
  const sessions = useLiveQuery(() => db.cashSessions.where('openedAt').between(dayStartISO(from), dayEndISO(to), true, true).toArray(), [from, to]) ?? [];
  const closed = sessions.filter((s) => s.closing);
  const totalDiff = sum(closed.map((s) => s.closing!.diffCents));
  return (
    <>
      <div className="grid cols-3">
        <Stat label="Sessões fechadas" value={closed.length} />
        <Stat label="Diferença acumulada" value={formatBRL(totalDiff)} tone={totalDiff ? 'danger' : 'ok'} />
        <Stat label="Sessões com diferença" value={closed.filter((s) => s.closing!.diffCents !== 0).length} />
      </div>
      <Card title="Fechamentos">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Data</th><th>Operador</th><th className="num">Esperado</th><th className="num">Contado</th><th className="num">Diferença</th><th className="num">Retirado</th><th className="num">Troco</th></tr></thead>
            <tbody>{closed.map((s) => <tr key={s.id}><td className="small">{fmtDate(s.openedAt)}</td><td className="small">{operators.find((o) => o.id === s.closing!.operatorId)?.name}</td><td className="num">{formatBRL(s.closing!.expectedCents)}</td><td className="num">{formatBRL(s.closing!.countedCents)}</td><td className="num"><Badge tone={s.closing!.diffCents ? 'danger' : 'ok'}>{formatBRL(s.closing!.diffCents)}</Badge></td><td className="num">{formatBRL(s.closing!.withdrawCents)}</td><td className="num">{formatBRL(s.closing!.leaveCents)}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function FiadoRel() {
  const recs = useLiveQuery(() => db.receivables.toArray(), []) ?? [];
  const events = useLiveQuery(() => db.receivableEvents.toArray(), []) ?? [];
  const { customers } = useLookups();
  const today = localDay();
  const open = recs.filter((r) => r.status === 'aberto');
  const late = open.filter((r) => r.dueDate && r.dueDate < today);
  const received = sum(events.filter((e) => e.type === 'baixa').map((e) => e.amountCents));
  return (
    <>
      <div className="grid cols-4 keep-2">
        <Stat label="Em aberto" value={formatBRL(sum(open.map((r) => r.balanceCents)))} />
        <Stat label="Em atraso" value={formatBRL(sum(late.map((r) => r.balanceCents)))} tone={late.length ? 'danger' : undefined} hint={`${late.length} conta(s)`} />
        <Stat label="Total já recebido" value={formatBRL(received)} />
        <Stat label="Cancelado/perdoado" value={formatBRL(sum(events.filter((e) => e.type === 'cancelamento').map((e) => e.amountCents)))} />
      </div>
      <Card title="Contas em aberto">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Cliente</th><th>Origem</th><th>Previsão</th><th className="num">Saldo</th></tr></thead>
            <tbody>{open.map((r) => <tr key={r.id}><td className="small">{customers.find((c) => c.id === r.customerId)?.name}</td><td className="small">{r.description}</td><td>{r.dueDate ? <Badge tone={r.dueDate < today ? 'danger' : 'neutral'}>{fmtDate(r.dueDate)}</Badge> : '—'}</td><td className="num">{formatBRL(r.balanceCents)}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function EstoqueRel({ from, to, bySku }: { from: string; to: string; bySku: ReturnType<typeof useCatalog>['bySku'] }) {
  const mvs = useLiveQuery(() => db.stockMovements.where('at').between(dayStartISO(from), dayEndISO(to), true, true).toArray(), [from, to]) ?? [];
  const byType = new Map<string, { qty: number; value: number; n: number }>();
  for (const m of mvs) {
    const r = byType.get(m.type) ?? { qty: 0, value: 0, n: 0 };
    r.qty += m.qty;
    r.value += roundCents(m.qty * m.unitCostCents);
    r.n++;
    byType.set(m.type, r);
  }
  const negatives = [...bySku.values()].filter((e) => !e.linked && e.sku.stockQty < 0);
  const losses = mvs.filter((m) => ['perda', 'avaria', 'consumo', 'inventario', 'ajuste', 'correcao'].includes(m.type));
  return (
    <>
      <Card title="Movimentações por tipo (custo estimado)">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Tipo</th><th className="num">Registros</th><th className="num">Quantidade</th><th className="num">Valor (custo)</th></tr></thead>
            <tbody>{[...byType.entries()].map(([t, r]) => <tr key={t}><td className="small">{t}</td><td className="num">{r.n}</td><td className="num">{formatQty(r.qty)}</td><td className="num">{formatBRL(r.value)}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>
      <div className="grid cols-2">
        <Card title={`Saldos negativos (${negatives.length})`} sub="Vendas sem estoque registradas para revisão">{negatives.map((e) => <div key={e.sku.id} className="row between small" style={{ padding: '4px 0' }}><span>{e.label}</span><Badge tone="danger">{formatQty(e.sku.stockQty)}</Badge></div>)}</Card>
        <Card title="Perdas, ajustes e divergências">{losses.slice(0, 40).map((m) => <div key={m.id} className="small" style={{ padding: '4px 0' }}><b>{bySku.get(m.skuId)?.label}</b> · {m.type} {formatQty(m.qty)} <span className="muted">— {m.reason}</span></div>)}</Card>
      </div>
    </>
  );
}
