// Precificação: margem, markup, preços sugeridos, simulação e aplicação por variação.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Calculator, Info, Search } from 'lucide-react';
import { db } from '../data/db';
import { formatBRL, formatBp } from '../domain/money';
import { fmtDateTime } from '../domain/dates';
import { pricing } from '../domain/pricing';
import { useApp } from '../app/context';
import { searchCatalog, useCatalog, type CatalogEntry } from '../app/hooks';
import { updatePrice } from '../services/products';
import { Badge, Button, Card, Field, Input, MoneyInput, Stat, Thumb } from '../ui/kit';

export function PrecificacaoPage() {
  const { settings } = useApp();
  const { list } = useCatalog();
  const [q, setQ] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [sel, setSel] = useState<string>('');
  const rows = searchCatalog(list, q).filter((e) => !onlyLow || pricing(e.sku.costCents, e.sku.priceCents, settings.minMarginBp, settings.targetMarginBp).belowMin);
  const low = list.filter((e) => pricing(e.sku.costCents, e.sku.priceCents, settings.minMarginBp, settings.targetMarginBp).belowMin).length;
  const noCost = list.filter((e) => !e.sku.costCents).length;
  const selected = list.find((e) => e.sku.id === sel);
  return (
    <>
      <div className="grid cols-4 keep-2">
        <Stat label="Margem mínima" value={formatBp(settings.minMarginBp)} hint="Configurações → Loja" />
        <Stat label="Margem desejada" value={formatBp(settings.targetMarginBp)} />
        <Stat label="Abaixo da mínima" value={low} tone={low ? 'danger' : 'ok'} />
        <Stat label="Sem custo cadastrado" value={noCost} tone={noCost ? 'warn' : undefined} hint="Margem não calculável" />
      </div>
      <div className={selected ? 'grid split-grid' : 'grid'}>
        <Card>
          <div className="row" style={{ marginBottom: 14 }}>
            <div className="input-icon grow" style={{ minWidth: 200 }}>
              <Search size={18} />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto/variação" />
            </div>
            <button className={`chip ${onlyLow ? 'active' : ''}`} onClick={() => setOnlyLow(!onlyLow)}>
              <AlertTriangle size={14} /> Só abaixo da mínima
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Produto</th><th className="num">Custo</th><th className="num">Preço</th><th className="num hide-mobile">Lucro</th><th className="num">Margem</th><th className="num hide-mobile">Markup</th><th className="num hide-mobile">Sugerido ({formatBp(settings.targetMarginBp)})</th></tr></thead>
              <tbody>
                {rows.map((e) => {
                  const p = pricing(e.sku.costCents, e.sku.priceCents, settings.minMarginBp, settings.targetMarginBp);
                  return (
                    <tr key={e.sku.id} className="clickable" onClick={() => setSel(e.sku.id)} style={sel === e.sku.id ? { outline: '2px solid var(--sky-300)' } : undefined}>
                      <td className="small"><div className="row nowrap"><Thumb imageId={e.sku.imageId || e.product.imageId} /><span className="ellipsis">{e.label}</span></div></td>
                      <td className="num">{e.sku.costCents ? formatBRL(e.sku.costCents) : <Badge tone="warn">sem custo</Badge>}</td>
                      <td className="num">{formatBRL(e.sku.priceCents)}</td>
                      <td className="num hide-mobile">{formatBRL(p.profitCents)}</td>
                      <td className="num">{p.marginBp == null ? '—' : <Badge tone={p.belowMin ? 'danger' : p.marginBp < settings.targetMarginBp ? 'warn' : 'ok'}>{formatBp(p.marginBp)}</Badge>}</td>
                      <td className="num hide-mobile">{p.markupBp == null ? '—' : formatBp(p.markupBp)}</td>
                      <td className="num hide-mobile">{e.sku.costCents ? formatBRL(p.priceForTargetCents ?? 0) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        {selected && <Simulator entry={selected} key={selected.sku.id + selected.sku.updatedAt} />}
      </div>
      <Card title="Como os indicadores são calculados" sub="Valores estimados com base apenas no custo cadastrado">
        <div className="grid cols-3">
          <div className="stack"><strong>Margem (%)</strong><code className="small">(preço − custo) ÷ preço × 100</code><span className="tiny muted">Quanto do preço de venda sobra após o custo.</span></div>
          <div className="stack"><strong>Markup (%)</strong><code className="small">(preço − custo) ÷ custo × 100</code><span className="tiny muted">Quanto foi acrescentado sobre o custo. Não confundir com margem.</span></div>
          <div className="stack"><strong>Preço para margem alvo</strong><code className="small">custo ÷ (1 − margem alvo)</code><span className="tiny muted">Ex.: custo R$ 10,00 → 30% = R$ 14,29 · 40% = R$ 16,67.</span></div>
        </div>
        <div className="alert warn mt"><Info size={18} /><div>A margem estimada não considera impostos, taxas de cartão/maquininha, perdas, frete, aluguel ou outros custos indiretos não cadastrados. Não é resultado contábil.</div></div>
      </Card>
    </>
  );
}

function Simulator({ entry }: { entry: CatalogEntry }) {
  const { settings, operator, toast, fail } = useApp();
  const [cost, setCost] = useState(entry.sku.costCents);
  const [price, setPrice] = useState(entry.sku.priceCents);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const cur = pricing(entry.sku.costCents, entry.sku.priceCents, settings.minMarginBp, settings.targetMarginBp);
  const sim = pricing(cost, price, settings.minMarginBp, settings.targetMarginBp);
  const history = useLiveQuery(() => db.priceHistory.where('skuId').equals(entry.sku.id).reverse().sortBy('at'), [entry.sku.id]) ?? [];
  const changed = cost !== entry.sku.costCents || price !== entry.sku.priceCents;
  return (
    <Card title={<span className="row nowrap"><Calculator size={18} /> Simulação</span>} sub={entry.label}>
      <div className="stack">
        <div className="grid cols-2 keep-2">
          <Field label="Custo unitário"><MoneyInput value={cost} onChange={setCost} /></Field>
          <Field label="Preço de venda"><MoneyInput value={price} onChange={setPrice} /></Field>
        </div>
        <div className="card hero tight">
          <div className="grid cols-3 keep-2">
            <div><div className="tiny muted">Lucro bruto/un.</div><div className="strong num" style={{ fontSize: 20 }}>{formatBRL(sim.profitCents)}</div></div>
            <div><div className="tiny muted">Margem</div><div className="strong num" style={{ fontSize: 20 }}>{sim.marginBp == null ? '—' : formatBp(sim.marginBp)}</div></div>
            <div><div className="tiny muted">Markup</div><div className="strong num" style={{ fontSize: 20 }}>{sim.markupBp == null ? '—' : formatBp(sim.markupBp)}</div></div>
          </div>
          {changed && <div className="tiny muted mt">Atual: margem {cur.marginBp == null ? '—' : formatBp(cur.marginBp)} · preço {formatBRL(entry.sku.priceCents)}</div>}
        </div>
        {sim.belowMin && <Badge tone="danger"><AlertTriangle size={12} /> Abaixo da margem mínima de {formatBp(settings.minMarginBp)}</Badge>}
        <div className="row">
          <Button size="sm" onClick={() => setPrice(sim.priceForMinCents ?? price)} disabled={!cost}>Usar preço p/ mínima: {formatBRL(sim.priceForMinCents ?? 0)}</Button>
          <Button size="sm" onClick={() => setPrice(sim.priceForTargetCents ?? price)} disabled={!cost}>Usar preço p/ desejada: {formatBRL(sim.priceForTargetCents ?? 0)}</Button>
        </div>
        <Field label="Motivo da alteração">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: reajuste do fornecedor" />
        </Field>
        <div className="row">
          <Button variant="ghost" onClick={() => { setCost(entry.sku.costCents); setPrice(entry.sku.priceCents); }} disabled={!changed}>Desfazer simulação</Button>
          <Button variant="primary" loading={busy} disabled={!changed} onClick={async () => {
            setBusy(true);
            try {
              await updatePrice(operator!.id, entry.sku.id, cost, price, reason);
              toast('success', 'Preço/custo aplicado a esta variação.');
              setReason('');
            } catch (e) {
              fail(e);
            } finally {
              setBusy(false);
            }
          }}>Aplicar nesta variação</Button>
        </div>
        <div className="divider" />
        <strong className="small">Histórico</strong>
        <div className="stack" style={{ maxHeight: 220, overflow: 'auto' }}>
          {history.map((h) => (
            <div key={h.id} className="tiny">
              <span className="muted">{fmtDateTime(h.at)}</span> · custo {formatBRL(h.oldCostCents)}→{formatBRL(h.newCostCents)} · preço {formatBRL(h.oldPriceCents)}→{formatBRL(h.newPriceCents)} · {h.reason}
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
