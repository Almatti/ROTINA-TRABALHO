// Tela de pagamento: formas múltiplas, divisão por valor, por pessoa e por itens, e fiado excepcional.
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Banknote, CheckCircle2, CreditCard, HandCoins, Landmark, Plus, Printer, QrCode, Trash2, UserPlus, Users, Wallet } from 'lucide-react';
import { db, uid } from '../../data/db';
import type { DraftPayment, PaymentKind, PaymentMethod, PaymentShare, Sale, SaleDraft } from '../../domain/types';
import { allocationState, buildAllocations, settlement, sharePaid, type CartLine } from '../../domain/cart';
import { calcFee } from '../../domain/fees';
import { formatBRL, formatBp, formatQty, sum } from '../../domain/money';
import { fmtDate, fmtDateTime, localDay } from '../../domain/dates';
import { useApp } from '../../app/context';
import { useLookups, type CatalogEntry } from '../../app/hooks';
import { audit } from '../../services/core';
import { completeSale } from '../../services/sales';
import { saveCustomer } from '../../services/fiado';
import { Alert, Badge, Button, Field, Input, Modal, MoneyInput, NumberInput, Select, Tabs, cx } from '../../ui/kit';

const KIND_ICON: Record<PaymentKind, JSX.Element> = {
  dinheiro: <Banknote size={20} />,
  pix: <QrCode size={20} />,
  credito: <CreditCard size={20} />,
  debito: <CreditCard size={20} />,
  transferencia: <Landmark size={20} />,
  outro: <Wallet size={20} />,
};

interface Props {
  draft: SaleDraft;
  lines: CartLine[];
  catalog: Map<string, CatalogEntry>;
  totalCents: number;
  onChange: (d: SaleDraft) => void;
  onClose: () => void;
  onDone: () => void;
}

