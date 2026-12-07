// Tela de pagamento: formas múltiplas, divisão por valor, por pessoa e por itens, e fiado excepcional.
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Banknote, CheckCircle2, CreditCard, FileWarning, HandCoins, Landmark, PiggyBank, Plus, Printer, QrCode, Trash2, UserPlus, Users, Wallet } from 'lucide-react';
import { db, uid } from '../../data/db';
import { HAVER_METHOD_ID, type DraftPayment, type PaymentKind, type PaymentMethod, type PaymentShare, type Sale, type SaleDraft } from '../../domain/types';
import { allocationState, buildAllocations, settlement, sharePaid, type CartLine } from '../../domain/cart';
import { calcFee } from '../../domain/fees';
import { formatBRL, formatBp, formatQty, sum } from '../../domain/money';
import { fmtDate, fmtDateTime, localDay } from '../../domain/dates';
import { useApp } from '../../app/context';
import { useCustomerBalances, useLookups } from '../../app/hooks';
import { audit } from '../../services/core';
import { completeSale } from '../../services/sales';
import { settleAccountInPdv } from '../../services/accounts';
import { saveCustomer } from '../../services/fiado';
import { Alert, Badge, Button, Field, Input, Modal, MoneyInput, NumberInput, Select, Tabs, cx } from '../../ui/kit';

const KIND_ICON: Record<PaymentKind, JSX.Element> = {
  dinheiro: <Banknote size={20} />,
  pix: <QrCode size={20} />,
  credito: <CreditCard size={20} />,
  debito: <CreditCard size={20} />,
  transferencia: <Landmark size={20} />,
  outro: <Wallet size={20} />,
  haver: <PiggyBank size={20} />,
};

interface Props {
  draft: SaleDraft;
  lines: CartLine[];
  labelOf: (lineId: string) => string;
  totalCents: number;
  priorPaidCents: number;
  fiscalIssues: string[];
  onChange: (d: SaleDraft) => void;
  onClose: () => void;
  onDone: () => void;
}

