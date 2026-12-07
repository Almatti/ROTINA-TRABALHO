// Tela de venda rápida: busca/leitor/câmera → carrinho → pagamento.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Barcode, Camera, Minus, Pause, Percent, Play, Plus, ScanLine, Search, ShoppingCart, Trash2, Wallet, X } from 'lucide-react';
import { db, uid } from '../../data/db';
import type { DraftItem, SaleDraft } from '../../domain/types';
import { allocationState, buildLines, cartTotals } from '../../domain/cart';
import { formatBRL, formatBp, formatQty, roundCents } from '../../domain/money';
import { fmtDateTime } from '../../domain/dates';
import { useApp } from '../../app/context';
import { searchCatalog, useCatalog, useShortcuts, type CatalogEntry } from '../../app/hooks';
import { CURRENT, discardDraft, emptyDraft, resumeDraft, saveDraft, suspendDraft } from '../../services/drafts';
import { audit } from '../../services/core';
import { Alert, Badge, Button, Empty, Field, Input, Modal, MoneyInput, NumberInput, Thumb, cx } from '../../ui/kit';
import { PaymentModal } from './PaymentModal';
import { CameraScanner } from './CameraScanner';
import { AttachCodeModal } from './AttachCodeModal';

export function PdvPage() {
  const { operator, session, settings, go, toast, fail, confirm, requestAdmin } = useApp();
  const { list, bySku, loaded } = useCatalog();
  const stored = useLiveQuery(async () => (await db.drafts.get(CURRENT)) ?? null, []);
  const suspended = useLiveQuery(() => db.drafts.where('status').equals('suspensa').toArray(), []) ?? [];
  const [draft, setDraft] = useState<SaleDraft | null>(null);
  const [q, setQ] = useState('');
  const [picker, setPicker] = useState<CatalogEntry[] | null>(null);
  const [qtyPrompt, setQtyPrompt] = useState<CatalogEntry | null>(null);
  const [paying, setPaying] = useState(false);
  const [camera, setCamera] = useState(false);
  const [attach, setAttach] = useState<string | null>(null);
  const [discountFor, setDiscountFor] = useState<DraftItem | null>(null);
  const [showSuspended, setShowSuspended] = useState(false);
  const [flash, setFlash] = useState('');
  const [notFound, setNotFound] = useState('');
  const [mobileCart, setMobileCart] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Carrega o rascunho salvo uma única vez (proteção contra perda ao recarregar).
  useEffect(() => {
    if (draft === null && stored !== undefined) setDraft(stored ?? emptyDraft(operator?.id));
  }, [stored, draft, operator?.id]);
  const update = useCallback(
    (d: SaleDraft) => {
      const next = { ...d, updatedAt: new Date().toISOString() };
      setDraft(next);
      saveDraft(next).catch(fail);
    },
    [fail],
  );

  const lines = useMemo(() => (draft ? buildLines(draft.items, (id) => bySku.get(id)?.sku.priceCents ?? 0) : []), [draft, bySku]);
  const totals = cartTotals(lines);
  const alloc = useMemo(() => (draft ? allocationState(lines, draft.shares) : []), [lines, draft]);
  const qtyInCart = (skuId: string) => (draft?.items ?? []).filter((i) => i.skuId === skuId).reduce((a, i) => a + i.qty, 0);

  const addSku = useCallback(
    (e: CatalogEntry, qty = 1) => {
      if (!draft) return;
      if (!e.sku.active || !e.product.active) return toast('warn', `"${e.label}" está desativado. Reative no cadastro para vender.`);
      if (!e.sku.priceCents) toast('warn', `"${e.label}" está sem preço de venda cadastrado.`);
      const existing = draft.items.find((i) => i.skuId === e.sku.id && !alloc.find((a) => a.itemId === i.id && a.allocatedQty > 0));
      let items: DraftItem[];
      let lineId: string;
      if (existing) {
        lineId = existing.id;
        items = draft.items.map((i) => (i.id === existing.id ? { ...i, qty: +(i.qty + qty).toFixed(3) } : i));
      } else {
        lineId = uid();
        items = [...draft.items, { id: lineId, skuId: e.sku.id, qty, discountCents: 0 }];
      }
      update({ ...draft, items, operatorId: draft.operatorId || operator?.id || '' });
      const after = e.sku.stockQty - (qtyInCart(e.sku.id) + qty);
      if (after < 0) toast('warn', `${e.label}: estoque ficará negativo (${formatQty(after)}). A venda será registrada para revisão.`);
      setFlash(lineId);
      setTimeout(() => setFlash(''), 900);
      setQ('');
      setNotFound('');
      navigator.vibrate?.(30);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, alloc, update, operator?.id, toast],
  );

  const choose = useCallback(
    (e: CatalogEntry) => {
      if (e.sku.unit === 'KG' || e.product.unit === 'KG') setQtyPrompt(e);
      else addSku(e);
    },
    [addSku],
  );

  /** Trata um código lido (leitor, câmera ou Enter na busca). */
  const handleCode = useCallback(
    (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      const exact = list.filter((e) => e.sku.barcodes.includes(code) || e.sku.internalCode === code);
      if (exact.length === 1) return choose(exact[0]);
      if (exact.length > 1) return setPicker(exact);
      const res = searchCatalog(list, code);
      const products = new Set(res.map((r) => r.product.id));
      if (res.length === 1) return choose(res[0]);
      if (products.size === 1 && res.length > 1) return setPicker(res);
      if (!res.length) {
        setNotFound(code);
        toast('warn', `Nenhum produto encontrado para "${code}".`);
      }
    },
    [list, choose, toast],
  );

  // Leitor de código USB/Bluetooth (modo teclado) quando o foco não está em um campo.
  useEffect(() => {
    let buf = '';
    let last = 0;
    const on = (e: KeyboardEvent) => {
      if (document.querySelector('[data-modal]')) return;
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const now = Date.now();
      if (now - last > 60) buf = '';
      last = now;
      if (e.key === 'Enter') {
        if (buf.length >= 4) {
          e.preventDefault();
          handleCode(buf);
        }
        buf = '';
      } else if (e.key.length === 1) buf += e.key;
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [handleCode]);

  const results = useMemo(() => {
    const r = q.trim() ? searchCatalog(list, q) : list.filter((e) => e.sku.active && e.product.active);
    // agrupa variações do mesmo produto em um único cartão
    const groups = new Map<string, CatalogEntry[]>();
    for (const e of r) groups.set(e.product.id, [...(groups.get(e.product.id) ?? []), e]);
    return [...groups.values()].slice(0, 60);
  }, [q, list]);

  const startPayment = () => {
    if (!draft?.items.length) return toast('info', 'Adicione produtos ao carrinho.');
    if (!session) {
      toast('warn', 'Abra o caixa para receber pagamentos.');
      return go('caixa');
    }
    setPaying(true);
  };

  const clearCart = async () => {
    if (!draft || !draft.items.length) return;
    if (draft.payments.length || draft.fiado) return toast('warn', 'Há pagamentos registrados nesta venda. Remova-os na tela de pagamento (com motivo) antes de limpar.');
    const r = await confirm({ title: 'Limpar carrinho', message: `Descartar ${draft.items.length} item(ns) desta venda?`, danger: true, confirmLabel: 'Limpar' });
    if (!r) return;
    await discardDraft(operator!.id, CURRENT, 'Carrinho limpo pelo operador');
    setDraft(emptyDraft(operator?.id));
    searchRef.current?.focus();
  };

  const removeLine = async (it: DraftItem) => {
    const a = alloc.find((x) => x.itemId === it.id);
    if (a && a.allocatedQty > 0) return toast('warn', 'Este item já foi atribuído a uma parcela de pagamento. Desfaça a parcela antes (com motivo).');
    update({ ...draft!, items: draft!.items.filter((i) => i.id !== it.id) });
  };

  const setQty = (it: DraftItem, qty: number) => {
    const a = alloc.find((x) => x.itemId === it.id);
    if (a && qty < a.allocatedQty) return toast('warn', `Quantidade não pode ser menor que a já atribuída a pagamentos (${formatQty(a.allocatedQty)}).`);
    if (qty <= 0) return removeLine(it);
    update({ ...draft!, items: draft!.items.map((i) => (i.id === it.id ? { ...i, qty, discountCents: Math.min(i.discountCents, roundCents((bySku.get(i.skuId)?.sku.priceCents ?? 0) * qty)) } : i)) });
  };

  useShortcuts({
    search: () => searchRef.current?.focus(),
    pay: startPayment,
    newSale: clearCart,
  });

  if (!draft || !loaded) return <div className="loading-screen" style={{ minHeight: 300 }}><div className="spinner" /></div>;

  const cartPanel = (
    <section className="card cart" aria-label="Carrinho">
      <div className="cart-head">
        <ShoppingCart size={20} />
        <h3 className="grow">Carrinho</h3>
        <Badge>{formatQty(totals.itemsCount)} {totals.itemsCount === 1 ? 'item' : 'itens'}</Badge>
        {suspended.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setShowSuspended(true)} title="Vendas suspensas">
            <Play size={14} /> {suspended.length}
          </Button>
        )}
      </div>
      <div className="cart-items">
        {draft.items.length === 0 ? (
          <Empty icon={<ScanLine size={26} />} title="Carrinho vazio">
            <span className="small">Leia um código de barras ou busque pelo nome/código.</span>
          </Empty>
        ) : (
          draft.items.map((it) => {
            const e = bySku.get(it.skuId);
            const l = lines.find((x) => x.id === it.id)!;
            const a = alloc.find((x) => x.itemId === it.id);
            const stockAfter = (e?.sku.stockQty ?? 0) - qtyInCart(it.skuId);
            return (
              <div key={it.id} className={cx('cart-line', flash === it.id && 'flash')}>
                <Thumb imageId={e?.sku.imageId || e?.product.imageId} />
                <div style={{ minWidth: 0 }}>
                  <div className="strong small ellipsis" title={e?.label}>{e?.product.name ?? 'Produto removido'}</div>
                  {e?.sku.variantName && <div className="tiny muted ellipsis">{e.sku.variantName}</div>}
                  <div className="row" style={{ gap: 6, marginTop: 6 }}>
                    <div className="qty">
                      <button onClick={() => setQty(it, +(it.qty - 1).toFixed(3))} aria-label="Diminuir">
                        <Minus size={14} />
                      </button>
                      <NumberInput value={it.qty} min={0} onChange={(n) => setQty(it, n)} aria-label="Quantidade" />
                      <button onClick={() => setQty(it, +(it.qty + 1).toFixed(3))} aria-label="Aumentar">
                        <Plus size={14} />
                      </button>
                    </div>
                    <span className="tiny muted">× {formatBRL(l.unitPriceCents)}</span>
                  </div>
                  <div className="row" style={{ gap: 4, marginTop: 4 }}>
                    {stockAfter < 0 && <Badge tone="warn"><AlertTriangle size={11} /> estoque {formatQty(stockAfter)}</Badge>}
                    {it.discountCents > 0 && <Badge>−{formatBRL(it.discountCents)}</Badge>}
                    {a && a.allocatedQty > 0 && <Badge tone={a.status === 'pago' ? 'ok' : 'warn'}>{a.status === 'pago' ? 'atribuído' : 'parcial'}</Badge>}
                    {e && !e.sku.priceCents && <Badge tone="danger">sem preço</Badge>}
                  </div>
                </div>
                <div className="stack" style={{ alignItems: 'flex-end', gap: 4 }}>
                  <span className="num strong">{formatBRL(l.totalCents)}</span>
                  <div className="row nowrap" style={{ gap: 2 }}>
                    <Button size="sm" variant="ghost" icon onClick={() => setDiscountFor(it)} aria-label="Desconto" title="Desconto">
                      <Percent size={14} />
                    </Button>
                    <Button size="sm" variant="ghost" icon onClick={() => removeLine(it)} aria-label="Remover item" title="Remover">
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
      <div className="cart-total">
        <div className="total-line">
          <span>Subtotal</span>
          <span className="num">{formatBRL(totals.subtotalCents)}</span>
        </div>
        {totals.discountCents > 0 && (
          <div className="total-line">
            <span>Descontos</span>
            <span className="num">−{formatBRL(totals.discountCents)}</span>
          </div>
        )}
        {(draft.payments.length > 0 || draft.fiado) && (
          <div className="total-line">
            <span>Já pago / fiado</span>
            <span className="num">{formatBRL(draft.payments.reduce((a, p) => a + p.amountCents, 0) + (draft.fiado?.amountCents ?? 0))}</span>
          </div>
        )}
        <div className="total-big">
          <span className="strong">Total</span>
          <span className="v">{formatBRL(totals.totalCents)}</span>
        </div>
        <Button variant="primary" size="xl" block onClick={startPayment} disabled={!draft.items.length}>
          <Wallet size={22} /> Pagamento {settings.shortcutsEnabled && <span className="kbd">{settings.shortcuts.pay}</span>}
        </Button>
        <div className="row mt" style={{ justifyContent: 'space-between' }}>
          <Button
            size="sm"
            variant="ghost"
            disabled={!draft.items.length}
            onClick={async () => {
              try {
                await suspendDraft(operator!.id, draft, draft.label);
                setDraft(emptyDraft(operator?.id));
                toast('info', 'Venda suspensa. Recupere pelo botão ▶ no carrinho.');
              } catch (e) {
                fail(e);
              }
            }}
          >
            <Pause size={14} /> Suspender
          </Button>
          <Button size="sm" variant="ghost" onClick={clearCart} disabled={!draft.items.length}>
            <X size={14} /> Limpar {settings.shortcutsEnabled && <span className="kbd">{settings.shortcuts.newSale}</span>}
          </Button>
        </div>
      </div>
    </section>
  );

  return (
    <>
      {!session && (
        <Alert tone="warn">
          <div className="row between">
            <span>
              <b>Caixa fechado.</b> Você pode montar o carrinho, mas precisa abrir o caixa para receber.
            </span>
            <Button size="sm" variant="primary" onClick={() => go('caixa')}>
              Abrir caixa
            </Button>
          </div>
        </Alert>
      )}
      <div className={cx('pdv', mobileCart && 'cart-open')}>
        <div className="stack lg">
          <div className="card pdv-search tight">
            <form
              className="row nowrap"
              onSubmit={(e) => {
                e.preventDefault();
                handleCode(q);
              }}
            >
              <div className="input-icon grow">
                <Search size={20} />
                <Input
                  ref={searchRef}
                  lg
                  autoFocus
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setNotFound('');
                  }}
                  placeholder="Buscar por nome, código interno ou código de barras"
                  aria-label="Buscar produto"
                  autoComplete="off"
                />
                {settings.shortcutsEnabled && (
                  <span className="suffix hide-mobile">
                    <span className="kbd">{settings.shortcuts.search}</span>
                  </span>
                )}
              </div>
              <Button variant="soft" size="lg" icon onClick={() => setCamera(true)} aria-label="Ler código com a câmera" title="Câmera">
                <Camera size={20} />
              </Button>
            </form>
            <div className="scan-hint mt">
              <Barcode size={14} /> Leitor USB/Bluetooth: basta ler o código — o item entra automaticamente.
            </div>
          </div>

          {notFound && (
            <Alert tone="warn">
              <div className="stack">
                <span>
                  Nenhum produto com <b>“{notFound}”</b>.
                </span>
                <div className="row">
                  <Button size="sm" variant="primary" onClick={() => go('produtos', 'novo:' + notFound)}>
                    <Plus size={14} /> Cadastrar produto
                  </Button>
                  <Button size="sm" onClick={() => setAttach(notFound)}>
                    <Barcode size={14} /> Adicionar este código a um produto existente
                  </Button>
                </div>
              </div>
            </Alert>
          )}

          {list.length === 0 ? (
            <div className="card">
              <Empty title="Nenhum produto cadastrado">
                <Button variant="primary" onClick={() => go('produtos', 'novo:')}>
                  <Plus size={16} /> Cadastrar o primeiro produto
                </Button>
              </Empty>
            </div>
          ) : (
            <div className="results" role="list">
              {results.map((group) => {
                const e = group[0];
                const multi = group.length > 1 || e.product.hasVariants;
                const minPrice = Math.min(...group.map((g) => g.sku.priceCents));
                const stock = group.reduce((a, g) => a + g.sku.stockQty, 0);
                const inactive = !e.product.active || group.every((g) => !g.sku.active);
                return (
                  <button
                    key={e.product.id}
                    role="listitem"
                    className={cx('tile', inactive && 'inactive')}
                    onClick={() => (group.length > 1 ? setPicker(group) : choose(e))}
                  >
                    <Thumb imageId={e.product.imageId || e.sku.imageId} />
                    <div style={{ minWidth: 0 }}>
                      <div className="strong small" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {group.length === 1 && e.sku.variantName ? `${e.product.name} – ${e.sku.variantName}` : e.product.name}
                      </div>
                      <div className="tiny muted ellipsis">{multi && group.length > 1 ? `${group.length} variações` : e.sku.internalCode || e.sku.barcodes[0] || ' '}</div>
                    </div>
                    <div className="row between nowrap">
                      <span className="price num">
                        {group.length > 1 && <span className="tiny muted">a partir de </span>}
                        {formatBRL(minPrice)}
                      </span>
                      <Badge tone={inactive ? 'neutral' : stock < 0 ? 'danger' : stock === 0 ? 'warn' : 'ok'}>{inactive ? 'inativo' : formatQty(stock)}</Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="hide-mobile">{cartPanel}</div>
        <div className="only-mobile">{mobileCart && cartPanel}</div>
      </div>

      {!mobileCart && draft.items.length > 0 && (
        <div className="cart-fab only-mobile">
          <Button variant="primary" size="lg" block onClick={() => { setMobileCart(true); window.scrollTo({ top: 0 }); }}>
            <ShoppingCart size={18} /> Ver carrinho · {formatBRL(totals.totalCents)}
          </Button>
        </div>
      )}
      {mobileCart && (
        <div className="cart-fab only-mobile">
          <Button size="lg" block onClick={() => setMobileCart(false)}>
            Voltar aos produtos
          </Button>
        </div>
      )}

      {picker && (
        <Modal title="Escolha a variação" onClose={() => setPicker(null)} size="wide">
          <div className="results">
            {picker.map((e) => (
              <button
                key={e.sku.id}
                className={cx('tile', (!e.sku.active || !e.product.active) && 'inactive')}
                onClick={() => {
                  setPicker(null);
                  choose(e);
                }}
              >
                <Thumb imageId={e.sku.imageId || e.product.imageId} />
                <div>
                  <div className="strong small">{e.sku.variantName || e.product.name}</div>
                  <div className="tiny muted">{e.sku.internalCode || e.sku.barcodes[0]}</div>
                </div>
                <div className="row between nowrap">
                  <span className="price num">{formatBRL(e.sku.priceCents)}</span>
                  <Badge tone={!e.sku.active ? 'neutral' : e.sku.stockQty < 0 ? 'danger' : e.sku.stockQty === 0 ? 'warn' : 'ok'}>{!e.sku.active ? 'inativo' : formatQty(e.sku.stockQty)}</Badge>
                </div>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {qtyPrompt && <QtyPrompt entry={qtyPrompt} onClose={() => setQtyPrompt(null)} onConfirm={(qn) => { addSku(qtyPrompt, qn); setQtyPrompt(null); }} />}

      {discountFor && (
        <DiscountModal
          item={discountFor}
          unitPrice={bySku.get(discountFor.skuId)?.sku.priceCents ?? 0}
          maxBp={settings.maxDiscountBpWithoutAdmin}
          onClose={() => setDiscountFor(null)}
          onApply={async (cents) => {
            const gross = roundCents((bySku.get(discountFor.skuId)?.sku.priceCents ?? 0) * discountFor.qty);
            const a = alloc.find((x) => x.itemId === discountFor.id);
            if (a && a.allocatedQty > 0) return toast('warn', 'Item já atribuído a pagamento: desfaça a parcela antes de alterar o desconto.');
            if (gross > 0 && (cents / gross) * 10000 > settings.maxDiscountBpWithoutAdmin) {
              const adm = await requestAdmin(`Desconto de ${formatBRL(cents)} acima do limite de ${formatBp(settings.maxDiscountBpWithoutAdmin)}.`);
              if (!adm) return;
              await audit(adm, 'venda.desconto_autorizado', 'draft', CURRENT, `Desconto de ${formatBRL(cents)} autorizado em ${bySku.get(discountFor.skuId)?.label}`);
            }
            update({ ...draft, items: draft.items.map((i) => (i.id === discountFor.id ? { ...i, discountCents: Math.min(cents, gross) } : i)) });
            setDiscountFor(null);
          }}
        />
      )}

      {showSuspended && (
        <Modal title="Vendas suspensas" onClose={() => setShowSuspended(false)}>
          <div className="stack">
            {suspended.map((s) => (
              <div key={s.id} className="list-item">
                <div className="grow">
                  <div className="strong">{s.label}</div>
                  <div className="tiny muted">{s.items.length} {s.items.length === 1 ? 'item' : 'itens'} · {fmtDateTime(s.updatedAt)}</div>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={async () => {
                    try {
                      await resumeDraft(operator!.id, s.id);
                      setDraft({ ...s, id: CURRENT, status: 'ativo' });
                      setShowSuspended(false);
                    } catch (e) {
                      fail(e);
                    }
                  }}
                >
                  Recuperar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon
                  aria-label="Descartar"
                  onClick={async () => {
                    const r = await confirm({ title: 'Descartar venda suspensa', message: s.label, requireReason: true, danger: true });
                    if (r) await discardDraft(operator!.id, s.id, r.reason);
                  }}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            ))}
            {!suspended.length && <p className="muted">Nenhuma venda suspensa.</p>}
          </div>
        </Modal>
      )}

      {camera && (
        <CameraScanner
          onClose={() => setCamera(false)}
          onCode={(c) => {
            setCamera(false);
            handleCode(c);
          }}
        />
      )}
      {attach !== null && <AttachCodeModal code={attach} onClose={() => setAttach(null)} onDone={() => { setAttach(null); setNotFound(''); }} />}

      {paying && (
        <PaymentModal
          draft={draft}
          lines={lines}
          catalog={bySku}
          totalCents={totals.totalCents}
          onChange={update}
          onClose={() => setPaying(false)}
          onDone={() => {
            setPaying(false);
            const fresh = emptyDraft(operator?.id);
            setDraft(fresh);
            saveDraft(fresh).catch(fail);
            setMobileCart(false);
            setTimeout(() => searchRef.current?.focus(), 50);
          }}
        />
      )}
    </>
  );
}

function QtyPrompt({ entry, onClose, onConfirm }: { entry: CatalogEntry; onClose: () => void; onConfirm: (q: number) => void }) {
  const [qty, setQty] = useState(1);
  return (
    <Modal title={entry.label} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={() => qty > 0 && onConfirm(qty)}>Adicionar</Button></>}>
      <Field label={`Quantidade (${entry.sku.unit || entry.product.unit})`} hint={`Preço: ${formatBRL(entry.sku.priceCents)} por ${entry.sku.unit}. Total: ${formatBRL(roundCents(entry.sku.priceCents * qty))}`}>
        <NumberInput value={qty} min={0} onChange={setQty} autoFocus className="lg" onKeyDown={(e) => e.key === 'Enter' && qty > 0 && onConfirm(qty)} />
      </Field>
    </Modal>
  );
}

function DiscountModal({ item, unitPrice, maxBp, onClose, onApply }: { item: DraftItem; unitPrice: number; maxBp: number; onClose: () => void; onApply: (c: number) => void }) {
  const gross = roundCents(unitPrice * item.qty);
  const [cents, setCents] = useState(item.discountCents);
  const pct = gross ? (cents / gross) * 100 : 0;
  return (
    <Modal title="Desconto no item" onClose={onClose} footer={<><Button variant="ghost" onClick={() => onApply(0)}>Remover desconto</Button><Button variant="primary" onClick={() => onApply(cents)}>Aplicar</Button></>}>
      <div className="stack">
        <Field label="Valor do desconto" hint={`Bruto do item ${formatBRL(gross)} · ${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}>
          <MoneyInput value={cents} onChange={(c) => setCents(Math.min(c, gross))} autoFocus />
        </Field>
        <div className="row">
          {[5, 10, 15].map((p) => (
            <button key={p} className="chip" onClick={() => setCents(roundCents((gross * p) / 100))}>
              {p}%
            </button>
          ))}
        </div>
        <p className="tiny muted">Acima de {formatBp(maxBp)} será pedida autorização de um administrador.</p>
      </div>
    </Modal>
  );
}