export function PaymentModal({ draft, lines, catalog, totalCents, onChange, onClose, onDone }: Props) {
  const { operator, settings, toast, fail, confirm, requestAdmin, session } = useApp();
  const { methods, acquirers, customers } = useLookups();
  const schedules = useLiveQuery(() => db.feeSchedules.toArray(), []) ?? [];
  const activeMethods = methods.filter((m) => m.active);
  const activeAcq = acquirers.filter((a) => a.active);
  const [mode, setMode] = useState<'valor' | 'itens'>(draft.shares.length ? 'itens' : 'valor');
  const [methodId, setMethodId] = useState('');
  const [activeShare, setActiveShare] = useState<string>('');
  const [amount, setAmount] = useState(0);
  const [tendered, setTendered] = useState(0);
  const [acquirerId, setAcquirerId] = useState('');
  const [installments, setInstallments] = useState(1);
  const [payer, setPayer] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Sale | null>(null);
  const [showFiado, setShowFiado] = useState(false);
  const [newShare, setNewShare] = useState<{ label: string; sel: Record<string, number> } | null>(null);

  const st = settlement(totalCents, draft.payments, draft.fiado?.amountCents ?? 0);
  const allocState = useMemo(() => allocationState(lines, draft.shares), [lines, draft.shares]);
  const method = activeMethods.find((m) => m.id === methodId);
  const share = draft.shares.find((s) => s.id === activeShare);
  const shareRemaining = share ? share.amountCents - sharePaid(share.id, draft.payments, draft.fiado) : 0;
  const target = share ? Math.min(shareRemaining, st.remainingCents) : st.remainingCents;
  const unallocatedCents = totalCents - sum(draft.shares.map((s) => s.amountCents));

  useEffect(() => {
    if (!methodId && activeMethods[0]) setMethodId(activeMethods[0].id);
  }, [activeMethods, methodId]);
  useEffect(() => {
    setAmount(Math.max(0, target));
    setTendered(0);
  }, [target, methodId]);
  useEffect(() => {
    if (method?.usesAcquirer && !acquirerId && activeAcq.length === 1) setAcquirerId(activeAcq[0].id);
    if (!method?.allowsInstallments) setInstallments(1);
  }, [method, activeAcq, acquirerId]);

  const applied = method?.physicalCash ? Math.min(tendered || amount, target) : amount;
  const change = method?.physicalCash ? Math.max(0, (tendered || amount) - applied) : 0;
  const fee = method && method.usesAcquirer ? calcFee(schedules, acquirerId, method.kind, installments, applied, new Date().toISOString()) : null;

  const persist = (d: SaleDraft) => onChange(d);

  const addPayment = () => {
    if (!method) return toast('warn', 'Selecione a forma de pagamento.');
    if (applied <= 0) return toast('warn', 'Informe um valor maior que zero.');
    if (!method.physicalCash && amount > target) return toast('warn', `O valor excede o saldo ${share ? 'desta parcela' : 'da venda'} (${formatBRL(target)}). Troco só em dinheiro.`);
    if (method.physicalCash && (tendered || amount) < applied) return toast('warn', 'Valor recebido menor que o aplicado.');
    if (method.usesAcquirer && activeAcq.length > 0 && !acquirerId) return toast('warn', 'Selecione a maquininha ou conta recebedora.');
    const p: DraftPayment = {
      id: uid(),
      shareId: share?.id ?? '',
      payerLabel: share?.payerLabel ?? payer.trim(),
      methodId: method.id,
      amountCents: applied,
      tenderedCents: method.physicalCash ? tendered || amount : applied,
      acquirerId: method.usesAcquirer ? acquirerId : '',
      installments: method.allowsInstallments ? installments : 1,
    };
    persist({ ...draft, payments: [...draft.payments, p] });
    toast('success', `${method.name}: ${formatBRL(applied)} registrado${change ? ` · troco ${formatBRL(change)}` : ''}`);
  };

  const removePayment = async (p: DraftPayment) => {
    const m = methods.find((x) => x.id === p.methodId);
    const r = await confirm({ title: 'Remover pagamento', message: `Remover ${m?.name} de ${formatBRL(p.amountCents)}${p.payerLabel ? ` (${p.payerLabel})` : ''}? Se já foi cobrado na maquininha, estorne-o lá também.`, requireReason: true, danger: true, confirmLabel: 'Remover' });
    if (!r) return;
    persist({ ...draft, payments: draft.payments.filter((x) => x.id !== p.id) });
    await audit(operator!.id, 'venda.pagamento_removido', 'draft', draft.id, `Pagamento removido antes da conclusão: ${m?.name} ${formatBRL(p.amountCents)}. Motivo: ${r.reason}`, p);
  };

  const createShare = () => {
    if (!newShare) return;
    const { allocations, error } = buildAllocations(lines, draft.shares, newShare.sel);
    if (error) return toast('warn', error);
    const label = newShare.label.trim() || `Pessoa ${draft.shares.length + 1}`;
    const s: PaymentShare = { id: uid(), payerLabel: label, allocations, amountCents: sum(allocations.map((a) => a.amountCents)) };
    persist({ ...draft, shares: [...draft.shares, s] });
    setActiveShare(s.id);
    setNewShare(null);
  };

  const removeShare = async (s: PaymentShare) => {
    const paid = sharePaid(s.id, draft.payments, draft.fiado);
    if (paid > 0) return toast('warn', 'Esta parcela já tem pagamento. Remova os pagamentos dela antes (com motivo).');
    const r = await confirm({ title: 'Desfazer parcela', message: `Liberar os itens atribuídos a ${s.payerLabel}?`, requireReason: true, confirmLabel: 'Desfazer' });
    if (!r) return;
    persist({ ...draft, shares: draft.shares.filter((x) => x.id !== s.id) });
    if (activeShare === s.id) setActiveShare('');
    await audit(operator!.id, 'venda.parcela_removida', 'draft', draft.id, `Parcela "${s.payerLabel}" desfeita. Motivo: ${r.reason}`, s);
  };

  const finish = async () => {
    if (!session) return toast('error', 'Abra o caixa antes de concluir a venda.');
    setBusy(true);
    try {
      const sale = await completeSale(operator!.id, draft);
      setDone(sale);
      toast('success', `Venda nº ${sale.number} concluída.`);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  if (done) return <SaleDone sale={done} onNew={onDone} />;

  const sharesReady = mode === 'itens';

  return (
    <Modal title="Pagamento" size="xwide" onClose={onClose} icon={<Wallet size={18} />}>
      <div className="pay-grid">
        <div className="stack lg">
          <Tabs
            value={mode}
            onChange={(v) => {
              setMode(v);
              if (v === 'valor') setActiveShare('');
            }}
            items={[
              { value: 'valor', label: 'Por valor' },
              { value: 'itens', label: <span className="row nowrap" style={{ gap: 6 }}><Users size={15} /> Por pessoa / itens</span> },
            ]}
          />

          {sharesReady && (
            <div className="card flat tight stack">
              <div className="row between">
                <strong>Parcelas por pessoa</strong>
                <Button size="sm" variant="soft" onClick={() => setNewShare({ label: `Pessoa ${draft.shares.length + 1}`, sel: {} })} disabled={allocState.every((s) => s.remainingQty <= 0)}>
                  <Plus size={15} /> Nova parcela
                </Button>
              </div>
              {draft.shares.length === 0 && <p className="muted small">Crie uma parcela para cada pessoa e escolha quais itens (e quantidades) ela vai pagar.</p>}
              {draft.shares.map((s) => {
                const paid = sharePaid(s.id, draft.payments, draft.fiado);
                const pct = Math.min(100, (paid / Math.max(1, s.amountCents)) * 100);
                return (
                  <div key={s.id} className={cx('list-item')} style={{ borderColor: activeShare === s.id ? 'var(--sky-300)' : undefined, flexWrap: 'wrap' }}>
                    <div className="grow" style={{ minWidth: 160 }}>
                      <div className="row between nowrap">
                        <strong>{s.payerLabel}</strong>
                        <span className="num strong">{formatBRL(s.amountCents)}</span>
                      </div>
                      <div className="tiny muted ellipsis">
                        {s.allocations.map((a) => {
                          const l = lines.find((x) => x.id === a.itemId);
                          return `${formatQty(a.qty)}× ${l ? catalog.get(l.skuId)?.label : ''}`;
                        }).join(' · ') || 'Divisão por valor'}
                      </div>
                      <div className="progress mt" style={{ marginTop: 6 }}>
                        <i style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="row">
                      {paid >= s.amountCents ? <Badge tone="ok">Pago</Badge> : <Button size="sm" variant={activeShare === s.id ? 'primary' : 'default'} onClick={() => setActiveShare(s.id)}>Pagar</Button>}
                      <Button size="sm" variant="ghost" icon onClick={() => removeShare(s)} aria-label="Desfazer parcela">
                        <Trash2 size={15} />
                      </Button>
                    </div>
                  </div>
                );
              })}
              {draft.shares.length > 0 && unallocatedCents > 0 && <p className="tiny muted">Itens ainda não atribuídos: {formatBRL(unallocatedCents)}</p>}
            </div>
          )}

          <div className="stack">
            <div className="row between">
              <strong>{share ? `Pagamento de ${share.payerLabel}` : 'Forma de pagamento'}</strong>
              {share && <span className="small muted">Falta nesta parcela: <b className="num">{formatBRL(shareRemaining)}</b></span>}
            </div>
            <div className="methods">
              {activeMethods.map((m: PaymentMethod) => (
                <button key={m.id} className={cx('method', methodId === m.id && 'active')} onClick={() => setMethodId(m.id)}>
                  {KIND_ICON[m.kind]}
                  {m.name}
                </button>
              ))}
            </div>
          </div>

          {method && (
            <div className="grid cols-2">
              {method.physicalCash ? (
                <>
                  <Field label="Valor recebido em dinheiro" hint={`Aplicado: ${formatBRL(applied)}`}>
                    <MoneyInput lg value={tendered || amount} onChange={(c) => setTendered(c)} autoFocus onEnter={addPayment} />
                  </Field>
                  <div className="card flat tight stack" style={{ justifyContent: 'center' }}>
                    <span className="small muted">Troco</span>
                    <span className="num" style={{ fontSize: 28, fontWeight: 800, color: change ? 'var(--ok)' : undefined }}>{formatBRL(change)}</span>
                  </div>
                </>
              ) : (
                <Field label="Valor" hint={`Saldo ${share ? 'da parcela' : 'restante'}: ${formatBRL(target)}`}>
                  <MoneyInput lg value={amount} onChange={setAmount} autoFocus onEnter={addPayment} />
                </Field>
              )}
              {method.usesAcquirer && (
                <Field label="Maquininha / conta recebedora" hint={activeAcq.length === 0 ? 'Nenhuma cadastrada: taxa não será calculada (Configurações → Maquininhas).' : undefined}>
                  <Select value={acquirerId} onChange={setAcquirerId} disabled={!activeAcq.length}>
                    <option value="">Selecione…</option>
                    {activeAcq.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {method.allowsInstallments && (
                <Field label="Parcelas">
                  <Select value={String(installments)} onChange={(v) => setInstallments(Number(v))}>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n === 1 ? 'À vista' : `${n}x`}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {!share && !method.physicalCash && (
                <Field label="Quem está pagando (opcional)">
                  <Input value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="Ex.: Pessoa 1, Ana" />
                </Field>
              )}
              {!share && method.physicalCash && (
                <Field label="Quem está pagando (opcional)">
                  <Input value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="Ex.: Pessoa 1, Ana" />
                </Field>
              )}
            </div>
          )}
          {fee && acquirerId && (
            <div className="alert info small">
              <div className="grow">
                Taxa estimada {formatBp(fee.feeBp)}: <b>{formatBRL(fee.feeCents)}</b> · líquido estimado <b>{formatBRL(fee.netCents)}</b>
                {fee.expectedSettlement && <> · previsão {fmtDate(fee.expectedSettlement)}</>}
                <div className="tiny muted">A taxa não altera o valor cobrado do cliente nem o dinheiro do caixa.</div>
              </div>
            </div>
          )}
          <div className="row">
            <Button variant="primary" size="lg" onClick={addPayment} disabled={target <= 0 || (sharesReady && !share && draft.shares.length > 0)}>
              <Plus size={18} /> Adicionar pagamento
            </Button>
            <Button variant="soft" size="lg" onClick={() => setShowFiado(true)} disabled={target <= 0 || !!draft.fiado}>
              <HandCoins size={18} /> Pendurar conta / Fiado
            </Button>
          </div>
          {sharesReady && draft.shares.length > 0 && !share && <p className="tiny muted">Selecione “Pagar” em uma parcela para registrar o pagamento dela.</p>}
        </div>

        <div className="stack lg">
          <div className="card hero balance">
            <div className="row between">
              <span className="muted">Total da venda</span>
              <span className="num strong">{formatBRL(totalCents)}</span>
            </div>
            <div className="row between small">
              <span className="muted">Pago</span>
              <span className="num">{formatBRL(st.paidCents)}</span>
            </div>
            {st.fiadoCents > 0 && (
              <div className="row between small">
                <span className="muted">Fiado</span>
                <span className="num">{formatBRL(st.fiadoCents)}</span>
              </div>
            )}
            <div className="divider" style={{ background: 'rgba(189,216,233,.2)' }} />
            <div className="row between">
              <span>{st.remainingCents > 0 ? 'Falta' : 'Saldo'}</span>
              <span className="v">{formatBRL(Math.max(0, st.remainingCents))}</span>
            </div>
            {st.changeCents > 0 && (
              <div className="row between">
                <span>Troco a devolver</span>
                <span className="num strong" style={{ fontSize: 20 }}>{formatBRL(st.changeCents)}</span>
              </div>
            )}
            <div className="progress striped mt" style={{ background: 'rgba(189,216,233,.2)' }}>
              <i style={{ width: `${Math.min(100, ((st.paidCents + st.fiadoCents) / Math.max(1, totalCents)) * 100)}%` }} />
            </div>
          </div>

          <div className="stack">
            <strong>Pagamentos registrados</strong>
            {draft.payments.length === 0 && !draft.fiado && <p className="muted small">Nenhum pagamento ainda.</p>}
            {draft.payments.map((p) => {
              const m = methods.find((x) => x.id === p.methodId);
              const a = acquirers.find((x) => x.id === p.acquirerId);
              return (
                <div key={p.id} className="pay-row">
                  <div style={{ minWidth: 0 }}>
                    <div className="strong ellipsis">
                      {m?.name}
                      {p.installments > 1 ? ` ${p.installments}x` : ''}
                    </div>
                    <div className="tiny muted ellipsis">
                      {[p.payerLabel, a?.name, p.tenderedCents > p.amountCents ? `recebido ${formatBRL(p.tenderedCents)}` : ''].filter(Boolean).join(' · ') || '—'}
                    </div>
                  </div>
                  <span className="num strong">{formatBRL(p.amountCents)}</span>
                  <Button size="sm" variant="ghost" icon onClick={() => removePayment(p)} aria-label="Remover pagamento">
                    <Trash2 size={15} />
                  </Button>
                </div>
              );
            })}
            {draft.fiado && (
              <div className="pay-row" style={{ borderColor: 'color-mix(in srgb, var(--warn) 50%, transparent)' }}>
                <div>
                  <div className="strong">
                    <HandCoins size={14} /> Fiado
                  </div>
                  <div className="tiny muted">{customers.find((c) => c.id === draft.fiado!.customerId)?.name}{draft.fiado.dueDate ? ` · vence ${fmtDate(draft.fiado.dueDate)}` : ''}</div>
                </div>
                <span className="num strong">{formatBRL(draft.fiado.amountCents)}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  icon
                  aria-label="Remover fiado"
                  onClick={async () => {
                    const r = await confirm({ title: 'Remover fiado', message: 'Remover o valor pendurado desta venda?', requireReason: true });
                    if (!r) return;
                    await audit(operator!.id, 'venda.fiado_removido', 'draft', draft.id, `Fiado removido antes da conclusão. Motivo: ${r.reason}`, draft.fiado);
                    persist({ ...draft, fiado: null });
                  }}
                >
                  <Trash2 size={15} />
                </Button>
              </div>
            )}
          </div>

          {draft.shares.length > 0 && (
            <div className="stack">
              <strong>Itens</strong>
              {lines.map((l) => {
                const s = allocState.find((x) => x.itemId === l.id)!;
                return (
                  <div key={l.id} className={cx('alloc-item', s.status === 'pago' && 'paid')}>
                    <span className="small ellipsis">{formatQty(l.qty)}× {catalog.get(l.skuId)?.label}</span>
                    <Badge tone={s.status === 'pago' ? 'ok' : s.status === 'parcial' ? 'warn' : 'neutral'}>{s.status === 'pago' ? 'Atribuído' : s.status === 'parcial' ? `${formatQty(s.remainingQty)} pendente` : 'Pendente'}</Badge>
                    <span className="num small">{formatBRL(l.totalCents)}</span>
                  </div>
                );
              })}
            </div>
          )}

          {!session && <Alert tone="danger">O caixa está fechado. Abra o caixa para concluir a venda.</Alert>}
          <Button variant="primary" size="xl" block onClick={finish} loading={busy} disabled={st.remainingCents !== 0 || !session}>
            <CheckCircle2 size={22} /> Concluir venda
          </Button>
          {st.remainingCents > 0 && <p className="tiny muted center">Para concluir, registre pagamentos até zerar o saldo ou pendure o restante como fiado.</p>}
        </div>
      </div>

      {newShare && (
        <Modal title="Nova parcela por itens" onClose={() => setNewShare(null)} size="wide" footer={
          <>
            <Button variant="ghost" onClick={() => setNewShare(null)}>Cancelar</Button>
            <Button variant="primary" onClick={createShare}>Criar parcela</Button>
          </>
        }>
          <div className="stack">
            <Field label="Nome / identificação">
              <Input value={newShare.label} onChange={(e) => setNewShare({ ...newShare, label: e.target.value })} autoFocus />
            </Field>
            <div className="row between">
              <strong>Quais itens esta pessoa vai pagar?</strong>
              <Button size="sm" variant="ghost" onClick={() => setNewShare({ ...newShare, sel: Object.fromEntries(allocState.filter((s) => s.remainingQty > 0).map((s) => [s.itemId, s.remainingQty])) })}>
                Selecionar todos os pendentes
              </Button>
            </div>
            {lines.map((l) => {
              const s = allocState.find((x) => x.itemId === l.id)!;
              const sel = newShare.sel[l.id] ?? 0;
              const disabled = s.remainingQty <= 0;
              return (
                <div key={l.id} className={cx('alloc-item', disabled && 'paid')}>
                  <div style={{ minWidth: 0 }}>
                    <div className="strong small ellipsis">{catalog.get(l.skuId)?.label}</div>
                    <div className="tiny muted">
                      {formatQty(l.qty)} × {formatBRL(l.unitPriceCents)} · pendente {formatQty(s.remainingQty)}
                    </div>
                  </div>
                  <div className="qty">
                    <button disabled={disabled} onClick={() => setNewShare({ ...newShare, sel: { ...newShare.sel, [l.id]: Math.max(0, +(sel - 1).toFixed(3)) } })}>−</button>
                    <NumberInput value={sel} min={0} onChange={(n) => setNewShare({ ...newShare, sel: { ...newShare.sel, [l.id]: Math.min(n, s.remainingQty) } })} disabled={disabled} aria-label="Quantidade" />
                    <button disabled={disabled || sel >= s.remainingQty} onClick={() => setNewShare({ ...newShare, sel: { ...newShare.sel, [l.id]: Math.min(s.remainingQty, +(sel + 1).toFixed(3)) } })}>+</button>
                  </div>
                  <span className="num small" style={{ minWidth: 80, textAlign: 'right' }}>{disabled ? 'atribuído' : formatBRL(sel > 0 ? Math.round((l.totalCents * Math.min(sel, s.remainingQty)) / l.qty) : 0)}</span>
                </div>
              );
            })}
            <Alert>Cada quantidade de item só pode ser atribuída a uma pessoa. O valor da parcela é calculado pelos itens escolhidos (já com descontos).</Alert>
          </div>
        </Modal>
      )}

      {showFiado && (
        <FiadoForm
          maxCents={target}
          onClose={() => setShowFiado(false)}
          onConfirm={async (f) => {
            let authorizedBy = '';
            if (settings.fiadoRequiresAdmin) {
              const a = await requestAdmin(`Liberar fiado de ${formatBRL(f.amountCents)} para ${customers.find((c) => c.id === f.customerId)?.name ?? 'cliente'}.`);
              if (!a) return;
              authorizedBy = a;
            }
            persist({ ...draft, fiado: { ...f, shareId: share?.id ?? '', authorizedBy } });
            setShowFiado(false);
            toast('warn', `Fiado de ${formatBRL(f.amountCents)} adicionado. Não entra como dinheiro no caixa.`);
          }}
        />
      )}
    </Modal>
  );
}

function FiadoForm({ maxCents, onClose, onConfirm }: { maxCents: number; onClose: () => void; onConfirm: (f: { customerId: string; amountCents: number; dueDate: string; notes: string }) => void }) {
  const { operator, fail } = useApp();
  const { customers } = useLookups();
  const [customerId, setCustomerId] = useState('');
  const [amount, setAmount] = useState(maxCents);
  const [due, setDue] = useState('');
  const [notes, setNotes] = useState('');
  const [newC, setNewC] = useState<{ name: string; phone: string } | null>(null);
  const [q, setQ] = useState('');
  const filtered = customers.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q));
  return (
    <Modal title="Pendurar conta / Fiado" icon={<HandCoins size={18} />} onClose={onClose} footer={
      <>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="primary" disabled={!customerId || amount <= 0 || amount > maxCents} onClick={() => onConfirm({ customerId, amountCents: amount, dueDate: due, notes })}>
          Confirmar fiado
        </Button>
      </>
    }>
      <div className="stack">
        <Alert tone="warn">Venda a prazo é exceção. O valor fica como pendência do cliente e não entra como dinheiro recebido.</Alert>
        {newC ? (
          <div className="card flat tight stack">
            <strong>Novo cliente (dados mínimos)</strong>
            <div className="grid cols-2">
              <Field label="Nome">
                <Input value={newC.name} onChange={(e) => setNewC({ ...newC, name: e.target.value })} autoFocus />
              </Field>
              <Field label="Telefone">
                <Input value={newC.phone} onChange={(e) => setNewC({ ...newC, phone: e.target.value })} inputMode="tel" />
              </Field>
            </div>
            <div className="row">
              <Button variant="ghost" onClick={() => setNewC(null)}>Voltar</Button>
              <Button
                variant="primary"
                onClick={async () => {
                  try {
                    const c = await saveCustomer(operator!.id, { name: newC.name, phone: newC.phone });
                    setCustomerId(c.id);
                    setNewC(null);
                  } catch (e) {
                    fail(e);
                  }
                }}
              >
                Salvar cliente
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="row nowrap">
              <Input placeholder="Buscar cliente por nome ou telefone" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
              <Button variant="soft" onClick={() => setNewC({ name: q, phone: '' })}>
                <UserPlus size={16} /> Novo
              </Button>
            </div>
            <Select value={customerId} onChange={setCustomerId} size={Math.min(6, Math.max(2, filtered.length + 1))} style={{ height: 'auto', padding: 6 }}>
              <option value="">Selecione o cliente…</option>
              {filtered.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.phone ? ` · ${c.phone}` : ''}
                </option>
              ))}
            </Select>
          </>
        )}
        <div className="grid cols-2">
          <Field label="Valor a pendurar" hint={`Máximo ${formatBRL(maxCents)}`} error={amount > maxCents ? 'Valor maior que o saldo.' : null}>
            <MoneyInput value={amount} onChange={setAmount} />
          </Field>
          <Field label="Previsão de pagamento (opcional)">
            <Input type="date" value={due} min={localDay()} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
        <Field label="Observação">
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: paga no dia 10" />
        </Field>
      </div>
    </Modal>
  );
}

export function SaleDone({ sale, onNew }: { sale: Sale; onNew: () => void }) {
  const { settings } = useApp();
  const payments = useLiveQuery(() => db.payments.where('saleId').equals(sale.id).toArray(), [sale.id]) ?? [];
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onNew();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onNew]);
  return (
    <Modal title={`Venda nº ${sale.number}`} onClose={onNew} footer={
      <>
        <Button onClick={() => window.print()}>
          <Printer size={16} /> Comprovante (não fiscal)
        </Button>
        <Button variant="primary" size="lg" onClick={onNew} autoFocus>
          Nova venda <span className="kbd">Enter</span>
        </Button>
      </>
    }>
      <div className="success-burst no-print">
        <div className="ring">
          <CheckCircle2 size={44} />
        </div>
        <h2>Venda concluída!</h2>
        <p className="muted">{formatBRL(sale.totalCents)} · {fmtDateTime(sale.completedAt)}</p>
        {sale.changeCents > 0 && (
          <div className="card hero" style={{ padding: '14px 26px' }}>
            <div className="muted small">Troco</div>
            <div className="num" style={{ fontSize: 34, fontWeight: 800 }}>{formatBRL(sale.changeCents)}</div>
          </div>
        )}
        {sale.fiadoCents > 0 && <Badge tone="warn">Fiado: {formatBRL(sale.fiadoCents)}</Badge>}
        {sale.negativeStock && <Badge tone="warn">Venda com estoque negativo – registrada para revisão</Badge>}
      </div>
      <div className="receipt" style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>
        <div className="center strong">{settings.storeName}</div>
        <div className="center tiny">DOCUMENTO SEM VALOR FISCAL</div>
        <div className="divider" />
        {sale.items.map((i) => (
          <div key={i.id} className="row between nowrap">
            <span className="ellipsis">{formatQty(i.qty)}× {i.name}{i.variantName ? ` ${i.variantName}` : ''}</span>
            <span>{formatBRL(i.totalCents)}</span>
          </div>
        ))}
        <div className="divider" />
        <div className="row between strong"><span>Total</span><span>{formatBRL(sale.totalCents)}</span></div>
        {payments.map((p) => (
          <div key={p.id} className="row between"><span>{p.methodName}{p.payerLabel ? ` (${p.payerLabel})` : ''}</span><span>{formatBRL(p.amountCents)}</span></div>
        ))}
        {sale.fiadoCents > 0 && <div className="row between"><span>Fiado</span><span>{formatBRL(sale.fiadoCents)}</span></div>}
        {sale.changeCents > 0 && <div className="row between"><span>Troco</span><span>{formatBRL(sale.changeCents)}</span></div>}
        <div className="tiny center mt">Venda nº {sale.number} · {fmtDateTime(sale.completedAt)}</div>
      </div>
    </Modal>
  );
}
