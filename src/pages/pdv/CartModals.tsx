// Diálogos do carrinho: venda avulsa, alteração de preço, descontos, cliente e quantidade.
import { useState } from 'react';
import { KeyRound, Search, Tag, UserPlus } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../data/db';
import { formatBRL, formatBp, roundCents } from '../../domain/money';
import { useApp } from '../../app/context';
import { useLookups, type CatalogEntry } from '../../app/hooks';
import { saveCustomer } from '../../services/fiado';
import { Alert, Badge, Button, Field, Input, Modal, MoneyInput, NumberInput, Switch } from '../../ui/kit';

export function AvulsoModal({ onClose, onAdd }: { onClose: () => void; onAdd: (v: { description: string; priceCents: number; qty: number; saveToCatalog: boolean }) => void }) {
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState(0);
  const [qty, setQty] = useState(1);
  const [save, setSave] = useState(false);
  const subtotal = roundCents(price * qty);
  const ok = description.trim().length > 0 && price > 0 && qty > 0;
  const submit = () => ok && onAdd({ description: description.trim(), priceCents: price, qty, saveToCatalog: save });
  return (
    <Modal title="Venda avulsa" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!ok} onClick={submit}>Adicionar ao carrinho</Button></>}>
      <div className="stack">
        <Field label="Descrição do produto"><Input value={description} onChange={(e) => setDescription(e.target.value)} autoFocus placeholder="Ex.: Brinde, serviço de embalagem, produto sem cadastro" /></Field>
        <div className="grid cols-2">
          <Field label="Valor unitário"><MoneyInput lg value={price} onChange={setPrice} onEnter={submit} /></Field>
          <Field label="Quantidade"><NumberInput value={qty} min={0} onChange={setQty} className="lg" onKeyDown={(e) => e.key === 'Enter' && submit()} /></Field>
        </div>
        <div className="row between card flat tight"><span>Subtotal</span><span className="num strong" style={{ fontSize: 22 }}>{formatBRL(subtotal)}</span></div>
        <Switch checked={save} onChange={setSave} label="Também salvar no cadastro de produtos para uso futuro" />
        <Alert>A venda avulsa <b>não cria produto automaticamente</b> e <b>não movimenta o estoque</b>. A descrição e o valor ficam registrados no histórico da venda. Por não ter dados fiscais, este item não poderá constar em NFC-e quando a emissão for habilitada.</Alert>
      </div>
    </Modal>
  );
}

