// Configurações: loja, operadores, formas de pagamento, maquininhas/taxas, atalhos, fiscal, backup e integrações.
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CloudOff, Database, Rocket, Download, FileCheck2, HardDrive, KeyRound, Keyboard, Plus, ShieldCheck, Store, Trash2, Upload, Users, Wallet } from 'lucide-react';
import { db, uid } from '../data/db';
import type { Acquirer, BrandRates, FeeSchedule, Operator, PaymentMethod, ShortcutMap, StoreSettings } from '../domain/types';
import { formatBp, parsePercentToBp } from '../domain/money';
import { fmtDate, fmtDateTime, localDay } from '../domain/dates';
import { CARD_BRANDS, brandLabel } from '../domain/fees';
import { downloadText } from '../domain/csv';
import { useApp } from '../app/context';
import { useLookups } from '../app/hooks';
import { DEFAULT_SHORTCUTS, saveSettings } from '../services/core';
import { saveOperator } from '../services/operators';
import { addFeeSchedule, saveAcquirer, savePaymentMethod } from '../services/payments';
import { startFresh } from '../data/reset';
import { disconnectSync } from '../sync/engine';
import { CloudPanel } from './CloudPanel';
import { exportBackup, restoreBackup, storageInfo, validateBackup, requestPersistence, type BackupFile, type BackupValidation } from '../data/backup';
import { fiscalProvider } from '../integrations/fiscal';
import { changeOwnerPassword, ownerSecretStatus } from '../services/authz';
import { Alert, Badge, Button, Card, Empty, Field, Input, Modal, Select, Switch, Tabs } from '../ui/kit';

type Tab = 'loja' | 'operadores' | 'pagamentos' | 'taxas' | 'atalhos' | 'fiscal' | 'backup' | 'integracoes';

export function ConfigPage() {
  const { isAdmin } = useApp();
  const [tab, setTab] = useState<Tab>('loja');
  return (
    <>
      <div style={{ overflowX: 'auto' }}>
        <Tabs value={tab} onChange={setTab} items={[
          { value: 'loja', label: 'Loja e regras' },
          { value: 'operadores', label: 'Operadores' },
          { value: 'pagamentos', label: 'Formas de pagamento' },
          { value: 'taxas', label: 'Maquininhas e taxas' },
          { value: 'atalhos', label: 'Atalhos' },
          { value: 'fiscal', label: 'Fiscal / NFC-e' },
          { value: 'backup', label: 'Backup' },
          { value: 'integracoes', label: 'Integrações' },
        ]} />
      </div>
      {!isAdmin && tab !== 'backup' && <Alert tone="warn">Somente administradores podem alterar configurações. Você está vendo em modo leitura.</Alert>}
      {tab === 'loja' && <><Loja /><OwnerPassword /></>}
      {tab === 'operadores' && <Operadores />}
      {tab === 'pagamentos' && <Pagamentos />}
      {tab === 'taxas' && <Taxas />}
      {tab === 'atalhos' && <Atalhos />}
      {tab === 'fiscal' && <Fiscal />}
      {tab === 'backup' && <Backup />}
      {tab === 'integracoes' && <Integracoes />}
    </>
  );
}

function useSettingsForm() {
  const { settings, operator, toast, fail, isAdmin } = useApp();
  const [f, setF] = useState<StoreSettings>(settings);
  useEffect(() => setF(settings), [settings]);
  const save = async (patch?: Partial<StoreSettings>) => {
    if (!isAdmin) return toast('warn', 'Somente administradores.');
    try {
      await saveSettings(operator!.id, patch ?? f);
      toast('success', 'Configurações salvas.');
    } catch (e) {
      fail(e);
    }
  };
  return { f, setF, save, isAdmin };
}

