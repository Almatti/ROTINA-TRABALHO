// Contas de clientes: dois saldos SEPARADOS ("Cliente deve" e "Cliente tem em haver"),
// extrato com saldo atualizado, lançamentos, recebimentos parciais, compensação confirmada
// e envio de itens pendentes ao PDV.
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ArrowLeftRight, HandCoins, History, PiggyBank, Plus, Search, ShoppingCart, Trash2, UserPlus, Wallet, XCircle } from 'lucide-react';
import { db } from '../data/db';
import { HAVER_METHOD_ID, type AccountItem, type CardBrand, type Customer, type Receivable } from '../domain/types';
import { CARD_BRANDS } from '../domain/fees';
import { formatBRL, roundCents } from '../domain/money';
import { fmtDate, fmtDateTime, localDay } from '../domain/dates';
import { useApp } from '../app/context';
import { searchCatalog, useCatalog, useCustomerBalances, useLookups } from '../app/hooks';
import { cancelFiado, saveCustomer } from '../services/fiado';
import { addCredit, buildDraftFromAccount, buildStatement, launchToAccount, receiveAccountItems, STATEMENT_KIND_LABEL } from '../services/accounts';
import { CURRENT, saveDraft } from '../services/drafts';
import { useDelete } from '../app/useDelete';
import { clearCustomerAccount, deleteCredit, deleteCustomer, deleteReceivable } from '../services/deletions';
import { Alert, Badge, Button, Card, Empty, Field, Initials, Input, Modal, MoneyInput, NumberInput, Select, Stat, Tabs } from '../ui/kit';

const originOf = (r: Receivable) => (r.origin === 'lancamento' ? 'lancamento' : 'venda');

export function FiadoPage() {
  const { routeParam } = useApp();
  return routeParam ? <CustomerAccount customerId={routeParam} /> : <AccountsList />;
}

