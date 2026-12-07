// Campanhas promocionais: cadastro, vigência, ativação, pausa, encerramento e consulta de anteriores.
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, BadgePercent, History, Pause, Play, Plus, Search, Square } from 'lucide-react';
import { db } from '../data/db';
import type { Promotion, PromoStatus } from '../domain/types';
import { formatBRL, formatBp, parsePercentToBp } from '../domain/money';
import { fmtDateTime } from '../domain/dates';
import { isPromoActive, promoMargins } from '../domain/promo';
import { useApp } from '../app/context';
import { useCatalog } from '../app/hooks';
import { emptyPromotion, PROMO_STATUS_LABEL, savePromotion, setPromotionStatus } from '../services/promotions';
import { BusinessError } from '../services/core';
import { Alert, Badge, Button, Card, Empty, Field, Input, Modal, MoneyInput, Select, Stat, Tabs } from '../ui/kit';

const pad = (n: number) => String(n).padStart(2, '0');
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => new Date(v).toISOString();

const TYPE_LABEL: Record<Promotion['type'], string> = { percentual: 'Desconto %', valor_off: 'Desconto em R$', preco_fixo: 'Preço promocional fixo' };
const describe = (p: Promotion) => (p.type === 'percentual' ? `−${formatBp(p.value)}` : p.type === 'valor_off' ? `−${formatBRL(p.value)}` : `por ${formatBRL(p.value)}`);

function statusView(p: Promotion, now: string): { label: string; tone: 'ok' | 'warn' | 'neutral' | 'danger' | 'solid' } {
  if (p.status === 'ativa') {
    if (isPromoActive(p, now)) return { label: 'Vigente', tone: 'ok' };
    if (p.startsAt > now) return { label: 'Agendada', tone: 'solid' };
    return { label: 'Vencida', tone: 'neutral' };
  }
  return { label: PROMO_STATUS_LABEL[p.status], tone: p.status === 'pausada' ? 'warn' : 'neutral' };
}

