// Comprovante de venda NÃO FISCAL (cupom), em formato de bobina 80 mm.
// Imprime só o comprovante (numa janela de impressão própria), não a tela do sistema.
import { db } from '../data/db';
import type { Payment, Sale, StoreSettings } from '../domain/types';
import { formatBRL, formatQty } from '../domain/money';

export interface ReceiptData {
  settings: StoreSettings;
  sale: Sale;
  payments: Payment[];
  operatorName: string;
  customerName: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const money = (c: number) => formatBRL(c).replace(/\u00a0/g, ' ');
const pad = (n: number) => String(n).padStart(2, '0');
function dateTime(iso: string) {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function cnpjFmt(c: string) {
  const d = c.replace(/\D/g, '');
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : c;
}
const line = (left: string, right: string, cls = '') => `<div class="lr ${cls}"><span>${left}</span><span>${right}</span></div>`;

export function receiptHtml(d: ReceiptData): string {
  const { settings: st, sale } = d;
  const company = [
    `<div class="c b big">${esc(st.storeName || 'Loja')}</div>`,
    st.legalName && st.legalName !== st.storeName ? `<div class="c">${esc(st.legalName)}</div>` : '',
    st.cnpj ? `<div class="c">CNPJ ${esc(cnpjFmt(st.cnpj))}${st.ie ? ` · IE ${esc(st.ie)}` : ''}</div>` : '',
    st.address ? `<div class="c">${esc(st.address)}</div>` : '',
    st.city || st.uf ? `<div class="c">${esc([st.city, st.uf].filter(Boolean).join(' - '))}</div>` : '',
    st.phone ? `<div class="c">Tel.: ${esc(st.phone)}</div>` : '',
  ].join('');

  const orig = (i: Sale['items'][number]) => i.originalUnitPriceCents ?? i.unitPriceCents;
  const manual = (i: Sale['items'][number]) => Math.max(0, i.discountCents - (i.saleDiscountShareCents ?? 0));
  const items = sale.items
    .map((i, n) => {
      const name = `${i.name}${i.variantName ? ` ${i.variantName}` : ''}`;
      const gross = Math.round(orig(i) * i.qty);
      let html = `<div class="item"><div>${String(n + 1).padStart(3, '0')} ${i.internalCode ? esc(i.internalCode) + ' ' : ''}${esc(name)}</div>`;
      html += line(`&nbsp;&nbsp;${esc(formatQty(i.qty))} x ${money(orig(i))}`, money(gross));
      if ((i.promoDiscountCents ?? 0) > 0) html += line(`&nbsp;&nbsp;Promoção${i.promoName ? ' ' + esc(i.promoName) : ''}`, `-${money(i.promoDiscountCents ?? 0)}`, 's');
      else if (orig(i) !== i.unitPriceCents) html += line(`&nbsp;&nbsp;Preço praticado ${money(i.unitPriceCents)}`, `-${money(gross - Math.round(i.unitPriceCents * i.qty))}`, 's');
      if (manual(i) > 0) html += line('&nbsp;&nbsp;Desconto no item', `-${money(manual(i))}`, 's');
      if (i.returnedQty > 0) html += `<div class="s">&nbsp;&nbsp;Devolvido: ${esc(formatQty(i.returnedQty))}</div>`;
      return html + '</div>';
    })
    .join('');

  const qtyTotal = sale.items.reduce((a, i) => a + i.qty, 0);
  const itemsGross = sale.items.reduce((a, i) => a + Math.round(orig(i) * i.qty), 0);
  const priceCuts = sale.items.reduce((a, i) => a + Math.round(orig(i) * i.qty) - Math.round(i.unitPriceCents * i.qty), 0);
  const itemDiscounts = sale.items.reduce((a, i) => a + manual(i), 0);
  const saleDiscount = Math.max(0, sale.discountCents - itemDiscounts);

  const pays = d.payments
    .filter((p) => p.status === 'ativo')
    .map((p) => {
      const label = `${p.methodName}${p.installments > 1 ? ` (${p.installments}x)` : ''}${p.payerLabel ? ` - ${p.payerLabel}` : ''}`;
      let h = line(esc(label), money(p.amountCents));
      if (p.kind === 'dinheiro' && p.tenderedCents > p.amountCents) h += line('&nbsp;&nbsp;Valor recebido', money(p.tenderedCents), 's');
      return h;
    })
    .join('');

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Venda ${sale.number}</title><style>
@page { size: 80mm auto; margin: 3mm; }
* { box-sizing: border-box; }
body { margin: 0 auto; width: 74mm; font: 11px/1.35 'Courier New', ui-monospace, monospace; color: #000; }
.c { text-align: center; } .b { font-weight: 700; } .big { font-size: 14px; }
.s { font-size: 10px; }
.hr { border-top: 1px dashed #000; margin: 5px 0; }
.lr { display: flex; justify-content: space-between; gap: 6px; }
.lr span:first-child { overflow-wrap: anywhere; }
.lr span:last-child { white-space: nowrap; }
.item { margin-bottom: 3px; }
.total { font-size: 14px; font-weight: 700; margin: 3px 0; }
.cancel { border: 2px solid #000; text-align: center; font-weight: 700; padding: 4px; margin: 6px 0; }
</style></head><body>
${company}
<div class="hr"></div>
<div class="c b">CUPOM NÃO FISCAL</div>
<div class="c s">Não é documento fiscal · sem valor fiscal</div>
<div class="hr"></div>
${line(`Venda nº <b>${sale.number}</b>`, esc(dateTime(sale.completedAt || sale.createdAt)))}
${line('Operador: ' + esc(d.operatorName || '-'), esc(sale.terminal || ''))}
${d.customerName ? `<div>Cliente: ${esc(d.customerName)}</div>` : ''}
${sale.status === 'cancelada' ? `<div class="cancel">VENDA CANCELADA${sale.canceledAt ? ' EM ' + esc(dateTime(sale.canceledAt)) : ''}</div>` : ''}
<div class="hr"></div>
<div class="lr b"><span>ITEM DESCRIÇÃO</span><span>VALOR</span></div>
<div class="s">&nbsp;&nbsp;QTD x VL. UNIT.</div>
<div class="hr"></div>
${items}
<div class="hr"></div>
${line(`Qtd. de itens: ${sale.items.length}`, `Volumes: ${esc(formatQty(qtyTotal))}`, 's')}
${line('Subtotal', money(itemsGross))}
${priceCuts > 0 ? line('Promoções / preço especial', `-${money(priceCuts)}`) : ''}
${itemDiscounts > 0 ? line('Descontos nos itens', `-${money(itemDiscounts)}`) : ''}
${saleDiscount > 0 ? line('Desconto na venda', `-${money(saleDiscount)}`) : ''}
${line('TOTAL', money(sale.totalCents), 'total')}
<div class="hr"></div>
<div class="b">FORMA DE PAGAMENTO</div>
${pays || '<div class="s">-</div>'}
${sale.fiadoCents > 0 ? line('Fiado (conta do cliente)', money(sale.fiadoCents)) : ''}
${sale.changeCents > 0 ? line('<b>Troco</b>', `<b>${money(sale.changeCents)}</b>`) : ''}
<div class="hr"></div>
<div class="c">Obrigado pela preferência!</div>
<div class="c s">${esc(dateTime(new Date().toISOString()))} · impresso</div>
</body></html>`;
}

export async function loadReceiptData(saleId: string): Promise<ReceiptData> {
  const sale = await db.sales.get(saleId);
  if (!sale) throw new Error('Venda não encontrada.');
  const [settings, payments, operator, customer] = await Promise.all([
    db.settings.get('store'),
    db.payments.where('saleId').equals(saleId).toArray(),
    sale.operatorId ? db.operators.get(sale.operatorId) : undefined,
    sale.customerId ? db.customers.get(sale.customerId) : undefined,
  ]);
  if (!settings) throw new Error('Configurações da loja não encontradas.');
  payments.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return { settings, sale, payments, operatorName: operator?.name ?? '', customerName: customer?.name ?? '' };
}

/** Abre a impressão só do comprovante (iframe próprio). */
export async function printReceipt(saleId: string) {
  const html = receiptHtml(await loadReceiptData(saleId));
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  await new Promise((r) => setTimeout(r, 150));
  const w = frame.contentWindow!;
  const cleanup = () => setTimeout(() => frame.remove(), 500);
  w.addEventListener('afterprint', cleanup, { once: true });
  w.focus();
  w.print();
  setTimeout(() => frame.isConnected && frame.remove(), 60_000);
}
