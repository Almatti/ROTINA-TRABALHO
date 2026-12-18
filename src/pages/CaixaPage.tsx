// Caixa: abertura com troco sugerido, movimentações (sangria/reforço), fechamento com contagem.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownCircle, ArrowUpCircle, Banknote, Calculator, CheckCircle2, Lock, LockOpen, Minus, Plus, Receipt } from 'lucide-react';
import { db } from '../data/db';
import type { CardBrand, CashMovementKind } from '../domain/types';
import { DENOMINATIONS, countDenominations, summarizeCash } from '../domain/cash';
import { formatBRL, formatBp } from '../domain/money';
import { addDays, dayEndISO, dayStartISO, fmtDate, fmtDateTime, fmtDateTimeSec, localDay } from '../domain/dates';
import { useApp } from '../app/context';
import { CARD_BRANDS, brandLabel, hasBrandRates } from '../domain/fees';
import { setCardBrand } from '../services/payments';
import { CASH_KIND_LABEL, closeCash, manualCashMovement, openCash, suggestedOpening } from '../services/cash';
import { Alert, Badge, Button, Card, Empty, Field, Input, Modal, MoneyInput, Stat, Tabs, cx } from '../ui/kit';

const KIND_LABEL_PT: Record<string, string> = { dinheiro: 'Dinheiro', pix: 'Pix', credito: 'Crédito', debito: 'Débito', transferencia: 'Transferência', outro: 'Outros' };

export function CaixaPage() {
  const { session, settings, operators } = useApp();
  const [tab, setTab] = useState<'atual' | 'liquido' | 'historico'>('atual');
  return (
    <>
      <div className="row between">
        <Tabs value={tab} onChange={setTab} items={[{ value: 'atual', label: 'Caixa atual' }, { value: 'liquido', label: 'Líquido das maquininhas' }, { value: 'historico', label: 'Fechamentos anteriores' }]} />
        <span className="small muted">Terminal: <b>{settings.terminalName}</b></span>
      </div>
      {tab === 'atual' ? session ? <OpenSession /> : <OpenForm /> : tab === 'liquido' ? <NetReceived /> : <ClosedHistory operators={operators} />}
    </>
  );
}

