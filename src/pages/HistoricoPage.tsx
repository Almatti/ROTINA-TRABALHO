// Histórico pesquisável: vendas (com cancelamento e devolução) e trilha de auditoria.
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Ban, Download, Eye, Filter, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { useDelete } from '../app/useDelete';
import { deleteSale } from '../services/deletions';
import { db } from '../data/db';
import type { CardBrand, Sale } from '../domain/types';
import { formatBRL, formatBp, formatQty } from '../domain/money';
import { addDays, dayEndISO, dayStartISO, fmtDate, fmtDateTime, localDay } from '../domain/dates';
import { centsToCsv, downloadText, toCsv } from '../domain/csv';
import { returnedCents } from '../domain/reports';
import { useApp } from '../app/context';
import { useCatalog, useLookups } from '../app/hooks';
import { cancelSale, returnItems } from '../services/sales';
import { printReceipt } from '../services/receipt';
import { setActualNet, setCardBrand } from '../services/payments';
import { CARD_BRANDS } from '../domain/fees';
import { Alert, Badge, Button, Card, Empty, Field, Input, Modal, MoneyInput, NumberInput, Select, Tabs } from '../ui/kit';

export function HistoricoPage() {
  const [tab, setTab] = useState<'vendas' | 'auditoria'>('vendas');
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[{ value: 'vendas', label: 'Vendas e pagamentos' }, { value: 'auditoria', label: 'Registro de auditoria' }]} />
      {tab === 'vendas' ? <Vendas /> : <Auditoria />}
    </>
  );
}

