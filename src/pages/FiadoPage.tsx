// Fiado e clientes: saldos, baixas parciais, quitação, cancelamento e histórico.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { HandCoins, History, Search, UserPlus, XCircle } from 'lucide-react';
import { db } from '../data/db';
import type { Customer, Receivable } from '../domain/types';
import { formatBRL } from '../domain/money';
import { fmtDate, fmtDateTime, localDay } from '../domain/dates';
import { useApp } from '../app/context';
import { useLookups } from '../app/hooks';
import { cancelFiado, receiveFiado, saveCustomer } from '../services/fiado';
import { Alert, Badge, Button, Card, Empty, Field, Input, Modal, MoneyInput, Select, Stat, Tabs } from '../ui/kit';

export function FiadoPage() {
  const { operators } = useApp();
  const { customers } = useLookups();
  const recs = useLiveQuery(() => db.receivables.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const [tab, setTab] = useState<'abertos' | 'todos' | 'clientes'>('abertos');
  const [q, setQ] = useState('');
  const [pay, setPay] = useState<Receivable | null>(null);
  const [hist, setHist] = useState<Receivable | null>(null);
  const [editC, setEditC] = useState<Partial<Customer> | null>(null);
  const today = localDay();
  const open = recs.filter((r) => r.status === 'aberto');
  const overdue = open.filter((r) => r.dueDate && r.dueDate < today);
  const cname = (id: string) => customers.find((c) => c.id === id)?.name ?? '—';
  const filtered = (tab === 'abertos' ? open : recs).filter((r) => !q || cname(r.customerId).toLowerCase().includes(q.toLowerCase()) || r.description.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <div className="grid cols-4 keep-2">
        <Stat label="Total em aberto" value={formatBRL(open.reduce((a, r) => a + r.balanceCents, 0))} icon={<HandCoins size={18} />} />
        <Stat label="Contas em aberto" value={open.length} />
        <Stat label="Vencidas" value={overdue.length} tone={overdue.length ? 'danger' : undefined} hint={overdue.length ? formatBRL(overdue.reduce((a, r) => a + r.balanceCents, 0)) : 'Nenhuma'} />
        <Stat label="Clientes" value={customers.length} />
      </div>
      <Card>
        <div className="row" style={{ marginBottom: 14 }}>
          <Tabs value={tab} onChange={setTab} items={[{ value: 'abertos', label: 'Em aberto' }, { value: 'todos', label: 'Todos' }, { value: 'clientes', label: 'Clientes' }]} />
          <div className="input-icon grow" style={{ minWidth: 200 }}>
            <Search size={18} />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente" />
          </div>
          <Button variant="soft" onClick={() => setEditC({ name: '' })}>
            <UserPlus size={16} /> Novo cliente
          </Button>
        </div>
        {tab !== 'clientes' ? (
          filtered.length === 0 ? <Empty icon={<HandCoins size={26} />} title="Nenhum fiado" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Cliente</th><th>Origem</th><th>Data</th><th>Previsão</th><th className="num">Original</th><th className="num">Saldo</th><th>Situação</th><th></th></tr></thead>
                <tbody>
                  {filtered.map((r) => {
                    const late = r.status === 'aberto' && r.dueDate && r.dueDate < today;
                    return (
                      <tr key={r.id}>
                        <td className="strong small">{cname(r.customerId)}</td>
                        <td className="small">{r.description}{r.notes && <div className="tiny muted">{r.notes}</div>}</td>
                        <td className="small">{fmtDateTime(r.createdAt)}<div className="tiny muted">{operators.find((o) => o.id === r.operatorId)?.name}</div></td>
                        <td className="small">{r.dueDate ? fmtDate(r.dueDate) : '—'}</td>
                        <td className="num">{formatBRL(r.originalCents)}</td>
                        <td className="num strong">{formatBRL(r.balanceCents)}</td>
                        <td><Badge tone={r.status === 'quitado' ? 'ok' : r.status === 'cancelado' ? 'neutral' : late ? 'danger' : 'warn'}>{late ? 'Vencido' : r.status}</Badge></td>
                        <td>
                          <div className="row nowrap" style={{ gap: 4 }}>
                            {r.status === 'aberto' && <Button size="sm" variant="primary" onClick={() => setPay(r)}>Receber</Button>}
                            <Button size="sm" variant="ghost" icon onClick={() => setHist(r)} aria-label="Histórico"><History size={15} /></Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nome</th><th>Telefone</th><th>Documento</th><th className="num">Em aberto</th><th></th></tr></thead>
              <tbody>
                {customers.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase())).map((c) => (
                  <tr key={c.id}>
                    <td className="strong small">{c.name}</td>
                    <td className="small">{c.phone || '—'}</td>
                    <td className="small">{c.document || '—'}</td>
                    <td className="num">{formatBRL(open.filter((r) => r.customerId === c.id).reduce((a, r) => a + r.balanceCents, 0))}</td>
                    <td><Button size="sm" variant="ghost" onClick={() => setEditC(c)}>Editar</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {pay && <ReceiveModal rec={pay} customer={cname(pay.customerId)} onClose={() => setPay(null)} />}
      {hist && <HistoryModal rec={hist} customer={cname(hist.customerId)} onClose={() => setHist(null)} />}
      {editC && <CustomerModal c={editC} onClose={() => setEditC(null)} />}
    </>
  );
}

function ReceiveModal({ rec, customer, onClose }: { rec: Receivable; customer: string; onClose: () => void }) {
  const { operator, session, toast, fail, go } = useApp();
  const { methods, acquirers } = useLookups();
  const active = methods.filter((m) => m.active);
  const [amount, setAmount] = useState(rec.balanceCents);
  const [methodId, setMethodId] = useState(active[0]?.id ?? '');
  const [acq, setAcq] = useState('');
  const [inst, setInst] = useState(1);
  const [tendered, setTendered] = useState(0);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const m = active.find((x) => x.id === methodId);
  return (
    <Modal title={`Receber fiado – ${customer}`} onClose={onClose} footer={
      <>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="primary" loading={busy} disabled={!session || amount <= 0 || amount > rec.balanceCents} onClick={async () => {
          setBusy(true);
          try {
            await receiveFiado(operator!.id, rec.id, { amountCents: amount, methodId, acquirerId: m?.usesAcquirer ? acq : '', installments: inst, tenderedCents: tendered, notes });
            toast('success', amount === rec.balanceCents ? 'Fiado quitado.' : `Baixa parcial de ${formatBRL(amount)} registrada.`);
            onClose();
          } catch (e) {
            fail(e);
          } finally {
            setBusy(false);
          }
        }}>Registrar recebimento</Button>
      </>
    }>
      <div className="stack">
        {!session && <Alert tone="danger"><div className="row between">Abra o caixa para registrar o recebimento. <Button size="sm" onClick={() => go('caixa')}>Ir para o caixa</Button></div></Alert>}
        <div className="row between card flat tight"><span>Saldo devedor</span><span className="num strong" style={{ fontSize: 22 }}>{formatBRL(rec.balanceCents)}</span></div>
        <div className="grid cols-2">
          <Field label="Valor recebido agora" error={amount > rec.balanceCents ? 'Maior que o saldo' : null}><MoneyInput lg value={amount} onChange={setAmount} autoFocus /></Field>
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
          {m?.allowsInstallments && (
            <Field label="Parcelas">
              <Select value={String(inst)} onChange={(v) => setInst(Number(v))}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x`}</option>)}
              </Select>
            </Field>
          )}
        </div>
        <Field label="Observação"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function HistoryModal({ rec, customer, onClose }: { rec: Receivable; customer: string; onClose: () => void }) {
  const { operators, isAdmin, operator, toast, fail, confirm } = useApp();
  const events = useLiveQuery(() => db.receivableEvents.where('receivableId').equals(rec.id).sortBy('at'), [rec.id]) ?? [];
  const live = useLiveQuery(() => db.receivables.get(rec.id), [rec.id]) ?? rec;
  return (
    <Modal title={`Histórico – ${customer}`} onClose={onClose} footer={
      live.status === 'aberto' && isAdmin ? (
        <Button variant="danger" onClick={async () => {
          const r = await confirm({ title: 'Cancelar fiado', message: `Cancelar o saldo de ${formatBRL(live.balanceCents)}? O valor deixa de ser cobrado e fica registrado como perdão/cancelamento.`, requireReason: true, danger: true, confirmLabel: 'Cancelar fiado' });
          if (!r) return;
          try {
            await cancelFiado(operator!.id, rec.id, r.reason);
            toast('success', 'Fiado cancelado.');
          } catch (e) {
            fail(e);
          }
        }}><XCircle size={16} /> Cancelar fiado (admin)</Button>
      ) : undefined
    }>
      <div className="stack">
        <dl className="kv card flat tight">
          <dt>Origem</dt><dd>{live.description}</dd>
          <dt>Valor original</dt><dd>{formatBRL(live.originalCents)}</dd>
          <dt>Saldo</dt><dd>{formatBRL(live.balanceCents)}</dd>
          <dt>Situação</dt><dd>{live.status}</dd>
          {live.authorizedBy && <><dt>Autorizado por</dt><dd>{operators.find((o) => o.id === live.authorizedBy)?.name}</dd></>}
        </dl>
        {events.map((e) => (
          <div key={e.id} className="list-item">
            <Badge tone={e.type === 'baixa' ? 'ok' : e.type === 'abertura' ? 'warn' : 'neutral'}>{e.type}</Badge>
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