export function PaymentModal({ draft, lines, labelOf, totalCents, priorPaidCents, fiscalIssues, onChange, onClose, onDone }: Props) {
  const { operator, settings, toast, fail, confirm, requestAdmin, session } = useApp();
  const { methods, allMethods, acquirers, customers } = useLookups();
  const isRec = draft.mode === 'recebimento';
  const haverMethod = allMethods.find((m) => m.id === HAVER_METHOD_ID);
  const balances = useCustomerBalances(draft.customerId);
  const haverUsed = sum(draft.payments.filter((p) => p.methodId === HAVER_METHOD_ID).map((p) => p.amountCents));
  const haverAvail = Math.max(0, balances.haverCents - haverUsed);
  const [recDone, setRecDone] = useState<{ totalCents: number; changeCents: number } | null>(null);
  const schedules = useLiveQuery(() => db.feeSchedules.toArray(), []) ?? [];
  const activeMethods: PaymentMethod[] = [...methods.filter((m) => m.active), ...(haverMethod && draft.customerId && (haverAvail > 0 || haverUsed > 0) ? [haverMethod] : [])];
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

  const st = settlement(totalCents, draft.payments, draft.fiado?.amountCents ?? 0, priorPaidCents);
  const allocState = useMemo(() => allocationState(lines, draft.shares), [lines, draft.shares]);
  const method = activeMethods.find((m) => m.id === methodId);
  const share = draft.shares.find((s) => s.id === activeShare);
  const shareRemaining = share ? share.amountCents - sharePaid(share.id, draft.payments, draft.fiado) : 0;
  const rawTarget = share ? Math.min(shareRemaining, st.remainingCents) : st.remainingCents;
  const isHaver = methodId === HAVER_METHOD_ID;
  const target = isHaver ? Math.min(rawTarget, haverAvail) : rawTarget;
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

  const addPayment = async () => {
    if (!method) return toast('warn', 'Selecione a forma de pagamento.');
    if (isHaver) {
      if (amount > haverAvail) return toast('warn', `Haver disponível: ${formatBRL(haverAvail)}.`);
      const r = await confirm({
        title: 'Usar haver do cliente',
        message: (
          <dl className="kv">
            <dt>Saldo em haver anterior</dt><dd className="num">{formatBRL(balances.haverCents - haverUsed)}</dd>
            <dt>Valor da compra (a pagar)</dt><dd className="num">{formatBRL(rawTarget)}</dd>
            <dt>Valor usado do haver</dt><dd className="num strong">−{formatBRL(amount)}</dd>
            <dt>Haver restante</dt><dd className="num">{formatBRL(balances.haverCents - haverUsed - amount)}</dd>
            <dt>Ainda a pagar</dt><dd className="num">{formatBRL(rawTarget - amount)}</dd>
          </dl>
        ),
        confirmLabel: 'Confirmar uso do haver',
      });
      if (!r) return;
    }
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
      if (isRec) {
        const res = await settleAccountInPdv(operator!.id, draft);
        setRecDone(res);
        toast('success', `Recebimento de ${formatBRL(res.totalCents)} registrado.`);
        return;
      }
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
  if (recDone)
    return (
      <Modal title="Recebimento concluído" onClose={onDone} footer={<Button variant="primary" size="lg" onClick={onDone} autoFocus>Nova venda</Button>}>
        <div className="success-burst">
          <div className="ring"><CheckCircle2 size={44} /></div>
          <h2>Conta recebida!</h2>
          <p className="muted">{formatBRL(recDone.totalCents)} liquidados nas vendas originais. Nenhuma venda nova foi criada.</p>
          {recDone.changeCents > 0 && <div className="card hero" style={{ padding: '14px 26px' }}><div className="muted small">Troco</div><div className="num" style={{ fontSize: 34, fontWeight: 800 }}>{formatBRL(recDone.changeCents)}</div></div>}
        </div>
      </Modal>
    );

  const sharesReady = mode === 'itens';

  return (
    <Modal title={isRec ? 'Recebimento de conta' : 'Pagamento'} size="xwide" onClose={onClose} icon={<Wallet size={18} />}>
      <div className="pay-grid">
        <div className="stack lg">
          {!isRec && <Tabs
            value={mode}
            onChange={(v) => {
              setMode(v);
              if (v === 'valor') setActiveShare('');
            }}
            items={[
              { value: 'valor', label: 'Por valor' },
              { value: 'itens', label: <span className="row nowrap" style={{ gap: 6 }}><Users size={15} /> Por pessoa / itens</span> },
            ]}
          />}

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
                          return `${formatQty(a.qty)}× ${l ? labelOf(l.id) : ''}`;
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
                  {m.id === HAVER_METHOD_ID && <span className="tiny" style={{ opacity: 0.8 }}>{formatBRL(haverAvail)}</span>}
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
                <Field label={isHaver ? 'Valor a usar do haver' : 'Valor'} hint={isHaver ? `Haver disponível ${formatBRL(haverAvail)} · saldo ${formatBRL(rawTarget)}` : `Saldo ${share ? 'da parcela' : 'restante'}: ${formatBRL(target)}`}>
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
            {!isRec && (
              <Button variant="soft" size="lg" onClick={() => setShowFiado(true)} disabled={rawTarget <= 0 || !!draft.fiado}>
                <HandCoins size={18} /> Lançar na conta / Fiado
              </Button>
            )}
          </div>
          {sharesReady && draft.shares.length > 0 && !share && <p className="tiny muted">Selecione “Pagar” em uma parcela para registrar o pagamento dela.</p>}
        </div>

        <div className="stack lg">
          <div className="card hero balance">
            <div className="row between">
              <span className="muted">{isRec ? 'Total a receber' : 'Total da venda'}</span>
              <span className="num strong">{formatBRL(totalCents)}</span>
            </div>
            {priorPaidCents > 0 && (
              <div className="row between small">
                <span className="muted">Já pago na conta</span>
                <span className="num">{formatBRL(priorPaidCents)}</span>
              </div>
            )}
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

          {fiscalIssues.length > 0 && (
            <details className="alert warn small">
              <summary className="row nowrap" style={{ cursor: 'pointer', gap: 6 }}><FileWarning size={16} /> {fiscalIssues.length} pendência(s) fiscal(is)</summary>
              <p className="tiny" style={{ margin: '6px 0' }}>A NFC-e não está habilitada nesta versão e a venda será registrada sem documento fiscal. Quando a emissão for habilitada, vendas com estas pendências não poderão ser emitidas até os dados serem corrigidos.</p>
              <ul className="tiny" style={{ margin: 0, paddingLeft: 16 }}>{fiscalIssues.slice(0, 8).map((f) => <li key={f}>{f}</li>)}</ul>
              {fiscalIssues.length > 8 && <div className="tiny">… e mais {fiscalIssues.length - 8}.</div>}
            </details>
          )}

          {draft.shares.length > 0 && (
            <div className="stack">
              <strong>Itens</strong>
              {lines.map((l) => {
                const s = allocState.find((x) => x.itemId === l.id)!;
                return (
                  <div key={l.id} className={cx('alloc-item', s.status === 'pago' && 'paid')}>
                    <span className="small ellipsis">{formatQty(l.qty)}× {labelOf(l.id)}</span>
                    <Badge tone={s.status === 'pago' ? 'ok' : s.status === 'parcial' ? 'warn' : 'neutral'}>{s.status === 'pago' ? 'Atribuído' : s.status === 'parcial' ? `${formatQty(s.remainingQty)} pendente` : 'Pendente'}</Badge>
                    <span className="num small">{formatBRL(l.totalCents)}</span>
                  </div>
                );
              })}
            </div>
          )}

          {!session && <Alert tone="danger">O caixa está fechado. Abra o caixa para concluir a venda.</Alert>}
          <Button variant="primary" size="xl" block onClick={finish} loading={busy} disabled={st.remainingCents !== 0 || !session}>
            <CheckCircle2 size={22} /> {isRec ? 'Concluir recebimento' : 'Concluir venda'}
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
                    <div className="strong small ellipsis">{labelOf(l.id)}</div>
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
          maxCents={rawTarget}
          initialCustomerId={draft.customerId}
          lockCustomer={draft.items.some((i) => i.fromReceivableId) || haverUsed > 0}
          onClose={() => setShowFiado(false)}
          onConfirm={async (f) => {
            let authorizedBy = '';
            const name = customers.find((c) => c.id === f.customerId)?.name ?? 'cliente';
            if (settings.fiadoRequiresAdmin && f.amountCents > 0) {
              const a = await requestAdmin(`Lançar ${formatBRL(f.amountCents)} na conta de ${name}.`);
              if (!a) return;
              authorizedBy = a;
            }
            const payments = f.haverUseCents > 0 ? [...draft.payments, { id: uid(), shareId: share?.id ?? '', payerLabel: share?.payerLabel ?? '', methodId: HAVER_METHOD_ID, amountCents: f.haverUseCents, tenderedCents: f.haverUseCents, acquirerId: '', installments: 1 }] : draft.payments;
            persist({ ...draft, customerId: f.customerId, payments, fiado: f.amountCents > 0 ? { customerId: f.customerId, amountCents: f.amountCents, dueDate: f.dueDate, notes: f.notes, shareId: share?.id ?? '', authorizedBy } : draft.fiado });
            if (f.haverUseCents > 0) await audit(operator!.id, 'venda.haver_compensado', 'draft', draft.id, `Haver de ${name}: ${formatBRL(f.haverUseCents)} usado na compra (confirmado)`, f);
            setShowFiado(false);
            toast('warn', `${f.haverUseCents ? `Haver usado: ${formatBRL(f.haverUseCents)}. ` : ''}${f.amountCents ? `Lançado na conta: ${formatBRL(f.amountCents)} (não entra como dinheiro no caixa).` : ''}`);
          }}
        />
      )}
    </Modal>
  );
}