/** Alteração manual do preço de UMA linha. Exige a senha da proprietária. */
export function PriceModal({
  label,
  tablePriceCents,
  currentCents,
  overridden,
  canUpdateCatalog,
  onClose,
  onApply,
  onRemove,
  onUpdateCatalog,
}: {
  label: string;
  tablePriceCents: number;
  currentCents: number;
  overridden: boolean;
  canUpdateCatalog: boolean;
  onClose: () => void;
  onApply: (newCents: number, reason: string) => void;
  onRemove: () => void;
  onUpdateCatalog: (newCents: number) => void;
}) {
  const [cents, setCents] = useState(currentCents);
  const [reason, setReason] = useState('');
  return (
    <Modal title="Alterar preço nesta venda" icon={<Tag size={18} />} onClose={onClose} footer={
      <>
        {overridden && <Button variant="ghost" onClick={onRemove}>Voltar ao preço de tabela</Button>}
        <Button variant="primary" disabled={!reason.trim() || cents < 0 || cents === currentCents} onClick={() => onApply(cents, reason.trim())}><KeyRound size={16} /> Autorizar e aplicar</Button>
      </>
    }>
      <div className="stack">
        <strong>{label}</strong>
        <dl className="kv card flat tight">
          <dt>Preço de tabela (cadastro)</dt><dd className="num">{formatBRL(tablePriceCents)}</dd>
          <dt>Preço atual nesta venda</dt><dd className="num">{formatBRL(currentCents)}</dd>
        </dl>
        <Field label="Novo preço unitário"><MoneyInput lg value={cents} onChange={setCents} autoFocus /></Field>
        <Field label="Motivo (obrigatório)"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: embalagem avariada, preço combinado" /></Field>
        <Alert>A alteração vale <b>somente para esta venda</b> e substitui uma promoção, se houver. Ficam registrados o preço original, o novo preço, a venda, a data, o horário e o operador. Exige a senha de autorização da proprietária.</Alert>
        {canUpdateCatalog && overridden && (
          <div className="card flat tight stack">
            <span className="small">Quer que este preço passe a valer no cadastro do produto? É uma ação separada, também autorizada.</span>
            <Button size="sm" onClick={() => onUpdateCatalog(currentCents)}>Atualizar o cadastro para {formatBRL(currentCents)}</Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function ItemDiscountModal({ label, grossCents, currentCents, maxBp, onClose, onApply }: { label: string; grossCents: number; currentCents: number; maxBp: number; onClose: () => void; onApply: (c: number) => void }) {
  const [cents, setCents] = useState(currentCents);
  const pct = grossCents ? (cents / grossCents) * 100 : 0;
  return (
    <Modal title="Desconto no item" onClose={onClose} footer={<><Button variant="ghost" onClick={() => onApply(0)}>Remover desconto</Button><Button variant="primary" onClick={() => onApply(cents)}>Aplicar</Button></>}>
      <div className="stack">
        <strong>{label}</strong>
        <Field label="Valor do desconto" hint={`Valor do item ${formatBRL(grossCents)} · ${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}>
          <MoneyInput value={cents} onChange={(c) => setCents(Math.min(c, grossCents))} autoFocus />
        </Field>
        <div className="row">
          {[5, 10, 15].map((p) => <button key={p} className="chip" onClick={() => setCents(roundCents((grossCents * p) / 100))}>{p}%</button>)}
        </div>
        <dl className="kv card flat tight">
          <dt>Valor original</dt><dd className="num">{formatBRL(grossCents)}</dd>
          <dt>Desconto</dt><dd className="num">−{formatBRL(cents)}</dd>
          <dt>Valor final</dt><dd className="num strong">{formatBRL(grossCents - cents)}</dd>
        </dl>
        <p className="tiny muted">Acima de {formatBp(maxBp)} será pedida autorização de um administrador.</p>
      </div>
    </Modal>
  );
}

export function SaleDiscountModal({ baseCents, currentCents, maxBp, blockedPromo, onClose, onApply }: { baseCents: number; currentCents: number; maxBp: number; blockedPromo: boolean; onClose: () => void; onApply: (c: number) => void }) {
  const [cents, setCents] = useState(Math.min(currentCents, baseCents));
  const pct = baseCents ? (cents / baseCents) * 100 : 0;
  return (
    <Modal title="Desconto no total da venda" onClose={onClose} footer={<><Button variant="ghost" onClick={() => onApply(0)}>Remover desconto</Button><Button variant="primary" onClick={() => onApply(cents)}>Aplicar</Button></>}>
      <div className="stack">
        <Field label="Valor do desconto" hint={`Incide sobre ${formatBRL(baseCents)} · ${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}>
          <MoneyInput lg value={cents} onChange={(c) => setCents(Math.min(c, baseCents))} autoFocus />
        </Field>
        <div className="row">
          {[5, 10, 15].map((p) => <button key={p} className="chip" onClick={() => setCents(roundCents((baseCents * p) / 100))}>{p}%</button>)}
        </div>
        <dl className="kv card flat tight">
          <dt>Valor original</dt><dd className="num">{formatBRL(baseCents)}</dd>
          <dt>Desconto</dt><dd className="num">−{formatBRL(cents)}</dd>
          <dt>Valor final</dt><dd className="num strong">{formatBRL(baseCents - cents)}</dd>
        </dl>
        {blockedPromo && <Alert tone="warn">Itens em promoção não recebem este desconto (promoções e descontos manuais não se acumulam — altere em Configurações).</Alert>}
        <p className="tiny muted">O desconto é rateado entre os itens para relatórios e devoluções. Acima de {formatBp(maxBp)} será pedida autorização de um administrador.</p>
      </div>
    </Modal>
  );
}

export function CustomerPickModal({ currentId, onClose, onPick }: { currentId: string; onClose: () => void; onPick: (id: string) => void }) {
  const { operator, fail } = useApp();
  const { customers } = useLookups();
  const [q, setQ] = useState('');
  const [newName, setNewName] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const balances = useLiveQuery(async () => {
    const [recs, credits] = await Promise.all([db.receivables.where('status').equals('aberto').toArray(), db.credits.toArray()]);
    const m = new Map<string, { deve: number; haver: number }>();
    for (const r of recs) m.set(r.customerId, { deve: (m.get(r.customerId)?.deve ?? 0) + r.balanceCents, haver: m.get(r.customerId)?.haver ?? 0 });
    for (const c of credits) m.set(c.customerId, { deve: m.get(c.customerId)?.deve ?? 0, haver: (m.get(c.customerId)?.haver ?? 0) + c.amountCents });
    return m;
  }, []);
  const list = customers.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q)).slice(0, 40);
  return (
    <Modal title="Cliente da venda" onClose={onClose} footer={currentId ? <Button variant="ghost" onClick={() => onPick('')}>Remover cliente</Button> : undefined}>
      <div className="stack">
        {newName !== null ? (
          <div className="card flat tight stack">
            <div className="grid cols-2">
              <Field label="Nome"><Input value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus /></Field>
              <Field label="Telefone"><Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
            </div>
            <div className="row">
              <Button variant="ghost" onClick={() => setNewName(null)}>Voltar</Button>
              <Button variant="primary" onClick={async () => { try { const c = await saveCustomer(operator!.id, { name: newName, phone }); onPick(c.id); } catch (e) { fail(e); } }}>Salvar e usar</Button>
            </div>
          </div>
        ) : (
          <div className="row nowrap">
            <div className="input-icon grow"><Search size={18} /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou telefone" autoFocus /></div>
            <Button variant="soft" onClick={() => setNewName(q)}><UserPlus size={16} /> Novo</Button>
          </div>
        )}
        <div className="stack" style={{ maxHeight: 360, overflow: 'auto' }}>
          {list.map((c) => {
            const b = balances?.get(c.id);
            return (
              <button key={c.id} className="list-item" style={{ cursor: 'pointer', borderColor: c.id === currentId ? 'var(--accent)' : undefined }} onClick={() => onPick(c.id)}>
                <div className="grow" style={{ textAlign: 'left' }}>
                  <div className="strong small">{c.name}</div>
                  <div className="tiny muted">{c.phone || '—'}</div>
                </div>
                {!!b?.deve && <Badge tone="warn">deve {formatBRL(b.deve)}</Badge>}
                {!!b?.haver && <Badge tone="ok">haver {formatBRL(b.haver)}</Badge>}
              </button>
            );
          })}
          {!list.length && <p className="small muted">Nenhum cliente encontrado.</p>}
        </div>
      </div>
    </Modal>
  );
}

export function QtyPrompt({ entry, unitPriceCents, onClose, onConfirm }: { entry: CatalogEntry; unitPriceCents: number; onClose: () => void; onConfirm: (q: number) => void }) {
  const [qty, setQty] = useState(1);
  return (
    <Modal title={entry.label} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={() => qty > 0 && onConfirm(qty)}>Adicionar</Button></>}>
      <Field label={`Quantidade (${entry.sku.unit || entry.product.unit})`} hint={`Preço: ${formatBRL(unitPriceCents)} por ${entry.sku.unit}. Total: ${formatBRL(roundCents(unitPriceCents * qty))}`}>
        <NumberInput value={qty} min={0} onChange={setQty} autoFocus className="lg" onKeyDown={(e) => e.key === 'Enter' && qty > 0 && onConfirm(qty)} />
      </Field>
    </Modal>
  );
}
