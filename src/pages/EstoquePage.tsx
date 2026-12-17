// Estoque: saldos por SKU, movimentações, ajustes com motivo e inventário com divergências.
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArrowDownUp, ClipboardCheck, ClipboardList, Download, Search, Trash2 } from 'lucide-react';
import { useDelete } from '../app/useDelete';
import { deleteStockMovement, zeroStock } from '../services/deletions';
import { db } from '../data/db';
import type { InventoryCount, StockMovementType } from '../domain/types';
import { formatBRL, formatQty, roundCents } from '../domain/money';
import { fmtDateTime } from '../domain/dates';
import { centsToCsv, downloadText, toCsv } from '../domain/csv';
import { useApp } from '../app/context';
import { searchCatalog, useCatalog, type CatalogEntry } from '../app/hooks';
import { applyInventory, discardInventory, manualStockMovement, saveInventoryCounts, startInventory, STOCK_TYPE_LABEL } from '../services/stock';
import { Alert, Badge, Button, Card, Empty, Field, Input, Modal, NumberInput, Select, Stat, Tabs, Thumb } from '../ui/kit';

type Filter = 'todos' | 'baixo' | 'zerado' | 'negativo';

export function EstoquePage() {
  const [tab, setTab] = useState<'saldos' | 'movimentos' | 'inventario'>('saldos');
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[{ value: 'saldos', label: 'Saldos' }, { value: 'movimentos', label: 'Movimentações' }, { value: 'inventario', label: 'Inventário / contagem' }]} />
      {tab === 'saldos' && <Saldos />}
      {tab === 'movimentos' && <Movimentos />}
      {tab === 'inventario' && <Inventario />}
    </>
  );
}

function status(e: CatalogEntry): Filter {
  if (e.sku.stockQty < 0) return 'negativo';
  if (e.sku.stockQty === 0) return 'zerado';
  if (e.sku.stockQty <= e.sku.minStock) return 'baixo';
  return 'todos';
}