function OpenForm() {
  const { operator, operators, settings, toast, fail } = useApp();
  const [sug, setSug] = useState<{ cents: number; closedAt: string; fromSessionId: string } | null>(null);
  const [value, setValue] = useState(0);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    suggestedOpening(settings.terminalName).then((s) => {
      setSug(s);
      setValue(s.cents);
    });
  }, [settings.terminalName]);
  if (!sug) return <div className="spinner" />;
  const changed = !!sug.fromSessionId && value !== sug.cents;
  return (
    <div className="grid cols-2">
      <Card hero>
        <div className="stack lg">
          <div className="row">
            <span className="stat-icon" style={{ background: 'rgba(123,189,232,.25)', color: '#fff' }}>
              <LockOpen size={18} />
            </span>
            <h2>Abrir caixa</h2>
          </div>
          <div>
            <div className="muted small">Troco deixado no último fechamento</div>
            <div className="num" style={{ fontSize: 40, fontWeight: 800 }}>{formatBRL(sug.cents)}</div>
            <div className="muted tiny">{sug.closedAt ? `Fechamento em ${fmtDateTime(sug.closedAt)}` : 'Nenhum fechamento anterior neste terminal'}</div>
          </div>
        </div>
      </Card>
      <Card title="Dados da abertura">
        <div className="stack">
          <Field label="Operador responsável">
            <Input value={operator?.name ?? ''} disabled />
          </Field>
          <Field label="Dinheiro em espécie na abertura" hint="Preenchido com o troco do fechamento anterior. Pode ser editado.">
            <MoneyInput lg value={value} onChange={setValue} />
          </Field>
          {changed && (
            <Field label="Motivo da alteração (obrigatório)" hint={`Sugerido ${formatBRL(sug.cents)} → informado ${formatBRL(value)}`}>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: troco retirado para depósito" autoFocus />
            </Field>
          )}
          <Button
            variant="primary"
            size="lg"
            loading={busy}
            disabled={changed && !reason.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await openCash(operator!.id, value, reason);
                toast('success', `Caixa aberto com ${formatBRL(value)}.`);
              } catch (e) {
                fail(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            <LockOpen size={18} /> Abrir caixa
          </Button>
          {operators.length > 1 && <p className="tiny muted">Para abrir com outro operador, troque o operador pelo menu lateral.</p>}
        </div>
      </Card>
    </div>
  );
}

function OpenSession() {
  const { session, operator, operators, toast, fail } = useApp();
  const movements = useLiveQuery(() => db.cashMovements.where('sessionId').equals(session!.id).toArray(), [session!.id]) ?? [];
  const summary = useMemo(() => summarizeCash(session!, movements), [session, movements]);
  const [mv, setMv] = useState<CashMovementKind | null>(null);
  const [closing, setClosing] = useState(false);
  const opName = (id: string) => operators.find((o) => o.id === id)?.name ?? '—';
  const sorted = [...movements].sort((a, b) => b.at.localeCompare(a.at));
  const nonCash = Object.entries(summary.byMethodKind).filter(([k]) => k !== 'dinheiro');
  const sales = useLiveQuery(() => db.sales.where('sessionId').equals(session!.id).toArray(), [session!.id]) ?? [];
  const done = sales.filter((x) => x.status === 'concluida');
  const soldCents = done.reduce((a, x) => a + x.totalCents, 0);
  const canceled = sales.length - done.length;

  return (
    <>
      <div className="grid cols-4 keep-2">
        <Stat label="Total vendido" value={formatBRL(soldCents)} icon={<Receipt size={18} />} tone="ok" hint={`${done.length} venda(s)${done.length ? ` · ticket médio ${formatBRL(Math.round(soldCents / done.length))}` : ''}${canceled ? ` · ${canceled} cancelada(s)` : ''} · todas as formas`} />
        <Stat label="Dinheiro esperado na gaveta" value={formatBRL(summary.expectedCents)} icon={<Banknote size={18} />} hint="Somente espécie" />
        <Stat label="Vendas em dinheiro" value={formatBRL(summary.cashSalesCents)} hint={summary.fiadoCashCents ? `+ ${formatBRL(summary.fiadoCashCents)} de fiado recebido` : undefined} />
        <Stat label="Abertura" value={formatBRL(summary.openingCents)} hint={`${opName(session!.operatorId)} · ${fmtDateTime(session!.openedAt)}${summary.withdrawalsCents ? ` · sangrias ${formatBRL(summary.withdrawalsCents)}` : ''}`} />
      </div>
      <div className="grid cols-2">
        <Card title="Ações do caixa">
          <div className="grid cols-2 keep-2">
            <Button size="lg" onClick={() => setMv('sangria')}>
              <ArrowUpCircle size={18} /> Sangria
            </Button>
            <Button size="lg" onClick={() => setMv('reforco')}>
              <ArrowDownCircle size={18} /> Reforço
            </Button>
            <Button size="lg" variant="ghost" onClick={() => setMv('saida')}>
              <Minus size={18} /> Saída (despesa)
            </Button>
            <Button size="lg" variant="ghost" onClick={() => setMv('entrada')}>
              <Plus size={18} /> Entrada avulsa
            </Button>
          </div>
          <div className="divider mt" />
          <Button variant="primary" size="lg" block className="mt" onClick={() => setClosing(true)}>
            <Lock size={18} /> Fechar caixa
          </Button>
        </Card>
        <Card title="Como o dinheiro esperado é calculado" sub="Pix, cartões e transferências não entram na gaveta">
          <dl className="kv">
            <dt>Abertura em espécie</dt>
            <dd>{formatBRL(summary.openingCents)}</dd>
            <dt>+ Vendas em dinheiro</dt>
            <dd>{formatBRL(summary.cashSalesCents)}</dd>
            <dt>+ Fiado recebido em dinheiro</dt>
            <dd>{formatBRL(summary.fiadoCashCents)}</dd>
            {summary.creditCashCents > 0 && <><dt>+ Haver pago em dinheiro</dt><dd>{formatBRL(summary.creditCashCents)}</dd></>}
            <dt>+ Reforços / entradas</dt>
            <dd>{formatBRL(summary.reinforcementsCents + summary.otherInCents)}</dd>
            <dt>− Sangrias</dt>
            <dd>{formatBRL(summary.withdrawalsCents)}</dd>
            <dt>− Estornos/devoluções em espécie</dt>
            <dd>{formatBRL(summary.refundsCashCents)}</dd>
            <dt>− Outras saídas</dt>
            <dd>{formatBRL(summary.otherOutCents)}</dd>
            <dt className="strong" style={{ color: 'var(--text)' }}>= Esperado</dt>
            <dd className="strong">{formatBRL(summary.expectedCents)}</dd>
          </dl>
          {nonCash.length > 0 && (
            <>
              <div className="divider mt" />
              <div className="small muted mt">Recebido fora da gaveta (informativo)</div>
              <dl className="kv">
                {nonCash.map(([k, v]) => (
                  <Fragment key={k}><dt>{KIND_LABEL_PT[k] ?? k}</dt><dd>{formatBRL(v)}</dd></Fragment>
                ))}
              </dl>
            </>
          )}
        </Card>
      </div>
      <Card title="Movimentações da sessão" sub={`${movements.length} registros`}>
        {sorted.length === 0 ? (
          <Empty title="Sem movimentações" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Horário</th>
                  <th>Tipo</th>
                  <th>Descrição</th>
                  <th>Operador</th>
                  <th className="num">Valor</th>
                  <th>Gaveta</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((m) => (
                  <tr key={m.id}>
                    <td className="small">{fmtDateTimeSec(m.at)}</td>
                    <td><Badge tone={m.kind === 'sangria' || m.kind === 'saida' || m.kind === 'estorno' ? 'warn' : 'neutral'}>{CASH_KIND_LABEL[m.kind]}</Badge></td>
                    <td className="small">{m.reason}</td>
                    <td className="small">{opName(m.operatorId)}</td>
                    <td className="num">{m.kind === 'abertura' ? '—' : formatBRL(m.amountCents)}</td>
                    <td>{m.physicalCash ? <Badge tone="ok">espécie</Badge> : <span className="tiny muted">{KIND_LABEL_PT[m.methodKind]}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {mv && <MovementModal kind={mv} onClose={() => setMv(null)} onSave={async (c, r) => {
        try {
          await manualCashMovement(operator!.id, mv, c, r);
          toast('success', `${CASH_KIND_LABEL[mv]} de ${formatBRL(c)} registrada.`);
          setMv(null);
        } catch (e) {
          fail(e);
        }
      }} />}
      {closing && <CloseWizard expected={summary.expectedCents} summary={summary} onClose={() => setClosing(false)} />}
    </>
  );
}

function MovementModal({ kind, onClose, onSave }: { kind: CashMovementKind; onClose: () => void; onSave: (cents: number, reason: string) => void }) {
  const [cents, setCents] = useState(0);
  const [reason, setReason] = useState(kind === 'sangria' ? 'Retirada para cofre/depósito' : kind === 'reforco' ? 'Reforço de troco' : '');
  return (
    <Modal title={CASH_KIND_LABEL[kind]} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!cents || !reason.trim()} onClick={() => onSave(cents, reason)}>Registrar</Button></>}>
      <div className="stack">
        <Field label="Valor em espécie">
          <MoneyInput lg value={cents} onChange={setCents} autoFocus />
        </Field>
        <Field label="Motivo">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <p className="tiny muted">{kind === 'sangria' || kind === 'saida' ? 'Diminui o dinheiro esperado na gaveta.' : 'Aumenta o dinheiro esperado na gaveta.'}</p>
      </div>
    </Modal>
  );
}

function CloseWizard({ expected, summary, onClose }: { expected: number; summary: ReturnType<typeof summarizeCash>; onClose: () => void }) {
  const { operator, toast, fail, confirm } = useApp();
  const [step, setStep] = useState(1);
  const [den, setDen] = useState<Record<string, number>>({});
  const [manual, setManual] = useState<number | null>(null);
  const [leave, setLeave] = useState(Math.min(10000, expected));
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const counted = manual ?? countDenominations(den);
  const diff = counted - expected;
  const withdraw = counted - leave;
  const confirmClose = async () => {
    const ok = await confirm({ title: 'Confirmar fechamento', message: <>Fechar o caixa com {formatBRL(counted)} contados, retirar {formatBRL(withdraw)} e deixar {formatBRL(leave)} de troco?</>, confirmLabel: 'Fechar caixa' });
    if (!ok) return;
    setBusy(true);
    try {
      await closeCash(operator!.id, { denominations: manual == null ? den : {}, countedCents: counted, withdrawCents: withdraw, leaveCents: leave, notes });
      toast('success', 'Caixa fechado. O troco ficará sugerido na próxima abertura.');
      onClose();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Fechamento de caixa" size="wide" icon={<Calculator size={18} />} onClose={onClose}>
      <div className="row" style={{ marginBottom: 16 }}>
        {['Contagem', 'Conferência', 'Destino do dinheiro', 'Resumo'].map((s, i) => (
          <span key={s} className={cx('badge', step === i + 1 ? 'solid' : step > i + 1 ? 'ok' : 'neutral')}>
            {i + 1}. {s}
          </span>
        ))}
      </div>
      {step === 1 && (
        <div className="stack">
          <p className="muted small">Informe a quantidade de cada cédula e moeda na gaveta.</p>
          <div className="denoms">
            {DENOMINATIONS.map((d) => (
              <div key={d} className="denom">
                <span className={cx('face', d < 200 && 'coin')}>{d >= 100 ? `R$${d / 100}` : `${d}¢`}</span>
                <input className="input num" style={{ height: 38 }} inputMode="numeric" value={den[d] ?? ''} placeholder="0" onChange={(e) => { setManual(null); setDen({ ...den, [d]: Math.max(0, parseInt(e.target.value.replace(/\D/g, '') || '0', 10)) }); }} aria-label={`Quantidade de ${formatBRL(d)}`} />
              </div>
            ))}
          </div>
          <div className="row between card flat tight">
            <span>Total contado</span>
            <span className="num strong" style={{ fontSize: 24 }}>{formatBRL(counted)}</span>
          </div>
          <details>
            <summary className="small muted" style={{ cursor: 'pointer' }}>Prefere digitar o total direto?</summary>
            <div className="mt">
              <MoneyInput value={manual ?? 0} onChange={(c) => setManual(c)} />
            </div>
          </details>
          <div className="modal-foot">
            <Button variant="primary" onClick={() => setStep(2)}>Continuar</Button>
          </div>
        </div>
      )}
      {step === 2 && (
        <div className="stack">
          <div className="grid cols-3">
            <Stat label="Esperado" value={formatBRL(expected)} />
            <Stat label="Contado" value={formatBRL(counted)} />
            <Stat label="Diferença" value={formatBRL(diff)} tone={diff === 0 ? 'ok' : diff > 0 ? 'warn' : 'danger'} hint={diff === 0 ? 'Caixa conferido' : diff > 0 ? 'Sobra' : 'Falta'} />
          </div>
          <dl className="kv card flat tight">
            <dt>Abertura</dt><dd>{formatBRL(summary.openingCents)}</dd>
            <dt>Pagamentos em dinheiro</dt><dd>{formatBRL(summary.cashSalesCents + summary.fiadoCashCents)}</dd>
            <dt>Reforços/entradas</dt><dd>{formatBRL(summary.reinforcementsCents + summary.otherInCents)}</dd>
            <dt>Sangrias</dt><dd>−{formatBRL(summary.withdrawalsCents)}</dd>
            <dt>Estornos em espécie</dt><dd>−{formatBRL(summary.refundsCashCents)}</dd>
            <dt>Saídas</dt><dd>−{formatBRL(summary.otherOutCents)}</dd>
          </dl>
          {diff !== 0 && <Alert tone="warn">Há diferença de {formatBRL(diff)}. Registre uma observação explicando (obrigatório).</Alert>}
          <Field label={diff !== 0 ? 'Observação (obrigatória)' : 'Observação'}>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="modal-foot">
            <Button variant="ghost" onClick={() => setStep(1)}>Voltar</Button>
            <Button variant="primary" disabled={diff !== 0 && !notes.trim()} onClick={() => setStep(3)}>Continuar</Button>
          </div>
        </div>
      )}
      {step === 3 && (
        <div className="stack">
          <div className="grid cols-2">
            <Field label="Troco que fica para o próximo dia" hint="Será sugerido na próxima abertura deste terminal.">
              <MoneyInput lg value={leave} onChange={(c) => setLeave(Math.min(c, counted))} autoFocus />
            </Field>
            <div className="card flat tight stack">
              <span className="small muted">Valor a retirar</span>
              <span className="num" style={{ fontSize: 28, fontWeight: 800 }}>{formatBRL(withdraw)}</span>
            </div>
          </div>
          <Alert tone={withdraw + leave === counted ? 'ok' : 'danger'}>Retirada {formatBRL(withdraw)} + troco {formatBRL(leave)} = {formatBRL(withdraw + leave)} (contado {formatBRL(counted)})</Alert>
          <div className="modal-foot">
            <Button variant="ghost" onClick={() => setStep(2)}>Voltar</Button>
            <Button variant="primary" disabled={withdraw < 0} onClick={() => setStep(4)}>Revisar</Button>
          </div>
        </div>
      )}
      {step === 4 && (
        <div className="stack">
          <dl className="kv card flat">
            <dt>Operador</dt><dd>{operator?.name}</dd>
            <dt>Esperado</dt><dd>{formatBRL(expected)}</dd>
            <dt>Contado</dt><dd>{formatBRL(counted)}</dd>
            <dt>Diferença</dt><dd style={{ color: diff ? 'var(--danger)' : 'var(--ok)' }}>{formatBRL(diff)}</dd>
            <dt>Retirada</dt><dd>{formatBRL(withdraw)}</dd>
            <dt>Troco para o próximo dia</dt><dd>{formatBRL(leave)}</dd>
            {notes && <><dt>Observação</dt><dd>{notes}</dd></>}
          </dl>
          <div className="modal-foot">
            <Button variant="ghost" onClick={() => setStep(3)}>Voltar e corrigir</Button>
            <Button variant="primary" size="lg" loading={busy} onClick={confirmClose}>
              <CheckCircle2 size={18} /> Confirmar fechamento
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function ClosedHistory({ operators }: { operators: { id: string; name: string }[] }) {
  const sessions = useLiveQuery(() => db.cashSessions.orderBy('openedAt').reverse().limit(120).toArray(), []) ?? [];
  const closed = sessions.filter((s) => s.status === 'fechado');
  const name = (id: string) => operators.find((o) => o.id === id)?.name ?? '—';
  return (
    <Card title="Histórico de fechamentos" sub="Diferenças entre esperado e contado">
      {closed.length === 0 ? (
        <Empty icon={<Receipt size={26} />} title="Nenhum fechamento ainda" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Abertura</th>
                <th>Fechamento</th>
                <th>Operador</th>
                <th className="num">Abertura</th>
                <th className="num">Esperado</th>
                <th className="num">Contado</th>
                <th className="num">Diferença</th>
                <th className="num">Troco deixado</th>
                <th>Obs.</th>
              </tr>
            </thead>
            <tbody>
              {closed.map((s) => (
                <tr key={s.id}>
                  <td className="small">{fmtDateTime(s.openedAt)}{s.openingChangeReason && <div className="tiny muted">Alterado: {s.openingChangeReason}</div>}</td>
                  <td className="small">{fmtDateTime(s.closing!.closedAt)}</td>
                  <td className="small">{name(s.closing!.operatorId)}</td>
                  <td className="num">{formatBRL(s.openingCents)}</td>
                  <td className="num">{formatBRL(s.closing!.expectedCents)}</td>
                  <td className="num">{formatBRL(s.closing!.countedCents)}</td>
                  <td className="num"><Badge tone={s.closing!.diffCents === 0 ? 'ok' : 'danger'}>{formatBRL(s.closing!.diffCents)}</Badge></td>
                  <td className="num">{formatBRL(s.closing!.leaveCents)}</td>
                  <td className="small">{s.closing!.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ---------- Líquido das maquininhas ----------
type NetPeriod = 'sessao' | 'hoje' | '7d' | 'mes' | 'custom';

function NetReceived() {
  const { session, operator, toast, fail } = useApp();
  const today = localDay();
  const [period, setPeriod] = useState<NetPeriod>(session ? 'sessao' : 'hoje');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const range = useMemo((): [string, string] => {
    if (period === 'hoje') return [today, today];
    if (period === '7d') return [addDays(today, -6), today];
    if (period === 'mes') return [today.slice(0, 8) + '01', today];
    return [from <= to ? from : to, from <= to ? to : from];
  }, [period, today, from, to]);
  const payments =
    useLiveQuery(async () => {
      const list = period === 'sessao' && session
        ? await db.payments.where('sessionId').equals(session.id).toArray()
        : await db.payments.where('createdAt').between(dayStartISO(range[0]), dayEndISO(range[1]), true, true).toArray();
      return list.filter((p) => p.status === 'ativo' && p.kind !== 'haver' && p.amountCents > 0);
    }, [period, session?.id, range[0], range[1]]) ?? [];

  const net = (p: (typeof payments)[number]) => p.actualNetCents ?? (p.netCents || p.feeCents ? p.netCents : p.amountCents);
  const fee = (p: (typeof payments)[number]) => p.amountCents - net(p);
  const groups = new Map<string, { label: string; acquirer: string; count: number; gross: number; fee: number; net: number; real: number }>();
  for (const p of payments) {
    const parcel = (p.installments > 1 ? ` ${p.installments}x` : '') + (p.cardBrand ? ` · ${brandLabel(p.cardBrand)}` : (p.kind === 'debito' || p.kind === 'credito') ? ' · bandeira não informada' : '');
    const key = `${p.methodName}${parcel}|${p.acquirerName}`;
    const g = groups.get(key) ?? { label: p.methodName + parcel, acquirer: p.acquirerName || (p.physicalCash ? 'Gaveta' : '—'), count: 0, gross: 0, fee: 0, net: 0, real: 0 };
    g.count++;
    g.gross += p.amountCents;
    g.fee += fee(p);
    g.net += net(p);
    if (p.actualNetCents != null) g.real++;
    groups.set(key, g);
  }
  const rows = [...groups.values()].sort((a, b) => b.gross - a.gross);
  const tot = rows.reduce((a, r) => ({ gross: a.gross + r.gross, fee: a.fee + r.fee, net: a.net + r.net }), { gross: 0, fee: 0, net: 0 });
  const bySettle = new Map<string, number>();
  for (const p of payments) if (!p.physicalCash && p.expectedSettlement) bySettle.set(p.expectedSettlement, (bySettle.get(p.expectedSettlement) ?? 0) + net(p));
  const settle = [...bySettle.entries()].sort(([a], [b]) => a.localeCompare(b));
  const cards = payments.filter((p) => p.kind === 'debito' || p.kind === 'credito').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const missing = cards.filter((p) => !p.cardBrand).length;
  const acqHasBrands = (useLiveQuery(() => db.feeSchedules.toArray(), []) ?? []).some(hasBrandRates);
  const saleNumbers = useLiveQuery(async () => {
    const ids = [...new Set(cards.map((p) => p.saleId).filter(Boolean))] as string[];
    const sales = await db.sales.bulkGet(ids);
    return new Map(sales.filter(Boolean).map((x) => [x!.id, x!.number]));
  }, [cards.map((p) => p.id).join(',')]) ?? new Map<string, number>();
  const changeBrand = (id: string, brand: CardBrand | '') =>
    setCardBrand(operator!.id, id, brand)
      .then(() => toast('success', 'Bandeira salva. Taxa e líquido recalculados.'))
      .catch(fail);
  const pct = (part: number, whole: number) => (whole ? `${((part / whole) * 100).toFixed(2).replace('.', ',')}%` : '—');

  return (
    <>
      <Card>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {(session ? [['sessao', 'Caixa atual']] : []).concat([['hoje', 'Hoje'], ['7d', 'Últimos 7 dias'], ['mes', 'Este mês'], ['custom', 'Período']]).map(([v, l]) => (
            <button key={v} className={cx('chip', period === v && 'active')} onClick={() => setPeriod(v as NetPeriod)}>{l}</button>
          ))}
          {period === 'custom' && (
            <>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 160 }} />
              <span className="small muted">até</span>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 160 }} />
            </>
          )}
        </div>
      </Card>
      <div className="grid cols-3 keep-2">
        <Stat label="Recebido (bruto)" value={formatBRL(tot.gross)} hint={`${payments.length} pagamento(s), todas as formas`} />
        <Stat label="Taxas das maquininhas" value={`− ${formatBRL(tot.fee)}`} tone={tot.fee ? 'warn' : undefined} hint={`${pct(tot.fee, tot.gross)} do bruto`} />
        <Stat label="Líquido (fica pra você)" value={formatBRL(tot.net)} tone="ok" icon={<Calculator size={18} />} hint="Bruto − taxas" />
      </div>
      <Card title="Por forma de pagamento e maquininha" sub="Taxas calculadas pelas tabelas cadastradas em Configurações → Maquininhas e taxas. Onde você informou o valor real recebido (Histórico → venda → Informar), vale o real.">
        {rows.length === 0 ? (
          <Empty title="Nenhum recebimento no período" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Forma</th>
                  <th>Maquininha / destino</th>
                  <th className="num">Qtd.</th>
                  <th className="num">Bruto</th>
                  <th className="num">Taxa</th>
                  <th className="num">%</th>
                  <th className="num">Líquido</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label + r.acquirer}>
                    <td className="strong">{r.label}</td>
                    <td className="small">{r.acquirer}{r.real > 0 && <> <Badge tone="ok">{r.real === r.count ? 'valor real' : `${r.real} real`}</Badge></>}</td>
                    <td className="num">{r.count}</td>
                    <td className="num">{formatBRL(r.gross)}</td>
                    <td className="num">{r.fee ? `− ${formatBRL(r.fee)}` : '—'}</td>
                    <td className="num small muted">{r.fee ? pct(r.fee, r.gross) : '—'}</td>
                    <td className="num strong">{formatBRL(r.net)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>Total</td>
                  <td className="num">{formatBRL(tot.gross)}</td>
                  <td className="num">{tot.fee ? `− ${formatBRL(tot.fee)}` : '—'}</td>
                  <td className="num">{pct(tot.fee, tot.gross)}</td>
                  <td className="num">{formatBRL(tot.net)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
      {cards.length > 0 && (
        <Card
          title="Pagamentos no cartão — bandeira"
          sub="Escolha a bandeira de cada pagamento (está no comprovante da maquininha). A taxa e o líquido são recalculados na hora, pela tabela da maquininha, e a alteração fica registrada."
          actions={missing > 0 ? <Badge tone="warn">{missing} sem bandeira</Badge> : <Badge tone="ok">todas informadas</Badge>}
        >
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Data/hora</th>
                  <th>Origem</th>
                  <th>Forma</th>
                  <th>Maquininha</th>
                  <th>Bandeira</th>
                  <th className="num">Bruto</th>
                  <th className="num">Taxa</th>
                  <th className="num">Líquido</th>
                </tr>
              </thead>
              <tbody>
                {cards.map((p) => (
                  <tr key={p.id}>
                    <td className="small">{fmtDateTime(p.createdAt)}</td>
                    <td className="small">{p.saleId ? `Venda nº ${saleNumbers.get(p.saleId) ?? '…'}` : 'Conta de cliente'}</td>
                    <td className="small">{p.methodName}{p.installments > 1 ? ` ${p.installments}x` : ''}</td>
                    <td className="small">{p.acquirerName || '—'}</td>
                    <td>
                      <select className="input" style={{ height: 34, minWidth: 140, borderColor: p.cardBrand ? undefined : 'var(--warn)' }} value={p.cardBrand ?? ''} onChange={(e) => changeBrand(p.id, e.target.value as CardBrand | '')} aria-label="Bandeira do cartão">
                        <option value="">Não informada</option>
                        {CARD_BRANDS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                      </select>
                    </td>
                    <td className="num">{formatBRL(p.amountCents)}</td>
                    <td className="num">{p.feeCents ? `− ${formatBRL(p.feeCents)}` : '—'}<div className="tiny muted">{formatBp(p.feeBp)}</div></td>
                    <td className="num strong">{formatBRL(net(p))}{p.actualNetCents != null && <div className="tiny muted">valor real</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!acqHasBrands && <p className="tiny muted mt">Atenção: nenhuma maquininha tem taxa por bandeira cadastrada ainda, então trocar a bandeira não muda a taxa. Cadastre em Configurações → Maquininhas e taxas → Nova tabela de taxas → "Taxa diferente por bandeira".</p>}
        </Card>
      )}
      {settle.length > 0 && (
        <Card title="Previsão de cair na conta" sub="Líquido de cartões/Pix por data prevista de recebimento (prazo da tabela da maquininha)">
          <dl className="kv">
            {settle.map(([d, v]) => (
              <Fragment key={d}><dt>{fmtDate(d)}{d <= today ? ' (já deve ter caído)' : ''}</dt><dd>{formatBRL(v)}</dd></Fragment>
            ))}
          </dl>
        </Card>
      )}
    </>
  );
}