function FiadoForm({ maxCents, initialCustomerId, lockCustomer, onClose, onConfirm }: { maxCents: number; initialCustomerId: string; lockCustomer: boolean; onClose: () => void; onConfirm: (f: { customerId: string; amountCents: number; haverUseCents: number; dueDate: string; notes: string }) => void }) {
  const { operator, fail } = useApp();
  const { customers } = useLookups();
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [amount, setAmount] = useState(maxCents);
  const [haverUse, setHaverUse] = useState(0);
  const [confirmComp, setConfirmComp] = useState(false);
  const bal = useCustomerBalances(customerId);
  const haverMax = Math.max(0, Math.min(bal.haverCents, amount));
  const useH = Math.min(haverUse, haverMax);
  const pendurar = amount - useH;
  const [due, setDue] = useState('');
  const [notes, setNotes] = useState('');
  const [newC, setNewC] = useState<{ name: string; phone: string } | null>(null);
  const [q, setQ] = useState('');
  const filtered = customers.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q));
  return (
    <Modal title="Pendurar conta / Fiado" icon={<HandCoins size={18} />} onClose={onClose} footer={
      <>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="primary" disabled={!customerId || amount <= 0 || amount > maxCents || (useH > 0 && !confirmComp)} onClick={() => onConfirm({ customerId, amountCents: pendurar, haverUseCents: useH, dueDate: due, notes })}>
          Confirmar
        </Button>
      </>
    }>
      <div className="stack">
        <Alert tone="warn">Venda a prazo é exceção. O valor fica como pendência do cliente (“Cliente deve”) e não entra como dinheiro recebido.</Alert>
        {lockCustomer ? <div className="card flat tight strong">{customers.find((c) => c.id === customerId)?.name}</div> : newC ? (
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
          <Field label="Valor da compra a lançar" hint={`Máximo ${formatBRL(maxCents)}`} error={amount > maxCents ? 'Valor maior que o saldo.' : null}>
            <MoneyInput value={amount} onChange={setAmount} />
          </Field>
          <Field label="Previsão de pagamento (opcional)">
            <Input type="date" value={due} min={localDay()} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
        <Field label="Observação">
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: paga no dia 10" />
        </Field>
        {customerId && (bal.haverCents > 0 || bal.deveCents > 0) && (
          <div className="card flat tight stack">
            <div className="row between small"><span>Cliente já deve</span><b className="num">{formatBRL(bal.deveCents)}</b></div>
            <div className="row between small"><span>Cliente tem em haver</span><b className="num">{formatBRL(bal.haverCents)}</b></div>
            {bal.haverCents > 0 && (
              <>
                <Field label="Abater do haver nesta compra (opcional)" hint={`Até ${formatBRL(haverMax)}. Os saldos nunca se compensam automaticamente.`}>
                  <MoneyInput value={haverUse} onChange={(c) => { setHaverUse(Math.min(c, haverMax)); setConfirmComp(false); }} />
                </Field>
                {useH > 0 && (
                  <>
                    <dl className="kv">
                      <dt>Haver anterior</dt><dd className="num">{formatBRL(bal.haverCents)}</dd>
                      <dt>Valor da compra</dt><dd className="num">{formatBRL(amount)}</dd>
                      <dt>Usado do haver</dt><dd className="num">−{formatBRL(useH)}</dd>
                      <dt>Haver restante</dt><dd className="num">{formatBRL(bal.haverCents - useH)}</dd>
                      <dt>Lançado como devido</dt><dd className="num strong">{formatBRL(pendurar)}</dd>
                    </dl>
                    <label className="row nowrap small"><input type="checkbox" checked={confirmComp} onChange={(e) => setConfirmComp(e.target.checked)} /> Confirmo o uso de {formatBRL(useH)} do haver do cliente nesta compra.</label>
                  </>
                )}
              </>
            )}
          </div>
        )}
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
          <div key={i.id}>
            <div className="row between nowrap">
              <span className="ellipsis">{formatQty(i.qty)}× {i.name}{i.variantName ? ` ${i.variantName}` : ''}{i.kind === 'avulso' ? ' (avulso)' : ''}</span>
              <span>{formatBRL(i.totalCents)}</span>
            </div>
            {!!i.promoName && <div className="tiny">  promoção {i.promoName}: −{formatBRL(i.promoDiscountCents ?? 0)}</div>}
            {i.discountCents > 0 && <div className="tiny">  desconto: −{formatBRL(i.discountCents)}</div>}
          </div>
        ))}
        <div className="divider" />
        {(sale.originalCents ?? sale.subtotalCents) !== sale.totalCents && <div className="row between"><span>Valor original</span><span>{formatBRL(sale.originalCents ?? sale.subtotalCents)}</span></div>}
        {!!sale.promoDiscountCents && <div className="row between"><span>Promoções</span><span>−{formatBRL(sale.promoDiscountCents)}</span></div>}
        {sale.discountCents > 0 && <div className="row between"><span>Descontos</span><span>−{formatBRL(sale.discountCents)}</span></div>}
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
