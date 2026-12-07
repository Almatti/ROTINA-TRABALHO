// Indicadores e recorrência. Todas as definições estão documentadas aqui e na tela de Relatórios.
//  - Vendas brutas: soma de (preço × qtd) dos itens de vendas concluídas, antes de descontos.
//  - Vendas brutas já consideram o preço promocional/alterado da linha.
//  - Promoções: diferença entre o preço de tabela e o promocional (informativo, fora das brutas).
//  - Descontos: soma dos descontos manuais nos itens, incluindo a parte do desconto no total.
//  - Vendas líquidas (faturamento): brutas − descontos − devoluções. Vendas canceladas não entram.
//  - Recebido: pagamentos ativos (exceto fiado). Pendente: saldo de fiado em aberto.
//  - Ticket médio: vendas líquidas ÷ nº de vendas concluídas.
//  - Custo estimado: custo unitário registrado NO MOMENTO da venda × qtd líquida.
//  - Margem estimada: (líquidas − custo estimado) ÷ líquidas. NÃO é resultado contábil.
import type { Payment, Sale } from './types';
import { addDays, daysBetweenInclusive, localDay, monthKey, weekStart } from './dates';
import { roundCents, sum } from './money';

export interface SalesKpis {
  salesCount: number;
  canceledCount: number;
  itemsQty: number;
  grossCents: number;
  discountCents: number;
  returnsCents: number;
  netCents: number;
  avgTicketCents: number;
  costCents: number;
  costKnown: boolean;
  marginEstimateCents: number;
  marginEstimateBp: number | null;
  fiadoCents: number;
  promoDiscountCents: number;
  saleDiscountCents: number;
  priceChangeCount: number;
}

export function returnedCents(sale: Sale): number {
  return sum(sale.items.map((i) => (i.returnedQty > 0 ? roundCents((i.totalCents * i.returnedQty) / i.qty) : 0)));
}

export function kpis(sales: Sale[]): SalesKpis {
  const done = sales.filter((s) => s.status === 'concluida');
  const gross = sum(done.flatMap((s) => s.items.map((i) => roundCents(i.unitPriceCents * i.qty))));
  const disc = sum(done.flatMap((s) => s.items.map((i) => i.discountCents)));
  const ret = sum(done.map(returnedCents));
  const net = gross - disc - ret;
  let costKnown = true;
  const cost = sum(
    done.flatMap((s) =>
      s.items.map((i) => {
        if (!i.unitCostCents) costKnown = false;
        return roundCents(i.unitCostCents * (i.qty - i.returnedQty));
      }),
    ),
  );
  return {
    salesCount: done.length,
    canceledCount: sales.length - done.length,
    itemsQty: sum(done.flatMap((s) => s.items.map((i) => i.qty - i.returnedQty))),
    grossCents: gross,
    discountCents: disc,
    returnsCents: ret,
    netCents: net,
    avgTicketCents: done.length ? Math.round(net / done.length) : 0,
    costCents: cost,
    costKnown,
    marginEstimateCents: net - cost,
    promoDiscountCents: sum(done.flatMap((s) => s.items.map((i) => i.promoDiscountCents ?? 0))),
    saleDiscountCents: sum(done.map((s) => s.saleDiscountCents ?? 0)),
    priceChangeCount: done.reduce((a, s) => a + s.items.filter((i) => i.priceOverride && !i.stockMovedAtLaunch).length, 0),
    marginEstimateBp: net > 0 ? Math.round(((net - cost) / net) * 10000) : null,
    fiadoCents: sum(done.map((s) => s.fiadoCents)),
  };
}

export type Bucket = 'dia' | 'semana' | 'mes';
export function bucketKey(iso: string, b: Bucket): string {
  const d = localDay(iso);
  return b === 'dia' ? d : b === 'semana' ? weekStart(d) : monthKey(d);
}

export function salesSeries(sales: Sale[], from: string, to: string, b: Bucket): { key: string; netCents: number; count: number }[] {
  const keys: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const k = bucketKey(d + 'T12:00:00', b);
    if (!keys.includes(k)) keys.push(k);
  }
  const map = new Map(keys.map((k) => [k, { key: k, netCents: 0, count: 0 }]));
  for (const s of sales) {
    if (s.status !== 'concluida') continue;
    const k = bucketKey(s.completedAt, b);
    const row = map.get(k);
    if (!row) continue;
    row.netCents += s.totalCents - returnedCents(s);
    row.count += 1;
  }
  return [...map.values()];
}