function Loja() {
  const { f, setF, save, isAdmin } = useSettingsForm();
  const pct = (bp: number) => String(bp / 100).replace('.', ',');
  return (
    <div className="grid cols-2">
      <Card title={<span className="row nowrap"><Store size={18} /> Dados da loja</span>}>
        <div className="grid cols-2">
          <Field label="Nome fantasia"><Input value={f.storeName} onChange={(e) => setF({ ...f, storeName: e.target.value })} /></Field>
          <Field label="Razão social"><Input value={f.legalName} onChange={(e) => setF({ ...f, legalName: e.target.value })} /></Field>
          <Field label="CNPJ"><Input value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: e.target.value })} /></Field>
          <Field label="Inscrição estadual"><Input value={f.ie} onChange={(e) => setF({ ...f, ie: e.target.value })} /></Field>
          <Field label="UF"><Input value={f.uf} maxLength={2} onChange={(e) => setF({ ...f, uf: e.target.value.toUpperCase() })} /></Field>
          <Field label="Cidade"><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
          <Field label="Endereço" className="span-2"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          <Field label="Telefone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Regime tributário">
            <Select value={f.regime} onChange={(v) => setF({ ...f, regime: v as StoreSettings['regime'] })}>
              <option value="">Não informado</option>
              <option value="mei">MEI</option>
              <option value="simples">Simples Nacional</option>
              <option value="simples_excesso">Simples – excesso de sublimite</option>
              <option value="presumido">Lucro Presumido</option>
              <option value="real">Lucro Real</option>
            </Select>
          </Field>
          <Field label="Nome deste terminal/caixa" hint="Cada terminal tem seu próprio caixa."><Input value={f.terminalName} onChange={(e) => setF({ ...f, terminalName: e.target.value.toUpperCase() })} /></Field>
        </div>
      </Card>
      <Card title="Regras de operação">
        <div className="stack">
          <div className="grid cols-2">
            <Field label="Margem mínima (%)"><Input defaultValue={pct(f.minMarginBp)} key={'min' + f.minMarginBp} onBlur={(e) => { const v = parsePercentToBp(e.target.value); if (v != null) setF({ ...f, minMarginBp: v }); }} /></Field>
            <Field label="Margem desejada (%)"><Input defaultValue={pct(f.targetMarginBp)} key={'tg' + f.targetMarginBp} onBlur={(e) => { const v = parsePercentToBp(e.target.value); if (v != null) setF({ ...f, targetMarginBp: v }); }} /></Field>
            <Field label="Desconto máximo sem autorização (%)"><Input defaultValue={pct(f.maxDiscountBpWithoutAdmin)} key={'d' + f.maxDiscountBpWithoutAdmin} onBlur={(e) => { const v = parsePercentToBp(e.target.value); if (v != null) setF({ ...f, maxDiscountBpWithoutAdmin: v }); }} /></Field>
          </div>
          <Switch checked={f.allowNegativeStock} onChange={(v) => setF({ ...f, allowNegativeStock: v })} label="Permitir vender sem estoque (saldo negativo com aviso)" />
          <Switch checked={f.fiadoRequiresAdmin} onChange={(v) => setF({ ...f, fiadoRequiresAdmin: v })} label="Fiado / lançamento em conta exige autorização de administrador" />
          <Switch checked={f.allowPromoStacking} onChange={(v) => setF({ ...f, allowPromoStacking: v })} label="Permitir somar desconto manual a itens em promoção (padrão: não acumula)" />
          <Button variant="primary" onClick={() => save()} disabled={!isAdmin}>Salvar configurações</Button>
        </div>
      </Card>
    </div>
  );
}

function OwnerPassword() {
  const { operator, toast, fail, isAdmin } = useApp();
  const st = useLiveQuery(() => ownerSecretStatus(), []);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [next2, setNext2] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card title={<span className="row nowrap"><KeyRound size={18} /> Senha de autorização da proprietária</span>} sub="Usada para alterar preço no PDV e liberar promoções abaixo da margem mínima">
      <div className="stack">
        {st?.isDefault ? <Alert tone="warn">A senha inicial ainda está em uso. Recomenda-se trocá-la.</Alert> : st?.updatedAt && <p className="small muted">Alterada em {fmtDateTime(st.updatedAt)}.</p>}
        <Alert>A senha é guardada somente como hash protegido (PBKDF2), nunca em texto. Neste modo local, ela é um controle operacional: quem tiver acesso técnico ao aparelho poderia contorná-la. <b>Antes do uso online, ela será substituída por uma credencial segura no servidor.</b></Alert>
        <div className="grid cols-3 keep-2">
          <Field label="Senha atual"><Input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="off" /></Field>
          <Field label="Nova senha" hint="4 a 32 caracteres"><Input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Repita a nova senha" error={next2 && next !== next2 ? 'Não confere' : null}><Input type="password" value={next2} onChange={(e) => setNext2(e.target.value)} autoComplete="new-password" /></Field>
        </div>
        <div>
          <Button variant="primary" loading={busy} disabled={!isAdmin || !cur || !next || next !== next2} onClick={async () => {
            setBusy(true);
            try {
              await changeOwnerPassword(operator!.id, cur, next);
              setCur(''); setNext(''); setNext2('');
              toast('success', 'Senha de autorização alterada.');
            } catch (e) {
              fail(e);
            } finally {
              setBusy(false);
            }
          }}>Alterar senha</Button>
        </div>
      </div>
    </Card>
  );
}