// ---------------------------------------------------------------------------
// Lista de clientes com os dois saldos
// ---------------------------------------------------------------------------
function AccountsList() {
  const { go } = useApp();
  const { customers } = useLookups();
  const data = useLiveQuery(async () => {
    const [recs, credits] = await Promise.all([db.receivables.where('status').equals('aberto').toArray(), db.credits.toArray()]);
    return { recs, credits };
  }, []);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'saldo' | 'todos'>('saldo');
  const [editC, setEditC] = useState<Partial<Customer> | null>(null);
  const today = localDay();

  const rows = useMemo(() => {
    const deve = new Map<string, number>();
    const late = new Map<string, number>();
    const pend = new Map<string, number>();
    for (const r of data?.recs ?? []) {
      deve.set(r.customerId, (deve.get(r.customerId) ?? 0) + r.balanceCents);
      pend.set(r.customerId, (pend.get(r.customerId) ?? 0) + 1);
      if (r.dueDate && r.dueDate < today) late.set(r.customerId, (late.get(r.customerId) ?? 0) + r.balanceCents);
    }
    const haver = new Map<string, number>();
    for (const c of data?.credits ?? []) haver.set(c.customerId, (haver.get(c.customerId) ?? 0) + c.amountCents);
    return customers.map((c) => ({ c, deve: deve.get(c.id) ?? 0, haver: haver.get(c.id) ?? 0, late: late.get(c.id) ?? 0, pend: pend.get(c.id) ?? 0 }));
  }, [customers, data, today]);

  const totalDeve = rows.reduce((a, r) => a + r.deve, 0);
  const totalHaver = rows.reduce((a, r) => a + r.haver, 0);
  const totalLate = rows.reduce((a, r) => a + r.late, 0);
  const shown = rows
    .filter((r) => tab === 'todos' || r.deve > 0 || r.haver > 0)
    .filter((r) => !q || r.c.name.toLowerCase().includes(q.toLowerCase()) || r.c.phone.includes(q));

  return (
    <>
      <div className="grid cols-4 keep-2">
        <Stat label="Clientes devem" value={formatBRL(totalDeve)} icon={<HandCoins size={18} />} hint={`${rows.filter((r) => r.deve > 0).length} cliente(s)`} />
        <Stat label="Clientes têm em haver" value={formatBRL(totalHaver)} icon={<PiggyBank size={18} />} tone={totalHaver ? 'ok' : undefined} hint={`${rows.filter((r) => r.haver > 0).length} cliente(s)`} />
        <Stat label="Vencido" value={formatBRL(totalLate)} tone={totalLate ? 'danger' : undefined} hint={totalLate ? 'Previsão de pagamento passou' : 'Nada vencido'} />
        <Stat label="Clientes" value={customers.length} />
      </div>
      <Card>
        <div className="row" style={{ marginBottom: 14 }}>
          <Tabs value={tab} onChange={setTab} items={[{ value: 'saldo', label: 'Com saldo' }, { value: 'todos', label: 'Todos os clientes' }]} />
          <div className="input-icon grow" style={{ minWidth: 200 }}>
            <Search size={18} />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente por nome ou telefone" />
          </div>
          <Button variant="soft" onClick={() => setEditC({ name: '' })}>
            <UserPlus size={16} /> Novo cliente
          </Button>
        </div>
        {shown.length === 0 ? (
          <Empty icon={<Wallet size={26} />} title={tab === 'saldo' ? 'Nenhum cliente com saldo' : 'Nenhum cliente'}>
            {tab === 'saldo' && 'Veja "Todos os clientes" para abrir uma conta e lançar valores ou haver.'}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Cliente</th><th>Telefone</th><th className="num">Cliente deve</th><th className="num">Tem em haver</th><th className="num">Pendências</th><th></th></tr>
              </thead>
              <tbody>
                {shown.map(({ c, deve, haver, late, pend }) => (
                  <tr key={c.id} className="clickable" onClick={() => go('fiado', c.id)}>
                    <td>
                      <div className="row nowrap" style={{ gap: 10 }}>
                        <Initials name={c.name} sm />
                        <span className="strong small">{c.name}</span>
                      </div>
                    </td>
                    <td className="small">{c.phone || '—'}</td>
                    <td className="num">
                      <span className={deve ? 'strong text-danger' : 'muted'}>{formatBRL(deve)}</span>
                      {late > 0 && <div className="tiny text-danger">{formatBRL(late)} vencido</div>}
                    </td>
                    <td className="num"><span className={haver ? 'strong text-ok' : 'muted'}>{formatBRL(haver)}</span></td>
                    <td className="num">{pend || '—'}</td>
                    <td><Button size="sm" variant="ghost">Abrir conta</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editC && <CustomerModal c={editC} onClose={() => setEditC(null)} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Conta de um cliente
// ---------------------------------------------------------------------------
function CustomerAccount({ customerId }: { customerId: string }) {
  const { go, operator, operators, fail, toast, isAdmin } = useApp();
  const del = useDelete();
  const customer = useLiveQuery(() => db.customers.get(customerId), [customerId]);
  const data = useLiveQuery(async () => {
    const recs = await db.receivables.where('customerId').equals(customerId).toArray();
    const [events, credits] = await Promise.all([db.receivableEvents.where('receivableId').anyOf(recs.map((r) => r.id)).toArray(), db.credits.where('customerId').equals(customerId).toArray()]);
    return { recs, events, credits };
  }, [customerId]);
  const { deveCents, haverCents } = useCustomerBalances(customerId);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<null | 'receber' | 'compensar' | 'lancar' | 'credito' | 'editar'>(null);
  const [hist, setHist] = useState<Receivable | null>(null);
  const [tab, setTab] = useState<'pendentes' | 'extrato' | 'encerrados'>('pendentes');
  const today = localDay();

  if (customer === undefined && data === undefined) return null;
  if (!customer) {
    return (
      <Card>
        <Empty icon={<Wallet size={26} />} title="Cliente não encontrado">
          <Button onClick={() => go('fiado')}>Voltar para as contas</Button>
        </Empty>
      </Card>
    );
  }
  const recs = (data?.recs ?? []).slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const open = recs.filter((r) => r.status === 'aberto');
  const closed = recs.filter((r) => r.status !== 'aberto').reverse();
  const statement = buildStatement(recs, data?.events ?? [], data?.credits ?? []).reverse();
  const selected = open.filter((r) => sel.has(r.id));
  const selTotal = selected.reduce((a, r) => a + r.balanceCents, 0);
  const selKinds = new Set(selected.map(originOf));
  const opName = (id: string) => operators.find((o) => o.id === id)?.name ?? '—';
  const toggle = (id: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  const sendToPdv = async () => {
    try {
      const current = await db.drafts.get(CURRENT);
      if (current && (current.items.length || current.payments.length || current.fiado || current.receivables?.length)) {
        toast('warn', 'Há uma venda em andamento no PDV. Conclua, suspenda ou limpe o carrinho antes de enviar a conta.');
        return;
      }
      const d = await buildDraftFromAccount(operator!.id, customerId, selected.map((r) => r.id));
      await saveDraft(d);
      toast('info', d.mode === 'recebimento' ? 'Itens enviados ao PDV para receber (liquida as vendas originais).' : 'Itens enviados ao PDV como nova venda.');
      go('pdv');
    } catch (e) {
      fail(e);
    }
  };

  return (
    <>
      <div className="row between">
        <div className="row nowrap" style={{ gap: 12 }}>
          <Button variant="ghost" icon onClick={() => go('fiado')} aria-label="Voltar"><ArrowLeft size={18} /></Button>
          <Initials name={customer.name} />
          <div>
            <div className="strong" style={{ fontSize: 20 }}>{customer.name}</div>
            <div className="small muted">{[customer.phone, customer.document].filter(Boolean).join(' · ') || 'Sem telefone/documento'}</div>
          </div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {isAdmin && <Button variant="ghost" onClick={() => del({ title: 'Zerar conta', message: `Todas as pendências, lançamentos e o haver de ${customer.name} serão apagados (pagamentos ligados a eles saem do caixa; produtos lançados na conta voltam ao estoque). O cadastro do cliente fica.`, run: (op, reason) => clearCustomerAccount(op, customerId, reason), done: 'Conta zerada.' })}><XCircle size={16} /> Zerar conta</Button>}
          {isAdmin && <Button variant="ghost" onClick={async () => { if (await del({ title: 'Excluir cliente', message: `${customer.name} e toda a conta (pendências, lançamentos e haver) serão apagados. As vendas antigas continuam no histórico, sem o nome do cliente.`, run: (op, reason) => deleteCustomer(op, customerId, reason), done: 'Cliente excluído.' })) go('fiado'); }}><Trash2 size={16} /> Excluir cliente</Button>}
          <Button variant="ghost" onClick={() => setModal('editar')}>Editar cadastro</Button>
          <Button variant="soft" onClick={() => setModal('credito')}><PiggyBank size={16} /> Adicionar haver</Button>
          <Button variant="primary" onClick={() => setModal('lancar')}><Plus size={16} /> Lançar na conta</Button>
        </div>
      </div>

      <div className="grid cols-3 keep-2">
        <div className="card balance-card balance-debt">
          <div className="small muted">Cliente deve</div>
          <div className="balance-value">{formatBRL(deveCents)}</div>
          <div className="tiny muted">{open.length} pendência(s) em aberto</div>
        </div>
        <div className="card balance-card balance-haver">
          <div className="small muted">Cliente tem em haver</div>
          <div className="balance-value">{formatBRL(haverCents)}</div>
          <div className="tiny muted">Crédito para compras futuras</div>
        </div>
        <div className="card balance-card">
          <div className="small muted">Os saldos não se compensam sozinhos</div>
          <div className="tiny muted" style={{ marginTop: 6 }}>
            Para abater a dívida com o haver, selecione os itens e use <strong>Compensar com haver</strong>. Toda compensação pede confirmação e fica no extrato.
          </div>
        </div>
      </div>

      <Card>
        <div className="row" style={{ marginBottom: 14 }}>
          <Tabs value={tab} onChange={setTab} items={[
            { value: 'pendentes', label: `Pendentes (${open.length})` },
            { value: 'extrato', label: 'Extrato' },
            { value: 'encerrados', label: 'Encerrados' },
          ]} />
        </div>

        {tab === 'pendentes' && (
          open.length === 0 ? <Empty icon={<HandCoins size={26} />} title="Nada pendente nesta conta" /> : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: 36 }}>
                        <input type="checkbox" aria-label="Selecionar todos" checked={selected.length === open.length} onChange={(e) => setSel(e.target.checked ? new Set(open.map((r) => r.id)) : new Set())} />
                      </th>
                      <th>Item</th><th>Origem</th><th>Data</th><th>Previsão</th><th className="num">Original</th><th className="num">Saldo</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {open.map((r) => {
                      const late = r.dueDate && r.dueDate < today;
                      return (
                        <tr key={r.id} className={sel.has(r.id) ? 'selected' : ''}>
                          <td><input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Selecionar ${r.description}`} /></td>
                          <td className="small">
                            <span className="strong">{r.description}</span>
                            {r.item?.kind === 'avulso' && <> <Badge tone="neutral">avulso</Badge></>}
                            {r.notes && <div className="tiny muted">{r.notes}</div>}
                          </td>
                          <td className="small">
                            {originOf(r) === 'venda' ? <Badge tone="solid">Venda nº {r.saleNumber}</Badge> : <Badge tone="warn">Sem venda</Badge>}
                          </td>
                          <td className="small">{fmtDateTime(r.createdAt)}<div className="tiny muted">{opName(r.operatorId)}</div></td>
                          <td className="small">{r.dueDate ? <span className={late ? 'text-danger strong' : ''}>{fmtDate(r.dueDate)}{late ? ' · vencido' : ''}</span> : '—'}</td>
                          <td className="num">{formatBRL(r.originalCents)}</td>
                          <td className="num strong">{formatBRL(r.balanceCents)}</td>
                          <td className="nowrap">
                            <Button size="sm" variant="ghost" icon onClick={() => setHist(r)} aria-label="Histórico do item"><History size={15} /></Button>
                            {isAdmin && originOf(r) !== 'venda' && <Button size="sm" variant="ghost" icon aria-label="Excluir lançamento" onClick={() => del({ title: 'Excluir lançamento', message: `"${r.description}" sai da conta. Pagamentos já recebidos por ele saem do caixa e, se for produto, a quantidade volta ao estoque.`, run: (op, reason) => deleteReceivable(op, r.id, reason), done: 'Lançamento excluído.' })}><Trash2 size={15} /></Button>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="account-actions">
                <div className="small">
                  {selected.length ? <><strong>{selected.length}</strong> selecionado(s) · <strong className="num">{formatBRL(selTotal)}</strong></> : <span className="muted">Selecione itens para receber, compensar ou enviar ao PDV.</span>}
                  {selKinds.size > 1 && <div className="tiny text-danger">Vendas a prazo e lançamentos sem venda precisam ser enviados ao PDV separadamente.</div>}
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <Button variant="soft" disabled={!selected.length || haverCents <= 0} onClick={() => setModal('compensar')} title={haverCents <= 0 ? 'Cliente sem haver' : undefined}>
                    <ArrowLeftRight size={16} /> Compensar com haver
                  </Button>
                  <Button variant="soft" disabled={!selected.length} onClick={() => setModal('receber')}><HandCoins size={16} /> Receber</Button>
                  <Button variant="primary" disabled={!selected.length || selKinds.size > 1} onClick={sendToPdv}><ShoppingCart size={16} /> Enviar ao PDV</Button>
                </div>
              </div>
              <div className="tiny muted" style={{ marginTop: 8 }}>
                <strong>Enviar ao PDV:</strong> itens de uma venda a prazo são <em>recebidos</em> no PDV e liquidam a venda original (sem nova venda, sem duplicar receita e sem baixar estoque de novo).
                Lançamentos sem venda viram uma <em>venda nova</em>; o estoque já baixado no lançamento não é baixado outra vez.
              </div>
            </>
          )
        )}

        {tab === 'extrato' && (
          statement.length === 0 ? <Empty icon={<History size={26} />} title="Sem movimentos" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Data e hora</th><th>Movimento</th><th>Origem</th><th>Operador</th><th className="num">Valor</th><th className="num">Deve</th><th className="num">Haver</th><th></th></tr>
                </thead>
                <tbody>
                  {statement.map((s, i) => {
                    const delta = s.debtDelta || s.haverDelta;
                    return (
                      <tr key={i}>
                        <td className="small nowrap">{fmtDateTime(s.at)}</td>
                        <td className="small"><span className="strong">{STATEMENT_KIND_LABEL[s.kind]}</span><div className="tiny muted">{s.label}</div></td>
                        <td className="small">{s.origin}</td>
                        <td className="small">{opName(s.operatorId)}</td>
                        <td className={`num ${delta < 0 ? 'text-ok' : ''}`}>
                          {s.debtDelta ? (s.debtDelta > 0 ? '+' : '−') + formatBRL(Math.abs(s.debtDelta)) : ''}
                          {s.haverDelta ? (s.haverDelta > 0 ? '+' : '−') + formatBRL(Math.abs(s.haverDelta)) : ''}
                          <div className="tiny muted">{s.debtDelta ? 'na dívida' : 'no haver'}</div>
                        </td>
                        <td className="num strong">{formatBRL(s.debtAfter)}</td>
                        <td className="num strong">{formatBRL(s.haverAfter)}</td>
                        <td>{isAdmin && s.creditId && s.kind === 'credito' && <Button size="sm" variant="ghost" icon aria-label="Excluir crédito" onClick={() => del({ title: 'Excluir crédito (haver)', message: `O crédito de ${formatBRL(s.haverDelta)} sai do haver do cliente. Se foi pago, o valor sai do caixa.`, run: (op, reason) => deleteCredit(op, s.creditId!, reason), done: 'Crédito excluído.' })}><Trash2 size={15} /></Button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'encerrados' && (
          closed.length === 0 ? <Empty icon={<History size={26} />} title="Nenhum item encerrado" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Item</th><th>Origem</th><th>Data</th><th className="num">Valor</th><th>Situação</th><th></th></tr></thead>
                <tbody>
                  {closed.map((r) => (
                    <tr key={r.id}>
                      <td className="small strong">{r.description}</td>
                      <td className="small">{originOf(r) === 'venda' ? `Venda nº ${r.saleNumber}` : 'Lançamento sem venda'}</td>
                      <td className="small">{fmtDateTime(r.createdAt)}</td>
                      <td className="num">{formatBRL(r.originalCents)}</td>
                      <td><Badge tone={r.status === 'quitado' ? 'ok' : r.status === 'convertido' ? 'solid' : 'neutral'}>{r.status === 'convertido' ? 'convertido em venda' : r.status}</Badge></td>
                      <td><Button size="sm" variant="ghost" icon onClick={() => setHist(r)} aria-label="Histórico do item"><History size={15} /></Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </Card>

      {(modal === 'receber' || modal === 'compensar') && (
        <ReceiveModal
          customer={customer}
          recs={selected}
          haverCents={haverCents}
          deveCents={deveCents}
          compensate={modal === 'compensar'}
          onClose={(done) => { setModal(null); if (done) setSel(new Set()); }}
        />
      )}
      {modal === 'lancar' && <LaunchModal customer={customer} onClose={() => setModal(null)} />}
      {modal === 'credito' && <CreditModal customer={customer} haverCents={haverCents} onClose={() => setModal(null)} />}
      {modal === 'editar' && <CustomerModal c={customer} onClose={() => setModal(null)} />}
      {hist && <HistoryModal rec={hist} customer={customer.name} onClose={() => setHist(null)} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Receber / compensar com haver
// ---------------------------------------------------------------------------
function ReceiveModal({ customer, recs, haverCents, deveCents, compensate, onClose }: {
  customer: Customer; recs: Receivable[]; haverCents: number; deveCents: number; compensate: boolean; onClose: (done: boolean) => void;
}) {
  const { operator, session, toast, fail, go } = useApp();
  const { methods, acquirers } = useLookups();
  const active = methods.filter((m) => m.active);
  const due = recs.reduce((a, r) => a + r.balanceCents, 0);
  const [amount, setAmount] = useState(compensate ? Math.min(due, haverCents) : due);
  const [pickedMethod, setMethodId] = useState('');
  // As formas carregam de forma assíncrona: sem escolha explícita, usa a primeira ativa.
  const methodId = pickedMethod || active[0]?.id || '';
  const [acq, setAcq] = useState('');
  const [inst, setInst] = useState(1);
  const [brand, setBrand] = useState<CardBrand | ''>('');
  const [tendered, setTendered] = useState(0);
  const [notes, setNotes] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const m = active.find((x) => x.id === methodId);
  const tooMuch = amount > due || (compensate && amount > haverCents);
  const blocked = (!compensate && !session) || amount <= 0 || tooMuch || (compensate && !agree);

  return (
    <Modal title={compensate ? `Compensar com haver – ${customer.name}` : `Receber da conta – ${customer.name}`} icon={compensate ? <ArrowLeftRight size={18} /> : <HandCoins size={18} />} onClose={() => onClose(false)} footer={
      <>
        <Button variant="ghost" onClick={() => onClose(false)}>Cancelar</Button>
        <Button variant="primary" loading={busy} disabled={blocked} onClick={async () => {
          setBusy(true);
          try {
            const res = await receiveAccountItems(operator!.id, recs.map((r) => r.id), compensate
              ? { amountCents: amount, methodId: HAVER_METHOD_ID, acquirerId: '', installments: 1, tenderedCents: 0, notes }
              : { amountCents: amount, methodId, acquirerId: m?.usesAcquirer ? acq : '', installments: inst, cardBrand: brand, tenderedCents: m?.physicalCash ? tendered : 0, notes });
            toast('success', compensate ? `Compensado ${formatBRL(amount)} do haver em ${res.count} item(ns).` : `Recebido ${formatBRL(amount)} em ${res.count} item(ns).${res.changeCents ? ` Troco: ${formatBRL(res.changeCents)}.` : ''}`);
            onClose(true);
          } catch (e) {
            fail(e);
          } finally {
            setBusy(false);
          }
        }}>{compensate ? 'Confirmar compensação' : 'Registrar recebimento'}</Button>
      </>
    }>
      <div className="stack">
        {!compensate && !session && <Alert tone="danger"><div className="row between">Abra o caixa para registrar o recebimento. <Button size="sm" onClick={() => go('caixa')}>Ir para o caixa</Button></div></Alert>}
        <div className="card flat tight">
          {recs.map((r) => (
            <div key={r.id} className="row between small"><span>{r.description}</span><span className="num">{formatBRL(r.balanceCents)}</span></div>
          ))}
          <div className="row between strong" style={{ marginTop: 6 }}><span>Total selecionado</span><span className="num">{formatBRL(due)}</span></div>
        </div>
        <Field label={compensate ? 'Valor a compensar' : 'Valor recebido agora'} hint={amount < due && amount > 0 ? 'Pagamento parcial: abate do item mais antigo para o mais novo.' : undefined} error={amount > due ? 'Maior que o total selecionado' : compensate && amount > haverCents ? 'Maior que o haver disponível' : null}>
          <MoneyInput lg value={amount} onChange={(v) => { setAmount(v); setAgree(false); }} autoFocus />
        </Field>
        {compensate ? (
          <>
            <dl className="kv card flat tight">
              <dt>Cliente deve (antes)</dt><dd className="num">{formatBRL(deveCents)}</dd>
              <dt>Haver disponível (antes)</dt><dd className="num">{formatBRL(haverCents)}</dd>
              <dt>Haver usado</dt><dd className="num strong">− {formatBRL(Math.min(amount, haverCents))}</dd>
              <dt>Cliente deve (depois)</dt><dd className="num strong">{formatBRL(Math.max(0, deveCents - amount))}</dd>
              <dt>Haver restante</dt><dd className="num strong">{formatBRL(Math.max(0, haverCents - amount))}</dd>
            </dl>
            <label className="row nowrap small" style={{ gap: 8 }}>
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              Confirmo que o cliente autorizou abater {formatBRL(amount)} do haver na dívida. Não entra dinheiro no caixa.
            </label>
          </>
        ) : (
          <div className="grid cols-2">
            <Field label="Forma de pagamento">
              <Select value={methodId} onChange={setMethodId}>
                {active.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select>
            </Field>
            {m?.physicalCash && <Field label="Dinheiro entregue" hint={tendered > amount ? `Troco: ${formatBRL(tendered - amount)}` : undefined}><MoneyInput value={tendered} onChange={setTendered} /></Field>}
            {m?.usesAcquirer && (
              <Field label="Maquininha / conta">
                <Select value={acq} onChange={setAcq}>
                  <option value="">—</option>
                  {acquirers.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </Select>
              </Field>
            )}
            {(m?.kind === 'debito' || m?.kind === 'credito') && m.usesAcquirer && (
              <Field label="Bandeira do cartão">
                <Select value={brand} onChange={(v) => setBrand(v as CardBrand | '')}>
                  <option value="">Não informada (taxa padrão)</option>
                  {CARD_BRANDS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                </Select>
              </Field>
            )}
            {m?.allowsInstallments && (
              <Field label="Parcelas">
                <Select value={String(inst)} onChange={(v) => setInst(Number(v))}>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x`}</option>)}
                </Select>
              </Field>
            )}
          </div>
        )}
        {!compensate && haverCents > 0 && <Alert tone="info">Este cliente tem {formatBRL(haverCents)} em haver. Para usar o haver, feche e escolha <strong>Compensar com haver</strong>.</Alert>}
        <Field label="Observação"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Lançar produtos ou valores avulsos na conta
// ---------------------------------------------------------------------------
function LaunchModal({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { operator, settings, toast, fail, requestAdmin } = useApp();
  const { list } = useCatalog();
  const [items, setItems] = useState<AccountItem[]>([]);
  const [q, setQ] = useState('');
  const [avDesc, setAvDesc] = useState('');
  const [avPrice, setAvPrice] = useState(0);
  const [avQty, setAvQty] = useState(1);
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = q.trim() ? searchCatalog(list, q).slice(0, 6) : [];
  const total = items.reduce((a, i) => a + roundCents(i.unitPriceCents * i.qty), 0);
  const set = (idx: number, patch: Partial<AccountItem>) => setItems((xs) => xs.map((x, i) => (i === idx ? { ...x, ...patch } : x)));

  return (
    <Modal size="wide" title={`Lançar na conta – ${customer.name}`} icon={<Plus size={18} />} onClose={onClose} footer={
      <>
        <span className="grow small">Total: <strong className="num">{formatBRL(total)}</strong></span>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="primary" loading={busy} disabled={!items.length} onClick={async () => {
          let authorizedBy = '';
          if (settings.fiadoRequiresAdmin) {
            const adm = await requestAdmin(`Lançar ${formatBRL(total)} na conta de ${customer.name}`);
            if (!adm) return;
            authorizedBy = adm;
          }
          setBusy(true);
          try {
            await launchToAccount(operator!.id, { customerId: customer.id, items, dueDate, notes, authorizedBy });
            toast('success', `${items.length} item(ns) lançado(s) na conta.`);
            onClose();
          } catch (e) {
            fail(e);
          } finally {
            setBusy(false);
          }
        }}>Lançar {formatBRL(total)}</Button>
      </>
    }>
      <div className="stack">
        <Alert tone="info">
          Lançar na conta <strong>não registra venda</strong>. A venda é registrada quando os itens forem enviados ao PDV.
          Produtos do catálogo saem do estoque agora (a mercadoria saiu da loja) e não saem de novo na conversão.
        </Alert>
        <div className="grid cols-2">
          <div className="stack" style={{ gap: 8 }}>
            <div className="strong small">Produto do catálogo</div>
            <div className="input-icon">
              <Search size={18} />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, código ou código de barras" />
            </div>
            {matches.map((e) => (
              <button key={e.sku.id} type="button" className="list-item clickable" onClick={() => {
                setItems((xs) => [...xs, { kind: 'sku', skuId: e.sku.id, description: e.label, qty: 1, unitPriceCents: e.sku.priceCents, totalCents: e.sku.priceCents }]);
                setQ('');
              }}>
                <span className="grow small">{e.label}</span>
                <span className="num small">{formatBRL(e.sku.priceCents)}</span>
              </button>
            ))}
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <div className="strong small">Valor avulso</div>
            <Input value={avDesc} onChange={(e) => setAvDesc(e.target.value)} placeholder="Descrição (ex.: conserto, encomenda)" />
            <div className="row nowrap" style={{ gap: 8 }}>
              <div className="grow"><MoneyInput value={avPrice} onChange={setAvPrice} placeholder="Valor" /></div>
              <NumberInput value={avQty} onChange={setAvQty} min={1} decimals={3} style={{ width: 90 }} aria-label="Quantidade" />
              <Button variant="soft" disabled={!avDesc.trim() || avPrice <= 0 || avQty <= 0} onClick={() => {
                setItems((xs) => [...xs, { kind: 'avulso', skuId: '', description: avDesc.trim(), qty: avQty, unitPriceCents: avPrice, totalCents: roundCents(avPrice * avQty) }]);
                setAvDesc('');
                setAvPrice(0);
                setAvQty(1);
              }}><Plus size={15} /> Adicionar</Button>
            </div>
          </div>
        </div>
        {items.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Item</th><th style={{ width: 110 }}>Qtd.</th><th style={{ width: 150 }}>Valor unit.</th><th className="num">Subtotal</th><th></th></tr></thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx}>
                    <td className="small">{it.description} {it.kind === 'avulso' && <Badge tone="neutral">avulso</Badge>}</td>
                    <td><NumberInput value={it.qty} onChange={(v) => set(idx, { qty: v })} min={0.001} decimals={3} /></td>
                    <td><MoneyInput value={it.unitPriceCents} onChange={(v) => set(idx, { unitPriceCents: v })} /></td>
                    <td className="num strong">{formatBRL(roundCents(it.unitPriceCents * it.qty))}</td>
                    <td><Button size="sm" variant="ghost" icon onClick={() => setItems((xs) => xs.filter((_, i) => i !== idx))} aria-label="Remover"><Trash2 size={15} /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="grid cols-2">
          <Field label="Previsão de pagamento (opcional)"><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
          <Field label="Observação"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Adicionar haver (pagamento antecipado ou crédito concedido)
// ---------------------------------------------------------------------------
function CreditModal({ customer, haverCents, onClose }: { customer: Customer; haverCents: number; onClose: () => void }) {
  const { operator, session, toast, fail, go, requestAdmin } = useApp();
  const { methods, acquirers } = useLookups();
  const active = methods.filter((m) => m.active);
  const [mode, setMode] = useState<'pago' | 'concedido'>('pago');
  const [amount, setAmount] = useState(0);
  const [pickedMethod, setMethodId] = useState('');
  // As formas carregam de forma assíncrona: sem escolha explícita, usa a primeira ativa.
  const methodId = pickedMethod || active[0]?.id || '';
  const [acq, setAcq] = useState('');
  const [inst, setInst] = useState(1);
  const [brand, setBrand] = useState<CardBrand | ''>('');
  const [tendered, setTendered] = useState(0);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const m = active.find((x) => x.id === methodId);
  const blocked = amount <= 0 || (mode === 'pago' && !session) || (mode === 'concedido' && !notes.trim());

  return (
    <Modal title={`Adicionar haver – ${customer.name}`} icon={<PiggyBank size={18} />} onClose={onClose} footer={
      <>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="primary" loading={busy} disabled={blocked} onClick={async () => {
          let authorizedBy = '';
          if (mode === 'concedido') {
            const adm = await requestAdmin(`Conceder ${formatBRL(amount)} de haver para ${customer.name}`);
            if (!adm) return;
            authorizedBy = adm;
          }
          setBusy(true);
          try {
            await addCredit(operator!.id, {
              customerId: customer.id,
              amountCents: amount,
              methodId: mode === 'pago' ? methodId : '',
              acquirerId: mode === 'pago' && m?.usesAcquirer ? acq : '',
              installments: inst,
              cardBrand: brand,
              tenderedCents: mode === 'pago' && m?.physicalCash ? tendered : 0,
              notes,
              authorizedBy,
            });
            toast('success', `Haver de ${formatBRL(amount)} adicionado.`);
            onClose();
          } catch (e) {
            fail(e);
          } finally {
            setBusy(false);
          }
        }}>Adicionar {formatBRL(amount)}</Button>
      </>
    }>
      <div className="stack">
        <Tabs value={mode} onChange={setMode} items={[{ value: 'pago', label: 'Cliente pagou adiantado' }, { value: 'concedido', label: 'Crédito concedido (admin)' }]} />
        {mode === 'pago' && !session && <Alert tone="danger"><div className="row between">Abra o caixa para receber o pagamento. <Button size="sm" onClick={() => go('caixa')}>Ir para o caixa</Button></div></Alert>}
        <div className="row between card flat tight"><span>Haver atual</span><span className="num strong">{formatBRL(haverCents)}</span></div>
        <Field label="Valor do haver"><MoneyInput lg value={amount} onChange={setAmount} autoFocus /></Field>
        {mode === 'pago' ? (
          <div className="grid cols-2">
            <Field label="Forma de pagamento">
              <Select value={methodId} onChange={setMethodId}>
                {active.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select>
            </Field>
            {m?.physicalCash && <Field label="Dinheiro entregue" hint={tendered > amount ? `Troco: ${formatBRL(tendered - amount)}` : undefined}><MoneyInput value={tendered} onChange={setTendered} /></Field>}
            {m?.usesAcquirer && (
              <Field label="Maquininha / conta">
                <Select value={acq} onChange={setAcq}>
                  <option value="">—</option>
                  {acquirers.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </Select>
              </Field>
            )}
            {(m?.kind === 'debito' || m?.kind === 'credito') && m.usesAcquirer && (
              <Field label="Bandeira do cartão">
                <Select value={brand} onChange={(v) => setBrand(v as CardBrand | '')}>
                  <option value="">Não informada (taxa padrão)</option>
                  {CARD_BRANDS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                </Select>
              </Field>
            )}
            {m?.allowsInstallments && (
              <Field label="Parcelas">
                <Select value={String(inst)} onChange={(v) => setInst(Number(v))}>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x`}</option>)}
                </Select>
              </Field>
            )}
          </div>
        ) : (
          <Alert tone="warn">Crédito sem pagamento (ex.: troca, cortesia) precisa de autorização de administrador e de um motivo.</Alert>
        )}
        <Field label={mode === 'concedido' ? 'Motivo (obrigatório)' : 'Observação'}><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Histórico de um item e cadastro de cliente
// ---------------------------------------------------------------------------
const EVENT_LABEL: Record<string, string> = {
  abertura: 'Lançado',
  baixa: 'Pagamento',
  cancelamento: 'Cancelado',
  conversao: 'Convertido em venda',
  liquidacao_pdv: 'Recebido no PDV',
};

function HistoryModal({ rec, customer, onClose }: { rec: Receivable; customer: string; onClose: () => void }) {
  const { operators, isAdmin, operator, toast, fail, confirm } = useApp();
  const events = useLiveQuery(() => db.receivableEvents.where('receivableId').equals(rec.id).sortBy('at'), [rec.id]) ?? [];
  const live = useLiveQuery(() => db.receivables.get(rec.id), [rec.id]) ?? rec;
  return (
    <Modal title={`Histórico – ${customer}`} onClose={onClose} footer={
      live.status === 'aberto' && isAdmin ? (
        <Button variant="danger" onClick={async () => {
          const r = await confirm({ title: 'Cancelar valor devido', message: `Cancelar o saldo de ${formatBRL(live.balanceCents)}? O valor deixa de ser cobrado e fica registrado como perdão/cancelamento.${live.origin === 'lancamento' && live.stockMoved ? ' O produto volta ao estoque.' : ''}`, requireReason: true, danger: true, confirmLabel: 'Cancelar valor' });
          if (!r) return;
          try {
            await cancelFiado(operator!.id, rec.id, r.reason);
            toast('success', 'Valor cancelado.');
          } catch (e) {
            fail(e);
          }
        }}><XCircle size={16} /> Cancelar (admin)</Button>
      ) : undefined
    }>
      <div className="stack">
        <dl className="kv card flat tight">
          <dt>Item</dt><dd>{live.description}</dd>
          <dt>Origem</dt><dd>{originOf(live) === 'venda' ? `Venda a prazo nº ${live.saleNumber}` : 'Lançamento na conta (sem venda)'}</dd>
          <dt>Valor original</dt><dd>{formatBRL(live.originalCents)}</dd>
          <dt>Saldo</dt><dd>{formatBRL(live.balanceCents)}</dd>
          <dt>Situação</dt><dd>{live.status}</dd>
          {live.authorizedBy && <><dt>Autorizado por</dt><dd>{operators.find((o) => o.id === live.authorizedBy)?.name}</dd></>}
        </dl>
        {events.map((e) => (
          <div key={e.id} className="list-item">
            <Badge tone={e.type === 'baixa' ? 'ok' : e.type === 'abertura' ? 'warn' : 'neutral'}>{EVENT_LABEL[e.type] ?? e.type}</Badge>
            <div className="grow small">{fmtDateTime(e.at)} · {operators.find((o) => o.id === e.operatorId)?.name}{e.notes && <div className="tiny muted">{e.notes}</div>}</div>
            <span className="num strong">{formatBRL(e.amountCents)}</span>
          </div>
        ))}
      </div>
    </Modal>
  );
}

function CustomerModal({ c, onClose }: { c: Partial<Customer>; onClose: () => void }) {
  const { operator, toast, fail } = useApp();
  const [f, setF] = useState(c);
  return (
    <Modal title={c.id ? 'Editar cliente' : 'Novo cliente'} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={async () => {
      try {
        await saveCustomer(operator!.id, { ...f, name: f.name ?? '' });
        toast('success', 'Cliente salvo.');
        onClose();
      } catch (e) {
        fail(e);
      }
    }}>Salvar</Button></>}>
      <div className="stack">
        <Field label="Nome"><Input value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <div className="grid cols-2">
          <Field label="Telefone"><Input value={f.phone ?? ''} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" /></Field>
          <Field label="CPF/CNPJ (opcional)"><Input value={f.document ?? ''} onChange={(e) => setF({ ...f, document: e.target.value })} /></Field>
        </div>
        <Field label="Observações"><Input value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