export function byPaymentMethod(payments: Payment[]) {
  const map = new Map<string, { name: string; kind: string; grossCents: number; feeCents: number; netCents: number; count: number; actualCents: number; actualCount: number }>();
  for (const p of payments) {
    if (p.status !== 'ativo') continue;
    const key = p.methodName + '|' + (p.acquirerName || '');
    const row = map.get(key) ?? { name: p.methodName + (p.acquirerName ? ` · ${p.acquirerName}` : ''), kind: p.kind, grossCents: 0, feeCents: 0, netCents: 0, count: 0, actualCents: 0, actualCount: 0 };
    row.grossCents += p.amountCents;
    row.feeCents += p.feeCents;
    row.netCents += p.netCents;
    row.count += 1;
    if (p.actualNetCents != null) {
      row.actualCents += p.actualNetCents;
      row.actualCount += 1;
    }
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.grossCents - a.grossCents);
}

// ----- Recorrência por SKU -----
export interface Recurrence {
  skuId: string;
  name: string;
  units: number;
  netCents: number;
  daysWithSale: number;
  perDay: number;
  perWeek: number;
  perMonth: number;
  lastSale: string;
  prevUnits: number;
  changePct: number | null;
  trend: 'alta' | 'queda' | 'estavel' | 'dados_insuficientes';
  lowData: boolean;
  daily: Record<string, number>;
}

export function recurrence(sales: Sale[], prevSales: Sale[], from: string, to: string, allSalesForLast: Sale[] = sales): Recurrence[] {
  const days = daysBetweenInclusive(from, to);
  const map = new Map<string, Recurrence>();
  for (const s of sales) {
    if (s.status !== 'concluida') continue;
    const day = localDay(s.completedAt);
    for (const i of s.items) {
      const q = i.qty - i.returnedQty;
      if (q <= 0) continue;
      const r =
        map.get(i.skuId) ??
        ({ skuId: i.skuId, name: i.name + (i.variantName ? ` – ${i.variantName}` : ''), units: 0, netCents: 0, daysWithSale: 0, perDay: 0, perWeek: 0, perMonth: 0, lastSale: '', prevUnits: 0, changePct: null, trend: 'dados_insuficientes', lowData: true, daily: {} } as Recurrence);
      r.units += q;
      r.netCents += roundCents((i.totalCents * q) / i.qty);
      r.daily[day] = (r.daily[day] ?? 0) + q;
      map.set(i.skuId, r);
    }
  }
  const prevMap = new Map<string, number>();
  for (const s of prevSales) {
    if (s.status !== 'concluida') continue;
    for (const i of s.items) prevMap.set(i.skuId, (prevMap.get(i.skuId) ?? 0) + (i.qty - i.returnedQty));
  }
  const last = new Map<string, string>();
  for (const s of allSalesForLast) {
    if (s.status !== 'concluida') continue;
    for (const i of s.items) if ((last.get(i.skuId) ?? '') < s.completedAt) last.set(i.skuId, s.completedAt);
  }
  const mid = addDays(from, Math.floor(days / 2));
  for (const r of map.values()) {
    r.daysWithSale = Object.keys(r.daily).length;
    r.perDay = r.units / days;
    r.perWeek = r.perDay * 7;
    r.perMonth = r.perDay * 30;
    r.lastSale = last.get(r.skuId) ?? '';
    r.prevUnits = prevMap.get(r.skuId) ?? 0;
    r.changePct = r.prevUnits > 0 ? ((r.units - r.prevUnits) / r.prevUnits) * 100 : null;
    r.lowData = days < 7 || r.daysWithSale < 3;
    if (r.lowData) r.trend = 'dados_insuficientes';
    else {
      const first = sum(Object.entries(r.daily).filter(([d]) => d < mid).map(([, q]) => q));
      const second = r.units - first;
      const firstDays = daysBetweenInclusive(from, addDays(mid, -1));
      const secondDays = days - firstDays;
      const a = first / Math.max(1, firstDays);
      const b = second / Math.max(1, secondDays);
      const delta = a === 0 ? (b > 0 ? 1 : 0) : (b - a) / a;
      r.trend = delta > 0.15 ? 'alta' : delta < -0.15 ? 'queda' : 'estavel';
    }
  }
  return [...map.values()].sort((a, b) => b.units - a.units);
}
