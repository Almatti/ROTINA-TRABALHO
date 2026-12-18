// Tela de venda rápida: busca/leitor/câmera → carrinho → pagamento.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Barcode, BookmarkPlus, Camera, FilePlus2, HandCoins, Minus, Pause, Percent, Play, Plus, ScanLine, Search, ShoppingCart, Tag, Trash2, UserRound, Wallet, X } from 'lucide-react';
import { db, uid } from '../../data/db';
import type { DraftItem, SaleDraft } from '../../domain/types';
import { bestPromoFor } from '../../domain/promo';
import { fiscalIssuesForItem } from '../../integrations/fiscal';
import { allocationState, buildLines, cartTotals, saleDiscountBase, type CartLine } from '../../domain/cart';
import { formatBRL, formatBp, formatQty, roundCents } from '../../domain/money';
import { fmtDateTime } from '../../domain/dates';
import { useApp } from '../../app/context';
import { searchCatalog, useActivePromos, useCatalog, useCustomerBalances, useLookups, useShortcuts, type CatalogEntry } from '../../app/hooks';
import { CURRENT, discardDraft, emptyDraft, resumeDraft, saveDraft, suspendDraft } from '../../services/drafts';
import { audit } from '../../services/core';
import { saveAvulsoAsProduct, updatePrice } from '../../services/products';
import { Alert, Badge, Button, Empty, Input, Modal, MoneyInput, NumberInput, Thumb, cx } from '../../ui/kit';
import { AvulsoModal, CustomerPickModal, ItemDiscountModal, PriceModal, QtyPrompt, SaleDiscountModal } from './CartModals';
import { PaymentModal } from './PaymentModal';
import { CameraScanner } from './CameraScanner';
import { AttachCodeModal } from './AttachCodeModal';