function Vendas() {
  const { operators } = useApp();
  const { allMethods, customers, categories } = useLookups();
  const { list } = useCatalog();
  const [from, setFrom] = useState(addDays(localDay(), -6));
  const [to, setTo] = useState(localDay());
  const [fromT, setFromT] = useState('00:00');
  const [toT, setToT] = useState('23:59');
  const [op, setOp] = useState('');
  const [method, setMethod] = useState('');
  const [status, setStatus] = useState('');
  const [customer, setCustomer] = useState('');
  const [sku, setSku] = useState('');
  const [cat, setCat] = useState('');
  const [min, setMin] = useState(0);
  const [max, setMax] = useState(0);
  const [num, setNum] = useState('');
  const [open, setOpen] = useState<Sale | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const data = useLiveQuery(async () => {
    const start = new Date(dayStartISO(from));
    const [h1, m1] = fromT.split(':').map(Number);
    start.setHours(h1, m1);
    const end = new Date(dayEndISO(to));
    const [h2, m2] = toT.split(':').map(Number);
    end.setHours(h2, m2, 59, 999);
    const sales = await db.sales.where('completedAt').between(start.toISOString(), end.toISOString(), true, true).reverse().toArray();
    const ids = new Set(sales.map((s) => s.id));
    const pays = (await db.payments.where('createdAt').between(start.toISOString(), end.toISOString(), true, true).toArray()).filter((p) => ids.has(p.saleId));
    return { sales, pays };
  }, [from, to, fromT, toT]);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.sales.filter((s) => {
      if (num && String(s.number) !== num.trim()) return false;
      if (op && s.operatorId !== op) return false;
      if (status === 'fiado' && !s.fiadoCents) return false;
      if ((status === 'concluida' || status === 'cancelada') && s.status !== status) return false;
      if (status === 'negativo' && !s.negativeStock) return false;
      if (customer && s.customerId !== customer) return false;
      if (sku && !s.items.some((i) => i.skuId === sku)) return false;
      if (cat && !s.items.some((i) => i.categoryId === cat)) return false;
      if (min && s.totalCents < min) return false;
      if (max && s.totalCents > max) return false;
      if (method && !data.pays.some((p) => p.saleId === s.id && p.methodId === method)) return false;
      return true;
    });
  }, [data, num, op, status, customer, sku, cat, min, max, method]);

  const total = filtered.filter((s) => s.status === 'concluida').reduce((a, s) => a + s.totalCents - returnedCents(s), 0);
  const name = (id: string) => operators.find((o) => o.id === id)?.name ?? '—';

  const exportCsv = () => {
    const rows: (string | number)[][] = [['Nº', 'Data', 'Operador', 'Situação', 'Cliente', 'Itens', 'Total', 'Fiado', 'Pagamentos']];
    for (const s of filtered) {
      const p = (data?.pays ?? []).filter((x) => x.saleId === s.id);
      rows.push([s.number, fmtDateTime(s.completedAt), name(s.operatorId), s.status, customers.find((c) => c.id === s.customerId)?.name ?? '', s.items.map((i) => `${i.qty}x ${i.name} ${i.variantName}`).join(' | '), centsToCsv(s.totalCents), centsToCsv(s.fiadoCents), p.map((x) => `${x.methodName} ${centsToCsv(x.amountCents)}`).join(' | ')]);
    }
    downloadText(`vendas_${from}_${to}.csv`, toCsv(rows));
  };

  return (
    <>
      <Card>
        <div className="row">
          <Field label="De"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Hora"><Input type="time" value={fromT} onChange={(e) => setFromT(e.target.value)} style={{ width: 110 }} /></Field>
          <Field label="Até"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Hora"><Input type="time" value={toT} onChange={(e) => setToT(e.target.value)} style={{ width: 110 }} /></Field>
          <Field label="Nº da venda"><Input value={num} onChange={(e) => setNum(e.target.value)} style={{ width: 110 }} inputMode="numeric" /></Field>
          <div className="grow" />
          <Button variant="ghost" onClick={() => setShowFilters(!showFilters)}><Filter size={16} /> Mais filtros</Button>
          <Button onClick={exportCsv}><Download size={16} /> CSV</Button>
        </div>
        {showFilters && (
          <div className="grid cols-4 mt">
            <Field label="Operador"><Select value={op} onChange={setOp}><option value="">Todos</option>{operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
            <Field label="Forma de pagamento"><Select value={method} onChange={setMethod}><option value="">Todas</option>{allMethods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
            <Field label="Situação"><Select value={status} onChange={setStatus}><option value="">Todas</option><option value="concluida">Concluída</option><option value="cancelada">Cancelada</option><option value="fiado">Com fiado</option><option value="negativo">Com estoque negativo</option></Select></Field>
            <Field label="Cliente"><Select value={customer} onChange={setCustomer}><option value="">Todos</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Produto / variação"><Select value={sku} onChange={setSku}><option value="">Todos</option>{list.map((e) => <option key={e.sku.id} value={e.sku.id}>{e.label}</option>)}</Select></Field>
            <Field label="Categoria"><Select value={cat} onChange={setCat}><option value="">Todas</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Valor mínimo"><MoneyInput value={min} onChange={setMin} /></Field>
            <Field label="Valor máximo"><MoneyInput value={max} onChange={setMax} /></Field>
          </div>
        )}
      </Card>
      <Card title={`${filtered.length} venda(s)`} sub={`Líquido no filtro: ${formatBRL(total)}`}>
        {!data ? <div className="spinner" /> : filtered.length === 0 ? <Empty title="Nenhuma venda no período/filtro" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nº</th><th>Data/hora</th><th className="hide-mobile">Operador</th><th>Itens</th><th>Pagamento</th><th className="num">Total</th><th>Situação</th><th></th></tr></thead>
              <tbody>
                {filtered.slice(0, 500).map((s) => {
                  const p = (data.pays ?? []).filter((x) => x.saleId === s.id);
                  return (
                    <tr key={s.id} className="clickable" onClick={() => setOpen(s)}>
                      <td className="strong">{s.number}</td>
                      <td className="small">{fmtDateTime(s.completedAt)}</td>
                      <td className="small hide-mobile">{name(s.operatorId)}</td>
                      <td className="small ellipsis" style={{ maxWidth: 260 }}>{s.items.map((i) => `${formatQty(i.qty)}× ${i.name}${i.variantName ? ' ' + i.variantName : ''}`).join(', ')}</td>
                      <td className="small">{[...new Set(p.map((x) => x.methodName))].join(' + ')}{s.fiadoCents ? ' + Fiado' : ''}</td>
                      <td className="num strong">{formatBRL(s.totalCents)}</td>
                      <td>
                        <div className="row" style={{ gap: 4 }}>
                          <Badge tone={s.status === 'concluida' ? 'ok' : 'danger'}>{s.status}</Badge>
                          {s.fiadoCents > 0 && <Badge tone="warn">fiado</Badge>}
                          {s.items.some((i) => i.returnedQty > 0) && <Badge tone="neutral">devolução</Badge>}
                          {s.negativeStock && <Badge tone="warn">est. negativo</Badge>}
                        </div>
                      </td>
                      <td><Eye size={16} className="muted" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {open && <SaleDetail saleId={open.id} onClose={() => setOpen(null)} />}
    </>
  );
}

function SaleDetail({ saleId, onClose }: { saleId: string; onClose: () => void }) {
  const { operators, operator, toast, fail, confirm, requestAdmin, isAdmin } = useApp();
  const { methods, customers } = useLookups();
  const sale = useLiveQuery(() => db.sales.get(saleId), [saleId]);
  const pays = useLiveQuery(() => db.payments.where('saleId').equals(saleId).toArray(), [saleId]) ?? [];
  const audit = useLiveQuery(() => db.audit.where('entityId').equals(saleId).sortBy('at'), [saleId]) ?? [];
  const [ret, setRet] = useState(false);
  const [actual, setActual] = useState<string | null>(null);
  const del = useDelete();
  if (!sale) return null;
  const delBtn = (
    <Button variant="danger" className="solid" onClick={async () => {
      if (await del({ title: `Excluir a venda nº ${sale.number}`, message: 'A venda some do histórico e dos relatórios: o estoque volta, os pagamentos saem do caixa e o fiado desta venda é apagado. Se ela veio de uma conta de cliente, os itens voltam a ficar pendentes na conta. Para devolução real ao cliente, prefira "Cancelar venda".', run: (op, reason) => deleteSale(op, sale.id, reason), done: `Venda nº ${sale.number} excluída.` })) onClose();
    }}><Trash2 size={16} /> Excluir venda</Button>
  );
  const printBtn = <Button onClick={() => printReceipt(sale.id).catch(fail)}><Printer size={16} /> Imprimir comprovante</Button>;
  const name = (id: string) => operators.find((o) => o.id === id)?.name ?? '—';
  return (
    <Modal title={`Venda nº ${sale.number}`} size="wide" onClose={onClose} footer={
      sale.status === 'concluida' ? (
        <>
          {printBtn}
          <Button onClick={() => setRet(true)}><RotateCcw size={16} /> Devolução de itens</Button>
          <Button variant="danger" onClick={async () => {
            const adm = isAdmin ? operator!.id : await requestAdmin('Cancelar uma venda concluída exige autorização.');
            if (!adm) return;
            const r = await confirm({ title: 'Cancelar venda', message: 'O estoque será devolvido e os pagamentos estornados (pagamentos em dinheiro saem da gaveta). Nada é apagado: o cancelamento fica vinculado à venda original. Lembre de estornar Pix/cartão na maquininha ou banco.', requireReason: true, danger: true, confirmLabel: 'Cancelar venda' });
            if (!r) return;
            try {
              await cancelSale(adm, sale.id, r.reason);
              toast('success', 'Venda cancelada.');
            } catch (e) {
              fail(e);
            }
          }}><Ban size={16} /> Cancelar venda</Button>
          {isAdmin && delBtn}
        </>
      ) : <>{printBtn}{isAdmin && delBtn}</>
    }>
      <div className="stack">
        {sale.status === 'cancelada' && <Alert tone="danger">Cancelada em {fmtDateTime(sale.canceledAt)} por {name(sale.canceledBy)}: {sale.cancelReason}</Alert>}
        <dl className="kv card flat tight">
          <dt>Data</dt><dd>{fmtDateTime(sale.completedAt)}</dd>
          <dt>Operador</dt><dd>{name(sale.operatorId)} · {sale.terminal}</dd>
          {sale.customerId && <><dt>Cliente</dt><dd>{customers.find((c) => c.id === sale.customerId)?.name}</dd></>}
          {(sale.promoDiscountCents ?? 0) > 0 && <><dt>Valor original</dt><dd>{formatBRL(sale.originalCents ?? sale.subtotalCents)}</dd><dt>Promoções</dt><dd>− {formatBRL(sale.promoDiscountCents ?? 0)}</dd></>}
          <dt>Subtotal</dt><dd>{formatBRL(sale.subtotalCents)}</dd>
          <dt>Descontos</dt><dd>{formatBRL(sale.discountCents)}{(sale.saleDiscountCents ?? 0) > 0 && <span className="muted"> (no total: {formatBRL(sale.saleDiscountCents ?? 0)})</span>}</dd>
          <dt>Total</dt><dd>{formatBRL(sale.totalCents)}</dd>
          {sale.fiadoCents > 0 && <><dt>Fiado</dt><dd>{formatBRL(sale.fiadoCents)}</dd></>}
          {sale.changeCents > 0 && <><dt>Troco</dt><dd>{formatBRL(sale.changeCents)}</dd></>}
        </dl>
        {sale.fiscalIssues && sale.fiscalIssues.length > 0 && (
          <Alert tone="warn">Documento fiscal não emitido. Pendências: {sale.fiscalIssues.join(' · ')}</Alert>
        )}
        <strong>Itens</strong>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Produto</th><th className="num">Qtd.</th><th className="num">Unit.</th><th className="num">Desc.</th><th className="num">Total</th><th className="num">Estoque após</th></tr></thead>
            <tbody>
              {sale.items.map((i) => (
                <tr key={i.id}>
                  <td className="small">
                    {i.name}{i.variantName ? ` – ${i.variantName}` : ''}
                    {i.kind === 'avulso' && <> <Badge tone="neutral">avulso</Badge></>}
                    {i.stockMovedAtLaunch && <> <Badge tone="neutral">da conta</Badge></>}
                    {i.promoName && <div className="tiny" style={{ color: 'var(--ok)' }}>Promoção “{i.promoName}”: de {formatBRL(i.originalUnitPriceCents ?? i.unitPriceCents)} por {formatBRL(i.unitPriceCents)}</div>}
                    {i.priceOverride && <div className="tiny" style={{ color: 'var(--warn)' }}>Preço alterado de {formatBRL(i.priceOverride.originalCents)} para {formatBRL(i.priceOverride.newCents)} · {name(i.priceOverride.operatorId)} · {fmtDateTime(i.priceOverride.authorizedAt)}{i.priceOverride.reason ? ` · ${i.priceOverride.reason}` : ''}</div>}
                    {(i.saleDiscountShareCents ?? 0) > 0 && <div className="tiny muted">Inclui {formatBRL(i.saleDiscountShareCents ?? 0)} do desconto no total</div>}
                    {i.returnedQty > 0 && <div className="tiny" style={{ color: 'var(--warn)' }}>Devolvido: {formatQty(i.returnedQty)}</div>}</td>
                  <td className="num">{formatQty(i.qty)}</td>
                  <td className="num">{formatBRL(i.unitPriceCents)}</td>
                  <td className="num">{i.discountCents ? formatBRL(i.discountCents) : '—'}</td>
                  <td className="num">{formatBRL(i.totalCents)}</td>
                  <td className="num">{i.stockAfter < 0 ? <Badge tone="warn">{formatQty(i.stockAfter)}</Badge> : formatQty(i.stockAfter)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {sale.shares.length > 0 && (
          <>
            <strong>Divisão por pessoa</strong>
            {sale.shares.map((s) => (
              <div key={s.id} className="list-item small">
                <b>{s.payerLabel}</b>
                <span className="grow muted">{s.allocations.map((a) => { const it = sale.items.find((x) => x.id === a.itemId); return `${formatQty(a.qty)}× ${it?.name ?? ''}`; }).join(', ')}</span>
                <span className="num">{formatBRL(s.amountCents)}</span>
              </div>
            ))}
          </>
        )}
        <strong>Pagamentos (valores de taxa e líquido são estimativas)</strong>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Forma</th><th>Quem</th><th>Maquininha</th><th>Bandeira</th><th className="num">Bruto</th><th className="num">Taxa</th><th className="num">Líquido est.</th><th>Previsão</th><th className="num">Realizado</th><th></th></tr></thead>
            <tbody>
              {pays.map((p) => (
                <tr key={p.id} style={{ opacity: p.status === 'estornado' ? 0.55 : 1 }}>
                  <td className="small">{p.methodName}{p.installments > 1 ? ` ${p.installments}x` : ''}{p.status === 'estornado' && <> <Badge tone="danger">estornado</Badge></>}</td>
                  <td className="small">{p.payerLabel || '—'}</td>
                  <td className="small">{p.acquirerName || '—'}</td>
                  <td className="small">
                    {(p.kind === 'debito' || p.kind === 'credito') && p.status === 'ativo' ? (
                      <select className="input" style={{ height: 32, minWidth: 110 }} value={p.cardBrand ?? ''} onChange={(e) => setCardBrand(operator!.id, p.id, e.target.value as CardBrand | '').then(() => toast('success', 'Bandeira salva e taxa recalculada.')).catch(fail)}>
                        <option value="">Não informada</option>
                        {CARD_BRANDS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                      </select>
                    ) : '—'}
                  </td>
                  <td className="num">{formatBRL(p.amountCents)}{p.changeCents > 0 && <div className="tiny muted">recebido {formatBRL(p.tenderedCents)}</div>}</td>
                  <td className="num">{p.feeCents ? `${formatBRL(p.feeCents)} (${formatBp(p.feeBp)})` : '—'}</td>
                  <td className="num">{formatBRL(p.netCents)}</td>
                  <td className="small">{p.expectedSettlement ? fmtDate(p.expectedSettlement) : '—'}</td>
                  <td className="num">{p.actualNetCents != null ? <>{formatBRL(p.actualNetCents)}{p.actualNetCents !== p.netCents && <div className="tiny" style={{ color: 'var(--warn)' }}>dif. {formatBRL(p.actualNetCents - p.netCents)}</div>}</> : '—'}</td>
                  <td>{!p.physicalCash && p.status === 'ativo' && <Button size="sm" variant="ghost" onClick={() => setActual(p.id)}>Informar</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pays.some((p) => p.feeRecalcLog?.length) && <div className="tiny muted">{pays.flatMap((p) => p.feeRecalcLog ?? []).map((l) => <div key={l}>{l}</div>)}</div>}
        <strong>Auditoria</strong>
        {audit.map((a) => <div key={a.id} className="tiny"><span className="muted">{fmtDateTime(a.at)} · {name(a.operatorId)}</span> — {a.summary}</div>)}
      </div>
      {ret && <ReturnModal sale={sale} methods={methods.filter((m) => m.active)} onClose={() => setRet(false)} />}
      {actual && <ActualModal paymentId={actual} onClose={() => setActual(null)} />}
    </Modal>
  );
}

function ReturnModal({ sale, methods, onClose }: { sale: Sale; methods: { id: string; name: string }[]; onClose: () => void }) {
  const { operator, session, toast, fail } = useApp();
  const [sel, setSel] = useState<Record<string, number>>({});
  const [method, setMethod] = useState(methods[0]?.id ?? '');
  const [reason, setReason] = useState('');
  const refund = sale.items.reduce((a, i) => a + Math.round((i.totalCents * (sel[i.id] ?? 0)) / i.qty), 0);
  return (
    <Modal title="Devolução de itens" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!refund || !reason.trim() || !session} onClick={async () => {
      try {
        await returnItems(operator!.id, sale.id, sel, method, reason);
        toast('success', `Devolução de ${formatBRL(refund)} registrada. Estoque devolvido.`);
        onClose();
      } catch (e) {
        fail(e);
      }
    }}>Registrar devolução</Button></>}>
      <div className="stack">
        {!session && <Alert tone="danger">Abra o caixa para registrar devoluções.</Alert>}
        {sale.items.map((i) => {
          const max = i.qty - i.returnedQty;
          return (
            <div key={i.id} className="alloc-item">
              <span className="small">{i.name}{i.variantName ? ` – ${i.variantName}` : ''} <span className="muted">(máx. {formatQty(max)})</span></span>
              <div style={{ width: 90 }}><NumberInput value={sel[i.id] ?? 0} min={0} onChange={(n) => setSel({ ...sel, [i.id]: Math.min(n, max) })} disabled={max <= 0} /></div>
              <span className="num small">{formatBRL(Math.round((i.totalCents * (sel[i.id] ?? 0)) / i.qty))}</span>
            </div>
          );
        })}
        <Field label="Reembolsar em"><Select value={method} onChange={setMethod}>{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Motivo"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Alert>Valor a reembolsar: <b>{formatBRL(refund)}</b>. Reembolso em dinheiro reduz o dinheiro esperado no caixa.</Alert>
      </div>
    </Modal>
  );
}

function ActualModal({ paymentId, onClose }: { paymentId: string; onClose: () => void }) {
  const { operator, toast, fail } = useApp();
  const p = useLiveQuery(() => db.payments.get(paymentId), [paymentId]);
  const [v, setV] = useState<number | null>(null);
  const [note, setNote] = useState('');
  if (!p) return null;
  const val = v ?? p.actualNetCents ?? p.netCents;
  return (
    <Modal title="Valor efetivamente recebido" onClose={onClose} footer={<><Button variant="ghost" onClick={async () => { await setActualNet(operator!.id, p.id, null, ''); onClose(); }}>Limpar</Button><Button variant="primary" onClick={async () => {
      try {
        await setActualNet(operator!.id, p.id, val, note);
        toast('success', 'Valor realizado registrado.');
        onClose();
      } catch (e) {
        fail(e);
      }
    }}>Salvar</Button></>}>
      <div className="stack">
        <p className="small muted">Líquido estimado: {formatBRL(p.netCents)} (bruto {formatBRL(p.amountCents)} − taxa {formatBRL(p.feeCents)})</p>
        <Field label="Valor creditado na conta"><MoneyInput value={val} onChange={setV} autoFocus /></Field>
        <Field label="Observação"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: extrato de 05/12" /></Field>
        {val !== p.netCents && <Alert tone="warn">Divergência de {formatBRL(val - p.netCents)} em relação ao estimado.</Alert>}
      </div>
    </Modal>
  );
}

function Auditoria() {
  const { operators } = useApp();
  const [q, setQ] = useState('');
  const [entity, setEntity] = useState('');
  const rows = useLiveQuery(() => db.audit.orderBy('at').reverse().limit(2000).toArray(), []) ?? [];
  const filtered = rows.filter((r) => (!entity || r.entity === entity) && (!q || r.summary.toLowerCase().includes(q.toLowerCase()) || r.action.includes(q.toLowerCase())));
  const entities = [...new Set(rows.map((r) => r.entity))];
  return (
    <Card title="Registro de auditoria" sub="Alterações importantes: vendas, caixa, estoque, produtos, preços, fiado, importações, configurações">
      <div className="row" style={{ marginBottom: 12 }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" style={{ maxWidth: 300 }} />
        <Select value={entity} onChange={setEntity} style={{ width: 200 }}><option value="">Todas as áreas</option>{entities.map((e) => <option key={e} value={e}>{e}</option>)}</Select>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Data/hora</th><th>Operador</th><th>Ação</th><th>Resumo</th></tr></thead>
          <tbody>
            {filtered.slice(0, 500).map((r) => (
              <tr key={r.id}>
                <td className="small">{fmtDateTime(r.at)}</td>
                <td className="small">{operators.find((o) => o.id === r.operatorId)?.name ?? '—'}</td>
                <td><Badge tone="neutral">{r.action}</Badge></td>
                <td className="small">{r.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