export function PromocoesPage() {
  const { operator, settings, toast, fail, confirm, requestOwner, isAdmin } = useApp();
  const promos = useLiveQuery(() => db.promotions.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const { bySku } = useCatalog();
  const [tab, setTab] = useState<'atuais' | 'anteriores'>('atuais');
  const [edit, setEdit] = useState<Promotion | null>(null);
  const [hist, setHist] = useState<Promotion | null>(null);
  const now = new Date().toISOString();
  const current = promos.filter((p) => p.status !== 'encerrada' && !(p.status === 'ativa' && p.endsAt <= now));
  const past = promos.filter((p) => !current.includes(p));
  const list = tab === 'atuais' ? current : past;
  const vigentes = promos.filter((p) => isPromoActive(p, now));

  /** Salva tratando o alerta de margem mínima com a senha da proprietária. */
  const persist = async (p: Promotion, action: () => (pw?: string) => Promise<unknown>) => {
    const run = action();
    try {
      await run();
      return true;
    } catch (e) {
      if (e instanceof BusinessError && e.message === 'BELOW_MARGIN') {
        const rows = promoMargins(p, p.skuIds.map((id) => bySku.get(id)?.sku).filter(Boolean).map((s) => s!), settings.minMarginBp).filter((r) => r.belowMin);
        const r = await confirm({
          title: 'Promoção abaixo da margem mínima',
          danger: true,
          confirmLabel: 'Continuar com autorização',
          message: (
            <div className="stack">
              <Alert tone="danger" icon={<AlertTriangle size={18} />}>{rows.length} item(ns) ficam abaixo da margem mínima de {formatBp(settings.minMarginBp)} com esta promoção. É necessária a autorização da proprietária.</Alert>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Item</th><th className="num">Custo</th><th className="num">Preço</th><th className="num">Promo</th><th className="num">Margem</th></tr></thead>
                  <tbody>{rows.map((x) => <tr key={x.skuId}><td className="small">{bySku.get(x.skuId)?.label}</td><td className="num">{formatBRL(x.costCents)}</td><td className="num">{formatBRL(x.priceCents)}</td><td className="num">{formatBRL(x.promoCents)}</td><td className="num"><Badge tone="danger">{x.marginBp === null ? '—' : formatBp(x.marginBp)}</Badge></td></tr>)}</tbody>
                </table>
              </div>
            </div>
          ),
        });
        if (!r) return false;
        // A senha é verificada no diálogo e de novo no serviço.
        const pw = await requestOwner(`Ativar a campanha "${p.name}" abaixo da margem mínima de ${formatBp(settings.minMarginBp)}.`);
        if (!pw) return false;
        try {
          await run(pw);
          return true;
        } catch (e2) {
          fail(e2);
          return false;
        }
      }
      fail(e);
      return false;
    }
  };

  return (
    <>
      <div className="grid cols-4 keep-2">
        <Stat label="Vigentes agora" value={vigentes.length} icon={<BadgePercent size={18} />} />
        <Stat label="Produtos em promoção" value={new Set(vigentes.flatMap((p) => p.skuIds)).size} />
        <Stat label="Pausadas / rascunho" value={promos.filter((p) => p.status === 'pausada' || p.status === 'rascunho').length} />
        <Stat label="Encerradas" value={past.length} />
      </div>
      <Card
        title="Campanhas promocionais"
        sub={`Promoções não se somam entre si nem com descontos manuais${settings.allowPromoStacking ? ' (acúmulo com desconto manual HABILITADO nas configurações)' : ''}.`}
        actions={isAdmin && <Button variant="primary" onClick={() => setEdit(emptyPromotion(operator!.id))}><Plus size={16} /> Nova campanha</Button>}
      >
        <Tabs value={tab} onChange={setTab} items={[{ value: 'atuais', label: `Atuais (${current.length})` }, { value: 'anteriores', label: `Anteriores (${past.length})` }]} />
        {list.length === 0 ? <Empty icon={<BadgePercent size={26} />} title={tab === 'atuais' ? 'Nenhuma campanha atual' : 'Nenhuma campanha anterior'} /> : (
          <div className="table-wrap mt">
            <table className="table">
              <thead><tr><th>Campanha</th><th>Regra</th><th>Itens</th><th>Vigência</th><th>Situação</th><th></th></tr></thead>
              <tbody>
                {list.map((p) => {
                  const sv = statusView(p, now);
                  return (
                    <tr key={p.id}>
                      <td className="strong small">{p.name}{p.belowMinMarginAuthorized && <div><Badge tone="warn">abaixo da margem – autorizada</Badge></div>}</td>
                      <td className="small">{TYPE_LABEL[p.type]} <b>{describe(p)}</b></td>
                      <td className="small">{p.skuIds.length}</td>
                      <td className="small">{fmtDateTime(p.startsAt)}<div className="tiny muted">até {fmtDateTime(p.endsAt)}</div></td>
                      <td><Badge tone={sv.tone}>{sv.label}</Badge></td>
                      <td>
                        <div className="row nowrap" style={{ gap: 4 }}>
                          {isAdmin && p.status !== 'encerrada' && (
                            <>
                              {p.status !== 'ativa' && <Button size="sm" variant="primary" onClick={async () => { if (await persist(p, () => (pw) => setPromotionStatus(operator!.id, p.id, 'ativa', pw))) toast('success', 'Campanha ativada.'); }}><Play size={14} /> Ativar</Button>}
                              {p.status === 'ativa' && <Button size="sm" onClick={async () => { await setPromotionStatus(operator!.id, p.id, 'pausada').catch(fail); }}><Pause size={14} /> Pausar</Button>}
                              <Button size="sm" variant="ghost" onClick={() => setEdit(p)}>Editar</Button>
                              <Button size="sm" variant="ghost" icon title="Encerrar" aria-label="Encerrar" onClick={async () => {
                                const r = await confirm({ title: 'Encerrar campanha', message: `Encerrar "${p.name}"? Ela deixa de valer e não pode ser reaberta (fica no histórico).`, danger: true, confirmLabel: 'Encerrar' });
                                if (r) await setPromotionStatus(operator!.id, p.id, 'encerrada').catch(fail);
                              }}><Square size={14} /></Button>
                            </>
                          )}
                          <Button size="sm" variant="ghost" icon aria-label="Histórico" onClick={() => setHist(p)}><History size={15} /></Button>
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
      {edit && <PromoEditor promo={edit} onClose={() => setEdit(null)} onSave={async (p) => { if (await persist(p, () => (pw) => savePromotion(operator!.id, p, pw))) { toast('success', 'Campanha salva.'); setEdit(null); } }} />}
      {hist && (
        <Modal title={`Histórico – ${hist.name}`} onClose={() => setHist(null)}>
          <div className="stack">
            <dl className="kv card flat tight">
              <dt>Regra</dt><dd>{TYPE_LABEL[hist.type]} {describe(hist)}</dd>
              <dt>Vigência</dt><dd>{fmtDateTime(hist.startsAt)} – {fmtDateTime(hist.endsAt)}</dd>
              <dt>Itens</dt><dd>{hist.skuIds.map((id) => bySku.get(id)?.label ?? '(removido)').join(', ')}</dd>
            </dl>
            {hist.history.map((h, i) => (
              <div key={i} className="list-item small"><div className="grow">{fmtDateTime(h.at)} · {h.action}{h.notes && <div className="tiny muted">{h.notes}</div>}</div></div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

function PromoEditor({ promo, onClose, onSave }: { promo: Promotion; onClose: () => void; onSave: (p: Promotion) => void }) {
  const { settings } = useApp();
  const { list, bySku } = useCatalog();
  const [p, setP] = useState<Promotion>(promo);
  const [q, setQ] = useState('');
  const [pctText, setPctText] = useState(promo.type === 'percentual' ? String(promo.value / 100).replace('.', ',') : '10');
  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? list.filter((e) => e.search.includes(t)) : list).filter((e) => e.sku.active && e.product.active).slice(0, 30);
  }, [q, list]);
  const margins = promoMargins(p, p.skuIds.map((id) => bySku.get(id)?.sku).filter(Boolean).map((s) => s!), settings.minMarginBp);
  const below = margins.filter((m) => m.belowMin);
  const toggle = (id: string) => setP({ ...p, skuIds: p.skuIds.includes(id) ? p.skuIds.filter((x) => x !== id) : [...p.skuIds, id] });
  return (
    <Modal title={promo.history.length ? 'Editar campanha' : 'Nova campanha'} size="wide" onClose={onClose} footer={
      <>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button onClick={() => onSave({ ...p, status: p.status === 'ativa' ? 'ativa' : p.status })}>Salvar{p.status === 'rascunho' ? ' como rascunho' : ''}</Button>
        {p.status !== 'ativa' && <Button variant="primary" onClick={() => onSave({ ...p, status: 'ativa' })}><Play size={16} /> Salvar e ativar</Button>}
      </>
    }>
      <div className="stack">
        <div className="grid cols-2">
          <Field label="Nome da campanha"><Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} autoFocus placeholder="Ex.: Semana do café" /></Field>
          <Field label="Tipo">
            <Select value={p.type} onChange={(v) => setP({ ...p, type: v as Promotion['type'], value: v === 'percentual' ? parsePercentToBp(pctText) ?? 1000 : 0 })}>
              {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          {p.type === 'percentual' ? (
            <Field label="Desconto (%)"><Input className="num" inputMode="decimal" value={pctText} onChange={(e) => { setPctText(e.target.value); const v = parsePercentToBp(e.target.value); if (v != null) setP({ ...p, value: v }); }} /></Field>
          ) : (
            <Field label={p.type === 'valor_off' ? 'Desconto por unidade (R$)' : 'Preço promocional por unidade'}><MoneyInput value={p.value} onChange={(v) => setP({ ...p, value: v })} /></Field>
          )}
          <div />
          <Field label="Início"><Input type="datetime-local" value={toLocalInput(p.startsAt)} onChange={(e) => e.target.value && setP({ ...p, startsAt: fromLocalInput(e.target.value) })} /></Field>
          <Field label="Fim"><Input type="datetime-local" value={toLocalInput(p.endsAt)} onChange={(e) => e.target.value && setP({ ...p, endsAt: fromLocalInput(e.target.value) })} /></Field>
        </div>
        <strong className="small">Produtos e variações participantes ({p.skuIds.length})</strong>
        <div className="input-icon"><Search size={18} /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto, variação ou código" /></div>
        <div className="row" style={{ gap: 6, maxHeight: 160, overflow: 'auto' }}>
          {found.map((e) => (
            <button key={e.sku.id} className={'chip' + (p.skuIds.includes(e.sku.id) ? ' active' : '')} onClick={() => toggle(e.sku.id)}>{e.label}</button>
          ))}
        </div>
        {margins.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Item</th><th className="num">Custo</th><th className="num">Preço</th><th className="num">Promo</th><th className="num">Margem</th><th></th></tr></thead>
              <tbody>
                {margins.map((m) => (
                  <tr key={m.skuId}>
                    <td className="small">{bySku.get(m.skuId)?.label}</td>
                    <td className="num">{formatBRL(m.costCents)}</td>
                    <td className="num">{formatBRL(m.priceCents)}</td>
                    <td className="num strong">{formatBRL(m.promoCents)}</td>
                    <td className="num"><Badge tone={m.belowMin ? 'danger' : 'ok'}>{m.marginBp === null ? '—' : formatBp(m.marginBp)}</Badge></td>
                    <td><Button size="sm" variant="ghost" onClick={() => toggle(m.skuId)}>Remover</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {below.length > 0 && <Alert tone="danger" icon={<AlertTriangle size={18} />}>{below.length} item(ns) ficam abaixo da margem mínima de {formatBp(settings.minMarginBp)}. Para ativar, será exigida a senha da proprietária.</Alert>}
        <Field label="Observações"><Input value={p.notes} onChange={(e) => setP({ ...p, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export type { PromoStatus };