function Operadores() {
  const { operators, isAdmin, operator, toast, fail } = useApp();
  const [edit, setEdit] = useState<Partial<Operator> | null>(null);
  const [pin, setPin] = useState('');
  return (
    <Card title={<span className="row nowrap"><Users size={18} /> Operadores</span>} actions={isAdmin && <Button variant="primary" onClick={() => { setEdit({ name: '', role: 'operador', active: true }); setPin(''); }}><Plus size={16} /> Novo operador</Button>}>
      <Alert>Identificação local simples (nome + PIN opcional). Login com senha, permissões por usuário e uso em vários aparelhos serão habilitados com o Supabase Auth na etapa de integração.</Alert>
      <div className="table-wrap mt">
        <table className="table">
          <thead><tr><th>Nome</th><th>Código</th><th>Perfil</th><th>PIN</th><th>Situação</th><th></th></tr></thead>
          <tbody>
            {operators.map((o) => (
              <tr key={o.id}>
                <td className="strong small">{o.name}</td>
                <td className="small">{o.code || '—'}</td>
                <td><Badge tone={o.role === 'admin' ? 'solid' : 'neutral'}>{o.role === 'admin' ? 'Administrador' : 'Operador'}</Badge></td>
                <td className="small">{o.pinHash ? 'definido' : '—'}</td>
                <td><Badge tone={o.active ? 'ok' : 'neutral'}>{o.active ? 'ativo' : 'inativo'}</Badge></td>
                <td>{isAdmin && <Button size="sm" variant="ghost" onClick={() => { setEdit(o); setPin(''); }}>Editar</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && (
        <Modal title={edit.id ? 'Editar operador' : 'Novo operador'} onClose={() => setEdit(null)} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button><Button variant="primary" onClick={async () => {
          try {
            await saveOperator(operator!.id, { ...edit, name: edit.name ?? '', role: edit.role ?? 'operador' } as Operator, pin || undefined);
            toast('success', 'Operador salvo.');
            setEdit(null);
          } catch (e) {
            fail(e);
          }
        }}>Salvar</Button></>}>
          <div className="stack">
            <Field label="Nome"><Input value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></Field>
            <div className="grid cols-2">
              <Field label="Código/matrícula"><Input value={edit.code ?? ''} onChange={(e) => setEdit({ ...edit, code: e.target.value })} /></Field>
              <Field label="Perfil"><Select value={edit.role ?? 'operador'} onChange={(v) => setEdit({ ...edit, role: v as Operator['role'] })}><option value="operador">Operador</option><option value="admin">Administrador</option></Select></Field>
            </div>
            <Field label={edit.id ? 'Novo PIN (deixe vazio para manter)' : 'PIN (opcional)'} hint="4 a 8 dígitos"><Input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} /></Field>
            {edit.id && edit.pinHash && <Button size="sm" variant="ghost" onClick={() => setEdit({ ...edit, pinHash: '' })}>Remover PIN atual</Button>}
            <Switch checked={edit.active ?? true} onChange={(v) => setEdit({ ...edit, active: v })} label="Ativo" />
          </div>
        </Modal>
      )}
    </Card>
  );
}

const KIND_LABEL: Record<PaymentMethod['kind'], string> = { dinheiro: 'Dinheiro (espécie)', pix: 'Pix', credito: 'Cartão de crédito', debito: 'Cartão de débito', transferencia: 'Depósito/transferência', outro: 'Outro', haver: 'Haver do cliente (interno)' };

function Pagamentos() {
  const { methods } = useLookups();
  const { isAdmin, operator, toast, fail } = useApp();
  const [edit, setEdit] = useState<PaymentMethod | null>(null);
  return (
    <Card title={<span className="row nowrap"><Wallet size={18} /> Formas de pagamento</span>} actions={isAdmin && <Button variant="primary" onClick={() => setEdit({ id: uid(), name: '', kind: 'outro', physicalCash: false, usesAcquirer: false, allowsInstallments: false, active: true, order: methods.length })}><Plus size={16} /> Nova forma</Button>}>
      <Alert>Somente a forma do tipo “Dinheiro (espécie)” soma no dinheiro da gaveta. Pix e cartões aparecem no fechamento apenas como informação.</Alert>
      <div className="table-wrap mt">
        <table className="table">
          <thead><tr><th>Nome</th><th>Tipo</th><th>Gaveta</th><th>Pede maquininha/conta</th><th>Parcelamento</th><th>Situação</th><th></th></tr></thead>
          <tbody>
            {methods.map((m) => (
              <tr key={m.id}>
                <td className="strong small">{m.name}</td>
                <td className="small">{KIND_LABEL[m.kind]}</td>
                <td>{m.physicalCash ? <Badge tone="ok">espécie</Badge> : '—'}</td>
                <td>{m.usesAcquirer ? 'sim' : '—'}</td>
                <td>{m.allowsInstallments ? 'até 12x' : '—'}</td>
                <td><Badge tone={m.active ? 'ok' : 'neutral'}>{m.active ? 'ativa' : 'inativa'}</Badge></td>
                <td>{isAdmin && <Button size="sm" variant="ghost" onClick={() => setEdit(m)}>Editar</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && (
        <Modal title="Forma de pagamento" onClose={() => setEdit(null)} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button><Button variant="primary" onClick={async () => { try { await savePaymentMethod(operator!.id, edit); toast('success', 'Salvo.'); setEdit(null); } catch (e) { fail(e); } }}>Salvar</Button></>}>
          <div className="stack">
            <Field label="Nome"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></Field>
            <Field label="Tipo"><Select value={edit.kind} onChange={(v) => setEdit({ ...edit, kind: v as PaymentMethod['kind'], usesAcquirer: v !== 'dinheiro' && edit.usesAcquirer, allowsInstallments: v === 'credito' })}>{Object.entries(KIND_LABEL).filter(([k]) => k !== 'haver' && (k === edit.kind || (k !== 'transferencia' && k !== 'outro'))).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            {edit.kind !== 'dinheiro' && <Switch checked={edit.usesAcquirer} onChange={(v) => setEdit({ ...edit, usesAcquirer: v })} label="Pedir maquininha/conta recebedora (calcula taxa)" />}
            {edit.kind === 'credito' && <Switch checked={edit.allowsInstallments} onChange={(v) => setEdit({ ...edit, allowsInstallments: v })} label="Permitir parcelamento" />}
            <Switch checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Ativa" />
          </div>
        </Modal>
      )}
    </Card>
  );
}

function emptySchedule(acquirerId: string): Omit<FeeSchedule, 'id' | 'createdAt' | 'createdBy'> {
  return { acquirerId, validFrom: localDay(), pixBp: 0, debitoBp: 0, creditoAvistaBp: 0, creditoParceladoBp: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [String(i + 2), 0])), transferenciaBp: 0, outroBp: 0, pixDays: 0, debitoDays: 1, creditoDays: 30 };
}

function Taxas() {
  const { acquirers } = useLookups();
  const schedules = useLiveQuery(() => db.feeSchedules.toArray(), []) ?? [];
  const { isAdmin, operator, toast, fail } = useApp();
  const [editAcq, setEditAcq] = useState<Partial<Acquirer> | null>(null);
  const [sched, setSched] = useState<Omit<FeeSchedule, 'id' | 'createdAt' | 'createdBy'> | null>(null);
  const today = localDay();
  return (
    <>
      <Card title="Maquininhas e contas recebedoras" sub="Cadastre cada maquininha/conta e suas taxas com data de início de vigência." actions={isAdmin && <Button variant="primary" onClick={() => setEditAcq({ name: '', active: true })}><Plus size={16} /> Nova maquininha/conta</Button>}>
        <Alert>As taxas afetam apenas o <b>valor líquido estimado</b> a receber. Não alteram o total da venda, o valor pago pelo cliente nem o dinheiro da gaveta. Uma nova tabela vale a partir da data de vigência e <b>não</b> altera vendas antigas — para isso há o recálculo explícito em Relatórios → Taxas e recebíveis.</Alert>
        {acquirers.length === 0 && <Empty title="Nenhuma maquininha cadastrada" />}
        <div className="stack mt">
          {acquirers.map((a) => {
            const list = schedules.filter((s) => s.acquirerId === a.id).sort((x, y) => y.validFrom.localeCompare(x.validFrom));
            const current = list.find((s) => s.validFrom <= today);
            return (
              <div key={a.id} className="card flat">
                <div className="row between">
                  <div>
                    <h3>{a.name} {!a.active && <Badge tone="neutral">inativa</Badge>}</h3>
                    {a.notes && <p className="tiny muted">{a.notes}</p>}
                  </div>
                  {isAdmin && <div className="row"><Button size="sm" variant="ghost" onClick={() => setEditAcq(a)}>Editar</Button><Button size="sm" variant="soft" onClick={() => setSched(current ? { ...current, validFrom: today } : emptySchedule(a.id))}><Plus size={14} /> Nova tabela de taxas</Button></div>}
                </div>
                {list.length === 0 ? <p className="small muted mt">Sem taxas cadastradas: pagamentos nesta maquininha terão taxa 0.</p> : (
                  <div className="table-wrap mt">
                    <table className="table">
                      <thead><tr><th>Vigência</th><th className="num">Pix</th><th className="num">Débito</th><th className="num">Crédito à vista</th><th className="num">2x</th><th className="num">6x</th><th className="num">12x</th><th>Bandeiras com taxa própria</th><th>Prazos (dias)</th></tr></thead>
                      <tbody>
                        {list.map((s) => (
                          <tr key={s.id}>
                            <td className="small">{fmtDate(s.validFrom)} {s.id === current?.id && <Badge tone="ok">vigente</Badge>}{s.validFrom > today && <Badge tone="warn">futura</Badge>}</td>
                            <td className="num">{formatBp(s.pixBp)}</td>
                            <td className="num">{formatBp(s.debitoBp)}</td>
                            <td className="num">{formatBp(s.creditoAvistaBp)}</td>
                            <td className="num">{formatBp(s.creditoParceladoBp['2'] ?? 0)}</td>
                            <td className="num">{formatBp(s.creditoParceladoBp['6'] ?? 0)}</td>
                            <td className="num">{formatBp(s.creditoParceladoBp['12'] ?? 0)}</td>
                            <td className="small">{Object.entries(s.brandRates ?? {}).map(([k, r]) => `${brandLabel(k)}: déb. ${formatBp(r!.debitoBp)} · créd. ${formatBp(r!.creditoAvistaBp)}`).join(' | ') || '—'}</td>
                            <td className="small">Pix {s.pixDays} · Déb. {s.debitoDays} · Créd. {s.creditoDays}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
      {editAcq && (
        <Modal title="Maquininha / conta recebedora" onClose={() => setEditAcq(null)} footer={<><Button variant="ghost" onClick={() => setEditAcq(null)}>Cancelar</Button><Button variant="primary" onClick={async () => { try { await saveAcquirer(operator!.id, { ...editAcq, name: editAcq.name ?? '' }); toast('success', 'Salvo.'); setEditAcq(null); } catch (e) { fail(e); } }}>Salvar</Button></>}>
          <div className="stack">
            <Field label="Nome"><Input value={editAcq.name ?? ''} onChange={(e) => setEditAcq({ ...editAcq, name: e.target.value })} autoFocus placeholder="Ex.: Maquininha balcão, Conta PJ banco X" /></Field>
            <Field label="Observações"><Input value={editAcq.notes ?? ''} onChange={(e) => setEditAcq({ ...editAcq, notes: e.target.value })} /></Field>
            <Switch checked={editAcq.active ?? true} onChange={(v) => setEditAcq({ ...editAcq, active: v })} label="Ativa" />
          </div>
        </Modal>
      )}
      {sched && <ScheduleModal s={sched} onClose={() => setSched(null)} onSave={async (s) => { try { await addFeeSchedule(operator!.id, s); toast('success', 'Nova tabela de taxas cadastrada.'); setSched(null); } catch (e) { fail(e); } }} />}
    </>
  );
}

function PctInput({ bp, onChange }: { bp: number; onChange: (bp: number) => void }) {
  const [t, setT] = useState(String(bp / 100).replace('.', ','));
  return <Input className="num" value={t} inputMode="decimal" onChange={(e) => { setT(e.target.value); const v = parsePercentToBp(e.target.value); if (v != null) onChange(v); }} style={{ height: 38 }} />;
}

function ScheduleModal({ s: init, onClose, onSave }: { s: Omit<FeeSchedule, 'id' | 'createdAt' | 'createdBy'>; onClose: () => void; onSave: (s: Omit<FeeSchedule, 'id' | 'createdAt' | 'createdBy'>) => void }) {
  const [s, setS] = useState(init);
  const brands = Object.keys(s.brandRates ?? {});
  return (
    <Modal title="Nova tabela de taxas" size="wide" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={() => onSave(s)}>Salvar tabela</Button></>}>
      <div className="stack">
        <div className="grid cols-4 keep-2">
          <Field label="Início da vigência"><Input type="date" value={s.validFrom} onChange={(e) => setS({ ...s, validFrom: e.target.value })} /></Field>
          <Field label="Pix (%)"><PctInput bp={s.pixBp} onChange={(v) => setS({ ...s, pixBp: v })} /></Field>
          <Field label={brands.length ? 'Débito padrão (%)' : 'Débito (%)'}><PctInput bp={s.debitoBp} onChange={(v) => setS({ ...s, debitoBp: v })} /></Field>
          <Field label={brands.length ? 'Crédito à vista padrão (%)' : 'Crédito à vista (%)'}><PctInput bp={s.creditoAvistaBp} onChange={(v) => setS({ ...s, creditoAvistaBp: v })} /></Field>
        </div>
        <strong className="small">Crédito parcelado (%) por número de parcelas{brands.length ? ' — padrão' : ''}</strong>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))' }}>
          {Array.from({ length: 11 }, (_, i) => String(i + 2)).map((n) => (
            <Field key={n} label={`${n}x`}><PctInput bp={s.creditoParceladoBp[n] ?? 0} onChange={(v) => setS({ ...s, creditoParceladoBp: { ...s.creditoParceladoBp, [n]: v } })} /></Field>
          ))}
        </div>
        <div className="divider" />
        <strong className="small">Taxa diferente por bandeira</strong>
        <p className="tiny muted" style={{ margin: 0 }}>
          As taxas acima são as <b>padrão</b> (ex.: Visa e Mastercard). Marque as bandeiras que a maquininha cobra diferente (ex.: Elo, Hipercard, Amex) e informe as taxas delas.
          Com alguma bandeira marcada, o PDV pede a bandeira em todo pagamento no cartão desta maquininha.
        </p>
        {CARD_BRANDS.map((b) => {
          const r = s.brandRates?.[b.id];
          const setR = (patch: Partial<BrandRates>) => setS({ ...s, brandRates: { ...s.brandRates, [b.id]: { ...r!, ...patch } } });
          return (
            <div key={b.id} className="card flat stack" style={{ padding: 10 }}>
              <Switch
                checked={!!r}
                label={<span className="small strong">{b.label}{r ? '' : ' — usa a taxa padrão'}</span>}
                onChange={(v) => {
                  const next = { ...s.brandRates };
                  if (v) next[b.id] = { debitoBp: s.debitoBp, creditoAvistaBp: s.creditoAvistaBp, creditoParceladoBp: { ...s.creditoParceladoBp } };
                  else delete next[b.id];
                  setS({ ...s, brandRates: next });
                }}
              />
              {r && (
                <>
                  <div className="grid cols-4 keep-2">
                    <Field label="Débito (%)"><PctInput bp={r.debitoBp} onChange={(v) => setR({ debitoBp: v })} /></Field>
                    <Field label="Crédito à vista (%)"><PctInput bp={r.creditoAvistaBp} onChange={(v) => setR({ creditoAvistaBp: v })} /></Field>
                  </div>
                  <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))' }}>
                    {Array.from({ length: 11 }, (_, i) => String(i + 2)).map((n) => (
                      <Field key={n} label={`${n}x`}><PctInput bp={r.creditoParceladoBp[n] ?? 0} onChange={(v) => setR({ creditoParceladoBp: { ...r.creditoParceladoBp, [n]: v } })} /></Field>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })}
        <strong className="small">Prazo previsto de recebimento (dias corridos)</strong>
        <div className="grid cols-3 keep-2">
          <Field label="Pix"><Input className="num" inputMode="numeric" value={s.pixDays} onChange={(e) => setS({ ...s, pixDays: Number(e.target.value.replace(/\D/g, '') || 0) })} /></Field>
          <Field label="Débito"><Input className="num" inputMode="numeric" value={s.debitoDays} onChange={(e) => setS({ ...s, debitoDays: Number(e.target.value.replace(/\D/g, '') || 0) })} /></Field>
          <Field label="Crédito"><Input className="num" inputMode="numeric" value={s.creditoDays} onChange={(e) => setS({ ...s, creditoDays: Number(e.target.value.replace(/\D/g, '') || 0) })} /></Field>
        </div>
      </div>
    </Modal>
  );
}

const SHORTCUT_LABEL: Record<keyof ShortcutMap, string> = { help: 'Ajuda de atalhos', search: 'Focar busca de produto', pay: 'Abrir pagamento', newSale: 'Nova venda / limpar carrinho', history: 'Histórico', cash: 'Caixa', customer: 'Fiado / clientes' };

function Atalhos() {
  const { f, setF, save, isAdmin } = useSettingsForm();
  const [capture, setCapture] = useState<keyof ShortcutMap | null>(null);
  const keys = Object.values(f.shortcuts);
  const conflicts = keys.filter((k, i) => keys.indexOf(k) !== i);
  useEffect(() => {
    if (!capture) return;
    const on = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key !== 'Escape') setF({ ...f, shortcuts: { ...f.shortcuts, [capture]: e.key.length === 1 ? e.key.toUpperCase() : e.key } });
      setCapture(null);
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [capture, f, setF]);
  return (
    <Card title={<span className="row nowrap"><Keyboard size={18} /> Atalhos de teclado</span>}>
      <div className="stack">
        <Switch checked={f.shortcutsEnabled} onChange={(v) => setF({ ...f, shortcutsEnabled: v })} label="Atalhos ativados" />
        <Alert>Teclas de letra/número só funcionam fora de campos de digitação. Prefira teclas de função (F1–F12). Alguns navegadores reservam F5 (recarregar) e F11 (tela cheia): o PDV intercepta F1–F7 quando ativado.</Alert>
        {conflicts.length > 0 && <Alert tone="danger">Conflito: a tecla {conflicts.join(', ')} está em mais de uma ação.</Alert>}
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Ação</th><th>Tecla</th><th></th></tr></thead>
            <tbody>
              {(Object.keys(SHORTCUT_LABEL) as (keyof ShortcutMap)[]).map((k) => (
                <tr key={k}>
                  <td className="small">{SHORTCUT_LABEL[k]}</td>
                  <td><span className="kbd" style={{ fontSize: 13 }}>{f.shortcuts[k]}</span></td>
                  <td><Button size="sm" variant={capture === k ? 'primary' : 'ghost'} onClick={() => setCapture(k)} disabled={!isAdmin}>{capture === k ? 'Pressione a tecla… (Esc cancela)' : 'Alterar'}</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row">
          <Button variant="ghost" onClick={() => setF({ ...f, shortcuts: { ...DEFAULT_SHORTCUTS } })}>Restaurar padrão</Button>
          <Button variant="primary" disabled={conflicts.length > 0 || !isAdmin} onClick={() => save({ shortcuts: f.shortcuts, shortcutsEnabled: f.shortcutsEnabled })}>Salvar atalhos</Button>
        </div>
      </div>
    </Card>
  );
}

function Fiscal() {
  const { f, setF, save, isAdmin } = useSettingsForm();
  const ready = fiscalProvider.isReady(f);
  const fx = f.fiscal;
  const set = (patch: Partial<StoreSettings['fiscal']>) => setF({ ...f, fiscal: { ...fx, ...patch } });
  return (
    <div className="grid cols-2">
      <Card title={<span className="row nowrap"><ShieldCheck size={18} /> Emissão de NFC-e</span>} sub="Situação: não habilitada nesta versão">
        <div className="stack">
          <Alert tone="warn">Nenhum documento emitido por este PDV tem validade fiscal. O comprovante impresso é <b>“sem valor fiscal”</b>. A emissão real de NFC-e exige integração com a SEFAZ (ou provedor), credenciamento, certificado digital e CSC, testes em homologação e aprovação separada sua. Homologação não equivale a produção.</Alert>
          <strong className="small">O que falta para emitir</strong>
          {ready.missing.map((m) => <div key={m} className="row small"><span className="dot" style={{ color: 'var(--warn)' }} /> {m}</div>)}
          <Alert>Segredos fiscais (certificado A1 e CSC) <b>não</b> devem ser digitados aqui. Na etapa de integração eles ficarão em um servidor seguro, nunca no navegador.</Alert>
        </div>
      </Card>
      <Card title="Levantamento com a contabilidade" sub="Registre a situação (sem segredos)">
        <div className="stack">
          <Field label="Credenciamento NFC-e na SEFAZ"><Select value={fx.credenciamentoStatus} onChange={(v) => set({ credenciamentoStatus: v as typeof fx.credenciamentoStatus })}><option value="desconhecido">Não sei</option><option value="nao_iniciado">Não iniciado</option><option value="em_andamento">Em andamento</option><option value="credenciado">Credenciado</option></Select></Field>
          <Field label="Certificado digital"><Select value={fx.certificadoStatus} onChange={(v) => set({ certificadoStatus: v as typeof fx.certificadoStatus })}><option value="desconhecido">Não sei</option><option value="nao_possui">Não possui</option><option value="possui_a1">Possui A1 (arquivo)</option><option value="possui_a3">Possui A3 (token/cartão)</option></Select></Field>
          <Field label="CSC (Código de Segurança do Contribuinte)"><Select value={fx.cscStatus} onChange={(v) => set({ cscStatus: v as typeof fx.cscStatus })}><option value="desconhecido">Não sei</option><option value="nao_possui">Não possui</option><option value="possui">Já gerado na SEFAZ</option></Select></Field>
          <Field label="Ambiente pretendido"><Select value={fx.ambiente} onChange={(v) => set({ ambiente: v as typeof fx.ambiente })}><option value="nao_configurado">Não configurado</option><option value="homologacao">Homologação (testes)</option><option value="producao">Produção</option></Select></Field>
          <div className="grid cols-2">
            <Field label="Contador(a)"><Input value={fx.contadorNome} onChange={(e) => set({ contadorNome: e.target.value })} /></Field>
            <Field label="Contato"><Input value={fx.contadorContato} onChange={(e) => set({ contadorContato: e.target.value })} /></Field>
          </div>
          <strong className="small">Padrões para a venda (definidos com o contador)</strong>
          <div className="grid cols-2">
            <Field label="CFOP da venda padrão"><Input value={fx.cfopVendaPadrao ?? ''} inputMode="numeric" onChange={(e) => set({ cfopVendaPadrao: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></Field>
            <Field label="CST / CSOSN padrão"><Input value={fx.cstCsosnPadrao ?? ''} onChange={(e) => set({ cstCsosnPadrao: e.target.value.trim().slice(0, 4) })} /></Field>
          </div>
          <p className="tiny muted">Usados só ao “Puxar dados fiscais”, e apenas em campos vazios. Produtos com regra diferente (ex.: substituição tributária) devem ser ajustados um a um. Tudo fica pendente de revisão.</p>
          <Field label="Observações (contingência, regras por produto…)"><textarea className="input" value={fx.observacoes} onChange={(e) => set({ observacoes: e.target.value })} /></Field>
          <Button variant="primary" onClick={() => save({ fiscal: f.fiscal })} disabled={!isAdmin}>Salvar</Button>
        </div>
      </Card>
    </div>
  );
}

function StartFresh({ onBackup, busy }: { onBackup: () => Promise<void>; busy: boolean }) {
  const { operator, toast, fail, confirm, requestAdmin } = useApp();
  const salesCount = useLiveQuery(() => db.sales.count(), []) ?? 0;
  const productCount = useLiveQuery(() => db.products.count(), []) ?? 0;
  const customerCount = useLiveQuery(() => db.customers.count(), []) ?? 0;
  const [running, setRunning] = useState(false);
  const run = async () => {
    const adm = await requestAdmin('Apagar todos os dados e começar o uso real.');
    if (!adm) return;
    const r = await confirm({ title: 'Começar a usar', message: 'Serão apagados TODOS os produtos, fotos, categorias, clientes, fornecedores, vendas, caixas, estoque, contas de clientes, promoções, notas importadas e auditoria. Ficam somente: dados da empresa, maquininhas e taxas, operadores, formas de pagamento e a senha da proprietária. Não dá para desfazer (só restaurando um backup). Digite COMEÇAR para confirmar.', requireReason: true, reasonLabel: 'Digite COMEÇAR', danger: true, confirmLabel: 'Apagar tudo e começar' });
    if (!r) return;
    const typed = r.reason.trim().toUpperCase();
    if (typed !== 'COMEÇAR' && typed !== 'COMECAR') return toast('info', 'Confirmação incorreta. Nada foi apagado.');
    setRunning(true);
    try {
      const res = await startFresh(operator!.id);
      toast('success', `Pronto para uso real: ${res.removedProducts} produto(s), ${res.removedCustomers} cliente(s) e ${res.removedSales} venda(s) apagados.`);
    } catch (e) {
      fail(e);
    } finally {
      setRunning(false);
    }
  };
  return (
    <Card title={<span className="row nowrap"><Rocket size={18} /> Começar a usar (apagar todos os dados de teste)</span>} sub={`Hoje: ${productCount} produto(s) · ${customerCount} cliente(s) · ${salesCount} venda(s)`}>
      <div className="stack">
        <p className="small muted">Apaga <b>tudo</b>: produtos, fotos, categorias, clientes, fornecedores, vendas, caixas, estoque, contas de clientes, promoções e notas importadas. <b>Mantém</b> somente os dados da empresa, as maquininhas com as taxas, os operadores, as formas de pagamento e a senha da proprietária. O número das vendas recomeça do 1.</p>
        <div className="row">
          <Button loading={busy} onClick={onBackup}><Download size={16} /> 1. Exportar backup antes</Button>
          <Button variant="danger" className="solid" loading={running} onClick={run}><Rocket size={16} /> 2. Apagar tudo e começar</Button>
        </div>
      </div>
    </Card>
  );
}

function Backup() {
  const { operator, toast, fail, confirm, isAdmin, requestAdmin } = useApp();
  const last = useLiveQuery(() => db.meta.get('lastBackupAt'), [])?.value as string | undefined;
  const [info, setInfo] = useState<Awaited<ReturnType<typeof storageInfo>>>(null);
  const [pending, setPending] = useState<{ raw: BackupFile; v: BackupValidation; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { storageInfo().then(setInfo); }, []);
  const mb = (n: number) => (n / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB';
  const doExport = async () => {
    setBusy(true);
    try {
      const b = await exportBackup();
      downloadText(`backup-pdv-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, JSON.stringify(b), 'application/json');
      toast('success', 'Backup exportado. Guarde o arquivo em local seguro (pendrive, nuvem).');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {isAdmin && <StartFresh onBackup={doExport} busy={busy} />}
      <div className="grid cols-2">
        <Card title={<span className="row nowrap"><Download size={18} /> Exportar backup</span>} sub={last ? `Último backup: ${fmtDateTime(last)}` : 'Nenhum backup feito ainda'}>
          <div className="stack">
            <p className="small muted">Arquivo JSON aberto com todos os dados (produtos, imagens, vendas, caixa, estoque, fiado, auditoria). Faça ao menos um por dia.</p>
            <Button variant="primary" size="lg" loading={busy} onClick={doExport}><Download size={18} /> Exportar agora</Button>
          </div>
        </Card>
        <Card title={<span className="row nowrap"><Upload size={18} /> Validar / restaurar backup</span>}>
          <div className="stack">
            <p className="small muted">O arquivo é validado antes de qualquer gravação. Você pode apenas validar uma cópia sem restaurar.</p>
            <input ref={ref} type="file" accept=".json,application/json" hidden onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const raw = JSON.parse(await file.text());
                setPending({ raw, v: validateBackup(raw), name: file.name });
              } catch {
                setPending({ raw: {} as BackupFile, v: { ok: false, errors: ['Arquivo não é um JSON válido.'], warnings: [], counts: {}, exportedAt: '' }, name: file.name });
              }
              if (ref.current) ref.current.value = '';
            }} />
            <Button size="lg" onClick={() => ref.current?.click()}><FileCheck2 size={18} /> Selecionar arquivo de backup</Button>
          </div>
        </Card>
      </div>
      <Card title={<span className="row nowrap"><HardDrive size={18} /> Armazenamento local</span>}>
        <div className="stack">
          <Alert tone="warn">Os dados ficam <b>somente neste navegador e dispositivo</b>. Não há sincronização entre computador, tablet e celular nesta etapa. Limpar os dados do navegador apaga o PDV — mantenha backups.</Alert>
          {info ? <div className="small">Uso: <b>{mb(info.usage)}</b> de ~{mb(info.quota)} disponíveis · armazenamento persistente: <b>{info.persisted ? 'sim' : 'não'}</b> {!info.persisted && <Button size="sm" variant="ghost" onClick={async () => { const ok = await requestPersistence(); toast(ok ? 'success' : 'warn', ok ? 'Armazenamento persistente concedido.' : 'O navegador não concedeu (instalar o app na tela inicial costuma ajudar).'); setInfo(await storageInfo()); }}>Solicitar</Button>}</div> : <p className="small muted">Informação de uso indisponível neste navegador.</p>}
          {isAdmin && (
            <div>
              <Button variant="danger" onClick={async () => {
                const adm = await requestAdmin('Apagar todos os dados locais.');
                if (!adm) return;
                const r = await confirm({ title: 'Apagar TODOS os dados', message: 'Esta ação apaga produtos, vendas, caixa, estoque e configurações deste navegador. Exporte um backup antes. Digite APAGAR no motivo para confirmar.', requireReason: true, reasonLabel: 'Digite APAGAR', danger: true, confirmLabel: 'Apagar tudo' });
                if (r?.reason !== 'APAGAR') return r && toast('info', 'Confirmação incorreta. Nada foi apagado.');
                await disconnectSync();
                await db.delete();
                location.reload();
              }}><Trash2 size={16} /> Apagar todos os dados locais</Button>
            </div>
          )}
        </div>
      </Card>
      {pending && (
        <Modal title={`Backup: ${pending.name}`} onClose={() => setPending(null)} footer={<>
          <Button variant="ghost" onClick={() => setPending(null)}>Fechar</Button>
          {pending.v.ok && isAdmin && <Button variant="danger" className="solid" loading={busy} onClick={async () => {
            const r = await confirm({ title: 'Restaurar backup', message: 'TODOS os dados atuais deste navegador serão substituídos pelo conteúdo do backup. Recomenda-se exportar um backup atual antes.', danger: true, confirmLabel: 'Substituir dados' });
            if (!r) return;
            setBusy(true);
            try {
              await restoreBackup(pending.raw, operator!.id);
              toast('success', 'Backup restaurado.');
              setTimeout(() => location.reload(), 600);
            } catch (e) {
              fail(e);
              setBusy(false);
            }
          }}>Restaurar (substituir dados)</Button>}
        </>}>
          <div className="stack">
            {pending.v.ok ? <Alert tone="ok">Arquivo válido{pending.v.exportedAt ? `, exportado em ${fmtDateTime(pending.v.exportedAt)}` : ''}.</Alert> : <Alert tone="danger">Arquivo inválido: {pending.v.errors.join(' ')}</Alert>}
            {pending.v.warnings.map((w) => <Alert key={w} tone="warn">{w}</Alert>)}
            {Object.keys(pending.v.counts).length > 0 && (
              <div className="grid cols-3 keep-2 small">
                {Object.entries(pending.v.counts).filter(([, n]) => n > 0).map(([k, n]) => <div key={k} className="row between list-item" style={{ padding: 8 }}><span>{k}</span><b>{n}</b></div>)}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

function Integracoes() {
  const { confirm, toast, isAdmin } = useApp();
  return (
    <div className="stack">
      <CloudPanel mode="config" canManage={isAdmin} ask={async (title, message) => !!(await confirm({ title, message, confirmLabel: 'Continuar' }))} notify={(tone, msg) => toast(tone, msg)} />
      <div className="grid cols-2">
        {[
          { name: 'GitHub', status: 'Em uso', ok: true, desc: 'Código no repositório ROTINA-TRABALHO, num ramo só do PDV, separado dos outros sistemas.' },
          { name: 'Vercel (publicação)', status: 'Em uso', ok: true, desc: 'Publicado em pdv-varejo.vercel.app (projeto próprio do PDV).' },
          { name: 'NFC-e / SEFAZ', status: 'Não implementado', ok: false, desc: 'Depende de credenciamento, certificado, CSC e aprovação separada. Ver aba Fiscal.' },
        ].map((i) => (
          <Card key={i.name}>
            <div className="row nowrap"><span className="stat-icon">{i.ok ? <Database size={18} /> : <CloudOff size={18} />}</span><div className="grow"><h3>{i.name}</h3><Badge tone={i.ok ? 'ok' : 'neutral'}>{i.status}</Badge></div></div>
            <p className="small muted mt">{i.desc}</p>
          </Card>
        ))}
        <Card>
          <div className="row nowrap"><span className="stat-icon"><Database size={18} /></span><div><h3>Banco local (IndexedDB)</h3><Badge tone="ok">Em uso</Badge></div></div>
          <p className="small muted mt">O PDV sempre grava primeiro neste aparelho e funciona sem internet. Com a nuvem ligada, as alterações são enviadas e recebidas automaticamente.</p>
        </Card>
      </div>
    </div>
  );
}