export function PdvPage() {
  const { operator, session, settings, go, toast, fail, confirm, requestAdmin, requestOwner } = useApp();
  const { list, bySku, loaded } = useCatalog();
  // Só aparece no PDV o que está ativo no cadastro (produto e variação).
  const sellable = useMemo(() => list.filter((e) => e.sku.active && e.product.active), [list]);
  const { customers } = useLookups();
  const promos = useActivePromos();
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
  const [priceFor, setPriceFor] = useState<DraftItem | null>(null);
  const [avulso, setAvulso] = useState(false);
  const [saleDiscount, setSaleDiscount] = useState(false);
  const [pickCustomer, setPickCustomer] = useState(false);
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

  const nowKey = new Date().toISOString().slice(0, 16); // recalcula promoções a cada minuto de uso
  const lines = useMemo(
    () =>
      draft
        ? buildLines(draft.items, {
            skuPrice: (id) => bySku.get(id)?.sku.priceCents ?? 0,
            promoFor: (id, price) => bestPromoFor(promos, id, price, new Date().toISOString()),
            saleDiscountCents: draft.saleDiscountCents ?? 0,
            allowPromoStacking: settings.allowPromoStacking,
          })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, bySku, promos, settings.allowPromoStacking, nowKey],
  );
  const lineOf = (id: string) => lines.find((l) => l.id === id) as CartLine;
  const labelOf = (it: DraftItem) => ((it.kind ?? 'sku') === 'avulso' ? it.description ?? 'Item avulso' : bySku.get(it.skuId)?.label ?? 'Produto removido');
  const isRecebimento = draft?.mode === 'recebimento';
  const balances = useCustomerBalances(draft?.customerId ?? '');
  const recRows = useLiveQuery(async () => (draft?.receivables?.length ? (await db.receivables.bulkGet(draft.receivables.map((r) => r.receivableId))).filter(Boolean) : []), [draft?.receivables?.map((r) => r.receivableId).join(',')]) ?? [];
  const recTotal = (draft?.receivables ?? []).reduce((a, r) => a + r.amountCents, 0);
  const totals = cartTotals(lines);
  const alloc = useMemo(() => (draft ? allocationState(lines, draft.shares) : []), [lines, draft]);
  const qtyInCart = (skuId: string) => (draft?.items ?? []).filter((i) => i.skuId === skuId && !i.stockMovedAtLaunch).reduce((a, i) => a + i.qty, 0);
  const fiscalIssues = useMemo(() => (draft ? draft.items.flatMap((it) => fiscalIssuesForItem(it.kind ?? 'sku', bySku.get(it.skuId)?.sku, labelOf(it))) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, bySku]);

  const addSku = useCallback(
    (e: CatalogEntry, qty = 1) => {
      if (!draft) return;
      if (draft.mode === 'recebimento') return toast('warn', 'Este carrinho é um recebimento de conta. Conclua ou cancele o recebimento antes de vender produtos.');
      if (!e.sku.active || !e.product.active) return toast('warn', `"${e.label}" está desativado. Reative no cadastro para vender.`);
      if (!e.sku.priceCents) toast('warn', `"${e.label}" está sem preço de venda cadastrado.`);
      const existing = draft.items.find((i) => i.skuId === e.sku.id && !i.priceOverride && !i.fromReceivableId && !alloc.find((a) => a.itemId === i.id && a.allocatedQty > 0));
      let items: DraftItem[];
      let lineId: string;
      if (existing) {
        lineId = existing.id;
        items = draft.items.map((i) => (i.id === existing.id ? { ...i, qty: +(i.qty + qty).toFixed(3) } : i));
      } else {
        lineId = uid();
        items = [...draft.items, { id: lineId, kind: 'sku', skuId: e.sku.id, qty, discountCents: 0 }];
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
      const match = (e: CatalogEntry) => e.sku.barcodes.includes(code) || e.sku.internalCode === code;
      const exact = sellable.filter(match);
      if (exact.length === 1) return choose(exact[0]);
      if (exact.length > 1) return setPicker(exact);
      const off = list.find(match);
      if (off) {
        setNotFound('');
        return toast('warn', `"${off.label}" está inativo no cadastro e não pode ser vendido. Reative em Produtos para vender.`);
      }
      const res = searchCatalog(sellable, code);
      const products = new Set(res.map((r) => r.product.id));
      if (res.length === 1) return choose(res[0]);
      if (products.size === 1 && res.length > 1) return setPicker(res);
      if (!res.length) {
        setNotFound(code);
        toast('warn', `Nenhum produto encontrado para "${code}".`);
      }
    },
    [list, sellable, choose, toast],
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
    const r = q.trim() ? searchCatalog(sellable, q) : sellable;
    // agrupa variações do mesmo produto em um único cartão
    const groups = new Map<string, CatalogEntry[]>();
    for (const e of r) groups.set(e.product.id, [...(groups.get(e.product.id) ?? []), e]);
    return [...groups.values()].slice(0, 60);
  }, [q, sellable]);

  const startPayment = () => {
    if (isRecebimento ? !recTotal : !draft?.items.length) return toast('info', isRecebimento ? 'Nada a receber.' : 'Adicione produtos ao carrinho.');
    if (!session) {
      toast('warn', 'Abra o caixa para receber pagamentos.');
      return go('caixa');
    }
    setPaying(true);
  };

  const clearCart = async () => {
    if (!draft || (!draft.items.length && !draft.receivables?.length && !draft.customerId)) return;
    if (draft.payments.length || draft.fiado) return toast('warn', 'Há pagamentos registrados nesta venda. Remova-os na tela de pagamento (com motivo) antes de limpar.');
    const r = await confirm({ title: isRecebimento ? 'Cancelar recebimento' : 'Limpar carrinho', message: isRecebimento ? 'Os itens continuam em aberto na conta do cliente.' : `Descartar ${draft.items.length} item(ns) desta venda? Itens vindos da conta do cliente voltam a ficar em aberto na conta.`, danger: true, confirmLabel: 'Limpar' });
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
    if (it.fromReceivableId) return toast('warn', 'A quantidade de um item vindo da conta não pode ser alterada aqui. Remova o item se necessário.');
    const unit = lineOf(it.id)?.unitPriceCents ?? 0;
    update({ ...draft!, items: draft!.items.map((i) => (i.id === it.id ? { ...i, qty, discountCents: Math.min(i.discountCents, roundCents(unit * qty)) } : i)) });
  };

  const addAvulso = async (v: { description: string; priceCents: number; qty: number; saveToCatalog: boolean }) => {
    if (!draft) return;
    const id = uid();
    update({ ...draft, items: [...draft.items, { id, kind: 'avulso', skuId: '', qty: v.qty, discountCents: 0, description: v.description, avulsoPriceCents: v.priceCents }], operatorId: draft.operatorId || operator?.id || '' });
    setAvulso(false);
    setFlash(id);
    setTimeout(() => setFlash(''), 900);
    if (v.saveToCatalog) {
      try {
        await saveAvulsoAsProduct(operator!.id, { name: v.description, priceCents: v.priceCents });
        toast('success', `"${v.description}" também foi salvo no cadastro (sem estoque, dados fiscais pendentes). Nesta venda ele segue como avulso.`);
      } catch (e) {
        fail(e);
      }
    }
  };

  const openDiscount = (it: DraftItem) => {
    const l = lineOf(it.id);
    if (l?.promoId && !settings.allowPromoStacking) return toast('warn', `"${labelOf(it)}" está na promoção "${l.promoName}". Promoção e desconto manual não se acumulam (pode ser habilitado em Configurações).`);
    setDiscountFor(it);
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
        <h3 className="grow">{isRecebimento ? 'Recebimento de conta' : 'Carrinho'}</h3>
        {!isRecebimento && <Badge>{formatQty(totals.itemsCount)} {totals.itemsCount === 1 ? 'item' : 'itens'}</Badge>}
        {suspended.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setShowSuspended(true)} title="Vendas suspensas">
            <Play size={14} /> {suspended.length}
          </Button>
        )}
      </div>
      <button className="cart-customer" onClick={() => (isRecebimento || draft.items.some((i) => i.fromReceivableId) ? toast('info', 'O cliente desta conta não pode ser trocado.') : setPickCustomer(true))}>
        <UserRound size={16} />
        <span className="grow ellipsis">{draft.customerId ? customers.find((c) => c.id === draft.customerId)?.name ?? 'Cliente' : 'Adicionar cliente (opcional)'}</span>
        {draft.customerId && balances.deveCents > 0 && <Badge tone="warn">deve {formatBRL(balances.deveCents)}</Badge>}
        {draft.customerId && balances.haverCents > 0 && <Badge tone="ok">haver {formatBRL(balances.haverCents)}</Badge>}
      </button>
      <div className="cart-items">
        {isRecebimento ? (
          (draft.receivables ?? []).map((dr) => {
            const r = recRows.find((x) => x!.id === dr.receivableId);
            return (
              <div key={dr.receivableId} className="cart-line">
                <div className="thumb"><HandCoins size={20} /></div>
                <div style={{ minWidth: 0 }}>
                  <div className="strong small ellipsis">{r?.description ?? 'Conta'}</div>
                  <div className="tiny muted">Saldo devedor {formatBRL(r?.balanceCents ?? 0)}{r?.saleNumber ? ` · liquida a venda nº ${r.saleNumber}` : ''}</div>
                  <div style={{ maxWidth: 170, marginTop: 6 }}>
                    <MoneyInput value={dr.amountCents} onChange={(c) => update({ ...draft, receivables: draft.receivables!.map((x) => (x.receivableId === dr.receivableId ? { ...x, amountCents: Math.min(c, r?.balanceCents ?? c) } : x)) })} aria-label="Valor a receber" />
                  </div>
                </div>
                <div className="stack" style={{ alignItems: 'flex-end', gap: 4 }}>
                  <span className="num strong">{formatBRL(dr.amountCents)}</span>
                  <Button size="sm" variant="ghost" icon disabled={draft.payments.length > 0} onClick={() => update({ ...draft, receivables: draft.receivables!.filter((x) => x.receivableId !== dr.receivableId) })} aria-label="Remover"><Trash2 size={14} /></Button>
                </div>
              </div>
            );
          })
        ) : draft.items.length === 0 ? (
          <Empty icon={<ScanLine size={26} />} title="Carrinho vazio">
            <span className="small">Leia um código de barras ou busque pelo nome/código.</span>
          </Empty>
        ) : (
          draft.items.map((it) => {
            const isAvulso = (it.kind ?? 'sku') === 'avulso';
            const e = isAvulso ? undefined : bySku.get(it.skuId);
            const l = lineOf(it.id);
            const a = alloc.find((x) => x.itemId === it.id);
            const stockAfter = (e?.sku.stockQty ?? 0) - qtyInCart(it.skuId);
            const gross = roundCents(l.unitPriceCents * l.qty);
            return (
              <div key={it.id} className={cx('cart-line', flash === it.id && 'flash')}>
                {isAvulso ? <div className="thumb"><FilePlus2 size={20} /></div> : <Thumb imageId={e?.sku.imageId || e?.product.imageId} />}
                <div style={{ minWidth: 0 }}>
                  <div className="strong small ellipsis" title={labelOf(it)}>{isAvulso ? it.description : e?.product.name ?? 'Produto removido'}</div>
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
                    <span className="tiny muted">
                      × {l.unitPriceCents !== l.originalUnitCents && <s className="muted">{formatBRL(l.originalUnitCents)}</s>} {formatBRL(l.unitPriceCents)}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 4, marginTop: 4 }}>
                    {isAvulso && <Badge>avulso</Badge>}
                    {it.fromReceivableId && <Badge tone="solid">da conta</Badge>}
                    {l.promoId && <Badge tone="ok"><Tag size={11} /> {l.promoName}</Badge>}
                    {l.overridden && !it.fromReceivableId && <Badge tone="warn">preço alterado</Badge>}
                    {!isAvulso && !it.stockMovedAtLaunch && stockAfter < 0 && <Badge tone="warn"><AlertTriangle size={11} /> estoque {formatQty(stockAfter)}</Badge>}
                    {l.itemDiscountCents > 0 && <Badge>desc. −{formatBRL(l.itemDiscountCents)}</Badge>}
                    {l.saleDiscountShareCents > 0 && <Badge>desc. total −{formatBRL(l.saleDiscountShareCents)}</Badge>}
                    {a && a.allocatedQty > 0 && <Badge tone={a.status === 'pago' ? 'ok' : 'warn'}>{a.status === 'pago' ? 'atribuído' : 'parcial'}</Badge>}
                    {e && !e.sku.priceCents && <Badge tone="danger">sem preço</Badge>}
                  </div>
                </div>
                <div className="stack" style={{ alignItems: 'flex-end', gap: 4 }}>
                  {(l.promoDiscountCents > 0 || l.discountCents > 0) && <s className="tiny muted num">{formatBRL(roundCents(l.originalUnitCents * l.qty))}</s>}
                  <span className="num strong">{formatBRL(l.totalCents)}</span>
                  <div className="row nowrap" style={{ gap: 2 }}>
                    {isAvulso ? (
                      <Button size="sm" variant="ghost" icon title="Salvar no cadastro" aria-label="Salvar no cadastro de produtos" onClick={async () => {
                        const r = await confirm({ title: 'Salvar no cadastro', message: `Criar o produto "${it.description}" por ${formatBRL(it.avulsoPriceCents ?? 0)}, sem estoque e com dados fiscais pendentes? Nesta venda o item continua como avulso.`, confirmLabel: 'Salvar produto' });
                        if (!r) return;
                        try { await saveAvulsoAsProduct(operator!.id, { name: it.description ?? '', priceCents: it.avulsoPriceCents ?? 0 }); toast('success', 'Produto salvo no cadastro.'); } catch (err) { fail(err); }
                      }}><BookmarkPlus size={14} /></Button>
                    ) : !it.fromReceivableId && (
                      <Button size="sm" variant="ghost" icon onClick={() => (a && a.allocatedQty > 0 ? toast('warn', 'Item já atribuído a pagamento: desfaça a parcela antes.') : setPriceFor(it))} aria-label="Alterar preço" title="Alterar preço (senha da proprietária)">
                        <Tag size={14} />
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" icon onClick={() => openDiscount(it)} aria-label="Desconto" title={`Desconto (valor do item ${formatBRL(gross)})`}>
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
        {!isRecebimento && (
          <>
            <div className="total-line">
              <span>Valor original</span>
              <span className="num">{formatBRL(totals.originalCents)}</span>
            </div>
            {totals.promoDiscountCents > 0 && (
              <div className="total-line">
                <span>Promoções</span>
                <span className="num">−{formatBRL(totals.promoDiscountCents)}</span>
              </div>
            )}
            {totals.originalCents - totals.promoDiscountCents !== totals.subtotalCents && (
              <div className="total-line">
                <span>Ajustes de preço autorizados</span>
                <span className="num">{(() => { const d = totals.subtotalCents - (totals.originalCents - totals.promoDiscountCents); return (d > 0 ? '+' : '−') + formatBRL(Math.abs(d)); })()}</span>
              </div>
            )}
            {totals.itemDiscountCents > 0 && (
              <div className="total-line">
                <span>Descontos nos itens</span>
                <span className="num">−{formatBRL(totals.itemDiscountCents)}</span>
              </div>
            )}
            {totals.saleDiscountCents > 0 && (
              <div className="total-line">
                <span>Desconto no total</span>
                <span className="num">−{formatBRL(totals.saleDiscountCents)}</span>
              </div>
            )}
            {(draft.priorPaidCents ?? 0) > 0 && (
              <div className="total-line">
                <span>Já pago na conta</span>
                <span className="num">{formatBRL(draft.priorPaidCents ?? 0)}</span>
              </div>
            )}
          </>
        )}
        {(draft.payments.length > 0 || draft.fiado) && (
          <div className="total-line">
            <span>Já pago / fiado</span>
            <span className="num">{formatBRL(draft.payments.reduce((a, p) => a + p.amountCents, 0) + (draft.fiado?.amountCents ?? 0))}</span>
          </div>
        )}
        <div className="total-big">
          <span className="strong">Total</span>
          <span className="v">{formatBRL(isRecebimento ? recTotal : totals.totalCents)}</span>
        </div>
        {!isRecebimento && (draft.priorPaidCents ?? 0) > 0 && (
          <div className="total-line strong">
            <span>A pagar agora</span>
            <span className="num">{formatBRL(Math.max(0, totals.totalCents - (draft.priorPaidCents ?? 0)))}</span>
          </div>
        )}
        <Button variant="primary" size="xl" block onClick={startPayment} disabled={isRecebimento ? !recTotal : !draft.items.length}>
          <Wallet size={22} /> Pagamento {settings.shortcutsEnabled && <span className="kbd">{settings.shortcuts.pay}</span>}
        </Button>
        <div className="row mt" style={{ justifyContent: 'space-between' }}>
          {!isRecebimento && (
            <Button size="sm" variant="ghost" disabled={!draft.items.length} onClick={() => {
              const base = saleDiscountBase(lines, settings.allowPromoStacking);
              if (base <= 0) return toast('warn', 'Todos os itens estão em promoção: o desconto no total não se acumula com promoções.');
              if (alloc.some((x) => x.allocatedQty > 0)) return toast('warn', 'Há itens atribuídos a parcelas de pagamento. Desfaça as parcelas antes de alterar o desconto.');
              setSaleDiscount(true);
            }}>
              <Percent size={14} /> Desconto no total
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={!draft.items.length || isRecebimento || draft.items.some((i) => i.fromReceivableId)}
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
          <Button size="sm" variant="ghost" onClick={clearCart} disabled={!draft.items.length && !isRecebimento && !draft.customerId}>
            <X size={14} /> {isRecebimento ? 'Cancelar' : 'Limpar'} {settings.shortcutsEnabled && <span className="kbd">{settings.shortcuts.newSale}</span>}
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
              <Button variant="soft" size="lg" onClick={() => (isRecebimento ? toast('warn', 'Conclua ou cancele o recebimento de conta primeiro.') : setAvulso(true))} title="Venda avulsa (descrição e valor manuais)">
                <FilePlus2 size={18} /> <span className="hide-mobile">Avulso</span>
              </Button>
            </form>
            <div className="scan-hint mt">
              <Barcode size={14} /> Leitor USB/Bluetooth: basta ler o código — o item entra automaticamente.
            </div>
          </div>

          {isRecebimento && (
            <Alert tone="info">
              <b>Recebimento de conta.</b> As vendas a prazo selecionadas serão liquidadas: <b>nenhuma venda nova é criada</b>, a receita não é duplicada e o estoque não é alterado. Ajuste os valores no carrinho para receber parcialmente.
            </Alert>
          )}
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
                const byUnit = group.some((g) => g.linked);
                // Com venda por unidade, o preço de destaque é o do maço (a unidade aparece ao escolher).
                const priced = byUnit ? group.filter((g) => !g.linked) : group;
                const minPrice = Math.min(...(priced.length ? priced : group).map((g) => g.sku.priceCents));
                const stock = group.reduce((a, g) => a + (g.linked ? 0 : g.sku.stockQty), 0);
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
                      <div className="tiny muted ellipsis">{byUnit ? 'maço ou unidade' : multi && group.length > 1 ? `${group.length} variações` : e.sku.internalCode || e.sku.barcodes[0] || ' '}</div>
                    </div>
                    <div className="row between nowrap">
                      <span className="price num">
                        {byUnit ? <span className="tiny muted">maço </span> : group.length > 1 && <span className="tiny muted">a partir de </span>}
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
        <Modal title={picker.some((x) => x.linked) ? 'Maço ou unidade?' : 'Escolha a variação'} onClose={() => setPicker(null)} size="wide">
          <div className="results">
            {picker
              .filter((x) => !x.linked || !picker.some((p) => p.sku.id === x.linked!.parentSkuId))
              .map((e) => {
                const units = picker.filter((x) => x.linked?.parentSkuId === e.sku.id);
                const pick = (x: CatalogEntry) => {
                  setPicker(null);
                  choose(x);
                };
                const badge = (x: CatalogEntry, suffix = '') => (
                  <Badge tone={!x.sku.active ? 'neutral' : x.sku.stockQty < 0 ? 'danger' : x.sku.stockQty === 0 ? 'warn' : 'ok'}>{!x.sku.active ? 'inativo' : formatQty(x.sku.stockQty) + suffix}</Badge>
                );
                if (units.length)
                  return (
                    <div key={e.sku.id} className={cx('tile', 'pack-tile', (!e.sku.active || !e.product.active) && 'inactive')}>
                      <Thumb imageId={e.sku.imageId || e.product.imageId} />
                      <div>
                        <div className="strong small">{e.sku.variantName || e.product.name}</div>
                        <div className="tiny muted">{e.sku.internalCode || e.sku.barcodes[0]}</div>
                      </div>
                      <div className="pack-choices">
                        <button className="pack-choice" onClick={() => pick(e)}>
                          <span className="strong">Maço</span>
                          <span className="price num">{formatBRL(e.sku.priceCents)}</span>
                          {badge(e)}
                        </button>
                        {units.map((u) => (
                          <button key={u.sku.id} className="pack-choice" onClick={() => pick(u)} title={`Baixa 1/${u.linked!.perPack} do maço por unidade`}>
                            <span className="strong">Unidade</span>
                            <span className="price num">{formatBRL(u.sku.priceCents)}</span>
                            {badge(u, ' un.')}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                return (
                  <button key={e.sku.id} className={cx('tile', (!e.sku.active || !e.product.active) && 'inactive')} onClick={() => pick(e)}>
                    <Thumb imageId={e.sku.imageId || e.product.imageId} />
                    <div>
                      <div className="strong small">{e.sku.variantName || e.product.name}</div>
                      <div className="tiny muted">{e.sku.internalCode || e.sku.barcodes[0]}</div>
                    </div>
                    <div className="row between nowrap">
                      <span className="price num">{formatBRL(e.sku.priceCents)}</span>
                      {badge(e)}
                    </div>
                  </button>
                );
              })}
          </div>
        </Modal>
      )}

      {qtyPrompt && <QtyPrompt entry={qtyPrompt} unitPriceCents={bestPromoFor(promos, qtyPrompt.sku.id, qtyPrompt.sku.priceCents, new Date().toISOString())?.unitPriceCents ?? qtyPrompt.sku.priceCents} onClose={() => setQtyPrompt(null)} onConfirm={(qn) => { addSku(qtyPrompt, qn); setQtyPrompt(null); }} />}
      {avulso && <AvulsoModal onClose={() => setAvulso(false)} onAdd={addAvulso} />}
      {pickCustomer && <CustomerPickModal currentId={draft.customerId} onClose={() => setPickCustomer(false)} onPick={(id) => {
        if (draft.payments.some((p) => p.methodId === 'sys-haver')) return toast('warn', 'Há uso de haver registrado. Remova esse pagamento antes de trocar o cliente.');
        update({ ...draft, customerId: id });
        setPickCustomer(false);
      }} />}
      {priceFor && (() => {
        const l = lineOf(priceFor.id);
        const table = bySku.get(priceFor.skuId)?.sku.priceCents ?? 0;
        return (
          <PriceModal
            label={labelOf(priceFor)}
            tablePriceCents={table}
            currentCents={l?.unitPriceCents ?? table}
            overridden={!!priceFor.priceOverride}
            canUpdateCatalog={!!priceFor.skuId}
            onClose={() => setPriceFor(null)}
            onRemove={async () => {
              update({ ...draft, items: draft.items.map((i) => (i.id === priceFor.id ? { ...i, priceOverride: null } : i)) });
              await audit(operator!.id, 'venda.preco_restaurado', 'draft', CURRENT, `Preço de "${labelOf(priceFor)}" voltou ao de tabela (${formatBRL(table)})`);
              setPriceFor(null);
            }}
            onApply={async (newCents, reason) => {
              const ok = await requestOwner(`Alterar o preço de "${labelOf(priceFor)}" de ${formatBRL(l?.unitPriceCents ?? table)} para ${formatBRL(newCents)} nesta venda.`);
              if (!ok) return;
              const ov = { originalCents: table, newCents, operatorId: operator!.id, authorizedAt: new Date().toISOString(), reason };
              update({ ...draft, items: draft.items.map((i) => (i.id === priceFor.id ? { ...i, priceOverride: ov, discountCents: Math.min(i.discountCents, roundCents(newCents * i.qty)) } : i)) });
              await audit(operator!.id, 'venda.preco_alterado_autorizado', 'draft', CURRENT, `Preço de "${labelOf(priceFor)}" alterado de ${formatBRL(table)} para ${formatBRL(newCents)} (só nesta venda). Motivo: ${reason}`, ov);
              toast('success', 'Preço alterado somente nesta venda.');
              setPriceFor(null);
            }}
            onUpdateCatalog={async (newCents) => {
              const sku = bySku.get(priceFor.skuId)?.sku;
              if (!sku) return;
              const ok = await requestOwner(`Atualizar o preço de "${labelOf(priceFor)}" no CADASTRO de ${formatBRL(sku.priceCents)} para ${formatBRL(newCents)}.`);
              if (!ok) return;
              try {
                await updatePrice(operator!.id, sku.id, sku.costCents, newCents, 'Atualizado a partir do PDV (autorizado pela proprietária)');
                update({ ...draft, items: draft.items.map((i) => (i.id === priceFor.id ? { ...i, priceOverride: null } : i)) });
                toast('success', 'Preço atualizado no cadastro.');
                setPriceFor(null);
              } catch (e) {
                fail(e);
              }
            }}
          />
        );
      })()}
      {saleDiscount && (
        <SaleDiscountModal
          baseCents={saleDiscountBase(lines, settings.allowPromoStacking)}
          currentCents={draft.saleDiscountCents ?? 0}
          maxBp={settings.maxDiscountBpWithoutAdmin}
          blockedPromo={!settings.allowPromoStacking && lines.some((l) => l.promoId)}
          onClose={() => setSaleDiscount(false)}
          onApply={async (cents) => {
            const base = saleDiscountBase(lines, settings.allowPromoStacking);
            if (base > 0 && (cents / base) * 10000 > settings.maxDiscountBpWithoutAdmin) {
              const adm = await requestAdmin(`Desconto de ${formatBRL(cents)} no total, acima do limite de ${formatBp(settings.maxDiscountBpWithoutAdmin)}.`);
              if (!adm) return;
              await audit(adm, 'venda.desconto_autorizado', 'draft', CURRENT, `Desconto de ${formatBRL(cents)} no total autorizado`);
            }
            update({ ...draft, saleDiscountCents: Math.min(cents, base) });
            await audit(operator!.id, 'venda.desconto_total', 'draft', CURRENT, `Desconto no total: ${formatBRL(Math.min(cents, base))} (valor original ${formatBRL(base)})`);
            setSaleDiscount(false);
          }}
        />
      )}

      {discountFor && (
        <ItemDiscountModal
          label={labelOf(discountFor)}
          grossCents={roundCents((lineOf(discountFor.id)?.unitPriceCents ?? 0) * discountFor.qty)}
          currentCents={discountFor.discountCents}
          maxBp={settings.maxDiscountBpWithoutAdmin}
          onClose={() => setDiscountFor(null)}
          onApply={async (cents) => {
            const gross = roundCents((lineOf(discountFor.id)?.unitPriceCents ?? 0) * discountFor.qty);
            const a = alloc.find((x) => x.itemId === discountFor.id);
            if (a && a.allocatedQty > 0) return toast('warn', 'Item já atribuído a pagamento: desfaça a parcela antes de alterar o desconto.');
            if (gross > 0 && (cents / gross) * 10000 > settings.maxDiscountBpWithoutAdmin) {
              const adm = await requestAdmin(`Desconto de ${formatBRL(cents)} acima do limite de ${formatBp(settings.maxDiscountBpWithoutAdmin)}.`);
              if (!adm) return;
              await audit(adm, 'venda.desconto_autorizado', 'draft', CURRENT, `Desconto de ${formatBRL(cents)} autorizado em ${labelOf(discountFor)}`);
            }
            update({ ...draft, items: draft.items.map((i) => (i.id === discountFor.id ? { ...i, discountCents: Math.min(cents, gross) } : i)) });
            if (cents > 0) await audit(operator!.id, 'venda.desconto_item', 'draft', CURRENT, `Desconto em "${labelOf(discountFor)}": ${formatBRL(gross)} − ${formatBRL(Math.min(cents, gross))} = ${formatBRL(gross - Math.min(cents, gross))}`);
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
          labelOf={(lineId) => { const it = draft.items.find((i) => i.id === lineId); return it ? labelOf(it) : ''; }}
          totalCents={isRecebimento ? recTotal : totals.totalCents}
          priorPaidCents={draft.priorPaidCents ?? 0}
          fiscalIssues={fiscalIssues}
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