function Saldos() {
  const { list: catalog } = useCatalog();
  // Variações vendidas por unidade não têm estoque próprio (baixam do maço).
  const list = useMemo(() => catalog.filter((e) => !e.linked), [catalog]);
  const { isAdmin } = useApp();
  const del = useDelete();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('todos');
  const [mv, setMv] = useState<CatalogEntry | null>(null);
  const counts = useMemo(() => ({ baixo: list.filter((e) => status(e) === 'baixo').length, zerado: list.filter((e) => status(e) === 'zerado').length, negativo: list.filter((e) => status(e) === 'negativo').length }), [list]);
  const rows = searchCatalog(list, q).filter((e) => filter === 'todos' || status(e) === filter);
  const value = list.reduce((a, e) => a + (e.sku.stockQty > 0 ? roundCents(e.sku.stockQty * e.sku.costCents) : 0), 0);
  return (
    <>
      <div className="grid cols-4 keep-2">
        <Stat label="SKUs cadastrados" value={list.length} />
        <Stat label="Estoque baixo" value={counts.baixo} tone={counts.baixo ? 'warn' : undefined} hint="≤ estoque mínimo" />
        <Stat label="Zerados" value={counts.zerado} tone={counts.zerado ? 'warn' : undefined} />
        <Stat label="Negativos" value={counts.negativo} tone={counts.negativo ? 'danger' : undefined} hint={`Valor em estoque (custo): ${formatBRL(value)}`} />
      </div>
      <Card>
        <div className="row" style={{ marginBottom: 14 }}>
          <div className="input-icon grow" style={{ minWidth: 220 }}>
            <Search size={18} />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto/variação" />
          </div>
          {(['todos', 'baixo', 'zerado', 'negativo'] as Filter[]).map((f) => (
            <button key={f} className={`chip ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
              {f === 'todos' ? 'Todos' : f === 'baixo' ? `Baixos (${counts.baixo})` : f === 'zerado' ? `Zerados (${counts.zerado})` : `Negativos (${counts.negativo})`}
            </button>
          ))}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => downloadText('estoque.csv', toCsv([['Produto', 'Código', 'Saldo', 'Mínimo', 'Custo', 'Valor em custo'], ...rows.map((e) => [e.label, e.sku.internalCode, String(e.sku.stockQty).replace('.', ','), e.sku.minStock, centsToCsv(e.sku.costCents), centsToCsv(roundCents(Math.max(0, e.sku.stockQty) * e.sku.costCents))])]))}
          >
            <Download size={14} /> CSV
          </Button>
        </div>
        {rows.length === 0 ? (
          <Empty title="Nada por aqui" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Produto / variação</th><th className="num">Saldo</th><th className="num hide-mobile">Mínimo</th><th>Situação</th><th className="num hide-mobile">Custo un.</th><th></th></tr>
              </thead>
              <tbody>
                {rows.map((e) => {
                  const st = status(e);
                  return (
                    <tr key={e.sku.id}>
                      <td>
                        <div className="row nowrap">
                          <Thumb imageId={e.sku.imageId || e.product.imageId} />
                          <div style={{ minWidth: 0 }}>
                            <div className="strong small ellipsis">{e.label}</div>
                            <div className="tiny muted">{e.sku.internalCode} {!e.sku.active || !e.product.active ? '· inativo' : ''}</div>
                          </div>
                        </div>
                      </td>
                      <td className="num strong">{formatQty(e.sku.stockQty)} <span className="tiny muted">{e.sku.unit}</span></td>
                      <td className="num hide-mobile">{formatQty(e.sku.minStock)}</td>
                      <td>
                        {st === 'negativo' ? <Badge tone="danger"><AlertTriangle size={11} /> Negativo – revisar</Badge> : st === 'zerado' ? <Badge tone="warn">Zerado</Badge> : st === 'baixo' ? <Badge tone="warn">Baixo</Badge> : <Badge tone="ok">Disponível</Badge>}
                      </td>
                      <td className="num hide-mobile">{formatBRL(e.sku.costCents)}</td>
                      <td>
                        <div className="row nowrap" style={{ gap: 6 }}>
                          <Button size="sm" onClick={() => setMv(e)}>
                            <ArrowDownUp size={14} /> Movimentar
                          </Button>
                          {isAdmin && e.sku.stockQty !== 0 && (
                            <Button size="sm" variant="ghost" onClick={() => del({ title: 'Zerar estoque', message: `O saldo de ${e.label} (${formatQty(e.sku.stockQty)}) vai para zero com uma movimentação de correção (o histórico fica).`, run: (op, reason) => zeroStock(op, e.sku.id, reason), done: 'Estoque zerado.' })}>Zerar</Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {mv && <MovementModal entry={mv} onClose={() => setMv(null)} />}
    </>
  );
}

function MovementModal({ entry, onClose }: { entry: CatalogEntry; onClose: () => void }) {
  const { operator, toast, fail } = useApp();
  const [type, setType] = useState<StockMovementType>('entrada');
  const [qty, setQty] = useState(1);
  const [dir, setDir] = useState<1 | -1>(1);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const sign = type === 'entrada' || type === 'devolucao' ? 1 : type === 'ajuste' || type === 'correcao' ? dir : -1;
  const after = +(entry.sku.stockQty + sign * qty).toFixed(3);
  return (
    <Modal title={`Movimentar: ${entry.label}`} onClose={onClose} footer={
      <>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="primary" loading={busy} disabled={!reason.trim() || !(qty > 0)} onClick={async () => {
          setBusy(true);
          try {
            await manualStockMovement(operator!.id, entry.sku.id, type, qty, reason, dir);
            toast('success', `Movimentação registrada. Novo saldo: ${formatQty(after)}`);
            onClose();
          } catch (e) {
            fail(e);
          } finally {
            setBusy(false);
          }
        }}>Registrar</Button>
      </>
    }>
      <div className="stack">
        <Field label="Tipo">
          <Select value={type} onChange={(v) => setType(v as StockMovementType)}>
            {(['entrada', 'devolucao', 'ajuste', 'correcao', 'perda', 'avaria', 'consumo'] as StockMovementType[]).map((t) => <option key={t} value={t}>{STOCK_TYPE_LABEL[t]}</option>)}
          </Select>
        </Field>
        {(type === 'ajuste' || type === 'correcao') && (
          <div className="row">
            <button className={`chip ${dir === 1 ? 'active' : ''}`} onClick={() => setDir(1)}>Aumentar saldo</button>
            <button className={`chip ${dir === -1 ? 'active' : ''}`} onClick={() => setDir(-1)}>Diminuir saldo</button>
          </div>
        )}
        <Field label={`Quantidade (${entry.sku.unit})`}>
          <NumberInput value={qty} min={0} onChange={setQty} autoFocus />
        </Field>
        <Field label="Motivo (obrigatório)">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: produto vencido, quebra na prateleira" />
        </Field>
        <Alert tone={after < 0 ? 'warn' : 'info'}>Saldo atual {formatQty(entry.sku.stockQty)} → {formatQty(after)}</Alert>
      </div>
    </Modal>
  );
}

const MANUAL_TYPES = new Set(['entrada', 'ajuste', 'perda', 'avaria', 'consumo', 'correcao', 'inventario']);

function Movimentos() {
  const { operators, isAdmin } = useApp();
  const del = useDelete();
  const { bySku } = useCatalog();
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const rows = useLiveQuery(() => db.stockMovements.orderBy('at').reverse().limit(1500).toArray(), []) ?? [];
  const filtered = rows.filter((m) => (!type || m.type === type) && (!q || (bySku.get(m.skuId)?.search ?? '').includes(q.toLowerCase())));
  return (
    <Card title="Movimentações de estoque" sub="Movimentações manuais (entrada, perda, ajuste…) podem ser excluídas pelo administrador; as de venda e conta saem excluindo a venda ou o lançamento de origem.">
      <div className="row" style={{ marginBottom: 14 }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar por produto" style={{ maxWidth: 300 }} />
        <Select value={type} onChange={setType} style={{ width: 220 }}>
          <option value="">Todos os tipos</option>
          {Object.entries(STOCK_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <span className="tiny muted">{filtered.length} registros (últimos 1500)</span>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Data/hora</th><th>Produto</th><th>Tipo</th><th className="num">Qtd.</th><th className="num">Saldo após</th><th>Motivo / referência</th><th>Operador</th><th></th></tr></thead>
          <tbody>
            {filtered.slice(0, 400).map((m) => (
              <tr key={m.id}>
                <td className="small">{fmtDateTime(m.at)}</td>
                <td className="small">{bySku.get(m.skuId)?.label ?? '—'}</td>
                <td><Badge tone={m.qty < 0 ? 'neutral' : 'ok'}>{STOCK_TYPE_LABEL[m.type]}</Badge></td>
                <td className="num" style={{ color: m.qty < 0 ? 'var(--danger)' : 'var(--ok)' }}>{m.qty > 0 ? '+' : ''}{formatQty(m.qty)}</td>
                <td className="num">{m.balanceAfter < 0 ? <Badge tone="danger">{formatQty(m.balanceAfter)}</Badge> : formatQty(m.balanceAfter)}</td>
                <td className="small">{m.reason}</td>
                <td className="small">{operators.find((o) => o.id === m.operatorId)?.name ?? '—'}</td>
                <td>{isAdmin && MANUAL_TYPES.has(m.type) && m.refType !== 'venda' && m.refType !== 'fiado' && (
                  <Button size="sm" variant="ghost" icon aria-label="Excluir movimentação" onClick={() => del({ title: 'Excluir movimentação', message: `A movimentação de ${m.qty > 0 ? '+' : ''}${formatQty(m.qty)} (${STOCK_TYPE_LABEL[m.type]}) será apagada e o saldo recalculado.`, run: (op, reason) => deleteStockMovement(op, m.id, reason), done: 'Movimentação excluída.' })}><Trash2 size={15} /></Button>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Inventario() {
  const { operator, toast, fail, confirm } = useApp();
  const { list: catalog, bySku } = useCatalog();
  // Variações vendidas por unidade não têm estoque próprio (baixam do maço).
  const list = useMemo(() => catalog.filter((e) => !e.linked), [catalog]);
  const invs = useLiveQuery(() => db.inventories.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const open = invs.find((i) => i.status === 'aberto');
  const [name, setName] = useState('');
  const [scope, setScope] = useState('todos');
  const [view, setView] = useState<InventoryCount | null>(null);
  return (
    <>
      {!open ? (
        <Card title="Nova contagem física" sub="O sistema registra o saldo no início; ao aplicar, ajusta pela diferença entre contado e saldo atual.">
          <div className="row">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (ex.: Inventário mensal)" style={{ maxWidth: 320 }} />
            <Select value={scope} onChange={setScope} style={{ width: 240 }}>
              <option value="todos">Todos os SKUs ativos</option>
              <option value="baixos">Somente baixos/zerados/negativos</option>
            </Select>
            <Button variant="primary" onClick={async () => {
              const ids = list.filter((e) => e.sku.active && e.product.active && (scope === 'todos' || e.sku.stockQty <= e.sku.minStock)).map((e) => e.sku.id);
              if (!ids.length) return toast('info', 'Nenhum SKU para contar.');
              try {
                await startInventory(operator!.id, name, ids);
                toast('success', 'Contagem iniciada.');
              } catch (e) {
                fail(e);
              }
            }}>
              <ClipboardList size={16} /> Iniciar contagem
            </Button>
          </div>
        </Card>
      ) : (
        <OpenInventory inv={open} bySku={bySku} onApply={async () => {
          const r = await confirm({ title: 'Aplicar inventário', message: 'Gerar ajustes de estoque para todos os itens contados? Itens sem contagem não serão alterados.', confirmLabel: 'Aplicar ajustes' });
          if (!r) return;
          try {
            await applyInventory(operator!.id, open.id);
            toast('success', 'Inventário aplicado.');
          } catch (e) {
            fail(e);
          }
        }} onDiscard={async () => {
          const r = await confirm({ title: 'Descartar contagem', message: 'Descartar sem ajustar o estoque?', danger: true });
          if (r) await discardInventory(operator!.id, open.id);
        }} />
      )}
      <Card title="Contagens anteriores">
        {invs.filter((i) => i.status !== 'aberto').length === 0 ? <Empty icon={<ClipboardCheck size={26} />} title="Nenhuma contagem finalizada" /> : (
          <div className="stack">
            {invs.filter((i) => i.status !== 'aberto').map((i) => {
              const div = i.lines.filter((l) => l.countedQty != null && l.countedQty !== l.systemQty).length;
              return (
                <div key={i.id} className="list-item">
                  <div className="grow">
                    <div className="strong">{i.name}</div>
                    <div className="tiny muted">{fmtDateTime(i.createdAt)} · {i.lines.length} itens · {div} divergência(s)</div>
                  </div>
                  <Badge tone={i.status === 'aplicado' ? 'ok' : 'neutral'}>{i.status}</Badge>
                  <Button size="sm" onClick={() => setView(i)}>Divergências</Button>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      {view && (
        <Modal title={`Divergências – ${view.name}`} size="wide" onClose={() => setView(null)}>
          <DivergenceTable inv={view} bySku={bySku} />
        </Modal>
      )}
    </>
  );
}

function OpenInventory({ inv, bySku, onApply, onDiscard }: { inv: InventoryCount; bySku: Map<string, CatalogEntry>; onApply: () => void; onDiscard: () => void }) {
  const [lines, setLines] = useState(inv.lines);
  const [q, setQ] = useState('');
  const counted = lines.filter((l) => l.countedQty != null).length;
  const set = (skuId: string, v: number | null) => {
    const next = lines.map((l) => (l.skuId === skuId ? { ...l, countedQty: v } : l));
    setLines(next);
    saveInventoryCounts(inv.id, next, inv.notes);
  };
  return (
    <Card title={`Contagem em andamento: ${inv.name}`} sub={`${counted} de ${lines.length} itens contados · salvo automaticamente`} actions={<div className="row"><Button variant="danger" onClick={onDiscard}>Descartar</Button><Button variant="primary" onClick={onApply} disabled={!counted}>Aplicar ajustes</Button></div>}>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar" style={{ maxWidth: 320, marginBottom: 12 }} />
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Produto</th><th className="num">Sistema (início)</th><th className="num">Atual</th><th className="num">Contado</th><th className="num">Diferença</th></tr></thead>
          <tbody>
            {lines.filter((l) => !q || (bySku.get(l.skuId)?.search ?? '').includes(q.toLowerCase())).map((l) => {
              const e = bySku.get(l.skuId);
              const diff = l.countedQty == null ? null : +(l.countedQty - (e?.sku.stockQty ?? l.systemQty)).toFixed(3);
              return (
                <tr key={l.skuId}>
                  <td className="small">{e?.label}</td>
                  <td className="num">{formatQty(l.systemQty)}</td>
                  <td className="num">{formatQty(e?.sku.stockQty ?? 0)}</td>
                  <td className="num" style={{ width: 130 }}>
                    <input className="input num" style={{ height: 36 }} inputMode="decimal" value={l.countedQty ?? ''} placeholder="—" onChange={(ev) => { const t = ev.target.value.replace(',', '.'); set(l.skuId, t === '' ? null : Number.isFinite(Number(t)) ? Number(t) : l.countedQty); }} />
                  </td>
                  <td className="num">{diff == null ? '—' : <Badge tone={diff === 0 ? 'ok' : 'warn'}>{diff > 0 ? '+' : ''}{formatQty(diff)}</Badge>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function DivergenceTable({ inv, bySku }: { inv: InventoryCount; bySku: Map<string, CatalogEntry> }) {
  const rows = inv.lines.filter((l) => l.countedQty != null && l.countedQty !== l.systemQty);
  if (!rows.length) return <Alert tone="ok">Nenhuma divergência entre contado e sistema.</Alert>;
  const total = rows.reduce((a, l) => a + roundCents(((l.countedQty ?? 0) - l.systemQty) * (bySku.get(l.skuId)?.sku.costCents ?? 0)), 0);
  return (
    <div className="stack">
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Produto</th><th className="num">Sistema</th><th className="num">Contado</th><th className="num">Diferença</th><th className="num">Impacto (custo)</th></tr></thead>
          <tbody>
            {rows.map((l) => {
              const d = (l.countedQty ?? 0) - l.systemQty;
              return (
                <tr key={l.skuId}>
                  <td className="small">{bySku.get(l.skuId)?.label}</td>
                  <td className="num">{formatQty(l.systemQty)}</td>
                  <td className="num">{formatQty(l.countedQty ?? 0)}</td>
                  <td className="num">{d > 0 ? '+' : ''}{formatQty(d)}</td>
                  <td className="num">{formatBRL(roundCents(d * (bySku.get(l.skuId)?.sku.costCents ?? 0)))}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td colSpan={4}>Impacto estimado total</td><td className="num">{formatBRL(total)}</td></tr></tfoot>
        </table>
      </div>
    </div>
  );
}
