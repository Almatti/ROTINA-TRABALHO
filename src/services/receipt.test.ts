import { describe, expect, it } from 'vitest';
import { receiptHtml } from './receipt';
import type { Payment, Sale, StoreSettings } from '../domain/types';

describe('cupom não fiscal', () => {
  it('lista empresa, itens, descontos, pagamentos e troco', () => {
    const settings = { storeName: 'Loja Exemplo', legalName: 'Exemplo Comércio Ltda', cnpj: '11222333000181', ie: '123', address: 'Rua A, 10', city: 'Cidade', uf: 'SP', phone: '(11) 0000-0000' } as StoreSettings;
    const sale = {
      id: 's1', number: 42, terminal: 'Caixa 1', status: 'concluida', createdAt: '2026-01-02T10:00:00Z', completedAt: '2026-01-02T10:00:00Z',
      items: [
        { id: 'a', name: 'Refrigerante', variantName: 'Lata', internalCode: 'R1', qty: 2, originalUnitPriceCents: 500, unitPriceCents: 450, promoName: 'Leve 2', promoDiscountCents: 100, discountCents: 0, saleDiscountShareCents: 0, totalCents: 900, returnedQty: 0 },
        { id: 'b', name: 'Chiclete', qty: 1, originalUnitPriceCents: 300, unitPriceCents: 300, discountCents: 50, saleDiscountShareCents: 20, totalCents: 250, returnedQty: 0 },
      ],
      discountCents: 50, totalCents: 1150, fiadoCents: 0, changeCents: 850,
    } as unknown as Sale;
    const payments = [{ id: 'p', methodName: 'Dinheiro', kind: 'dinheiro', amountCents: 1150, tenderedCents: 2000, installments: 1, status: 'ativo', createdAt: 'x' }] as unknown as Payment[];
    const html = receiptHtml({ settings, sale, payments, operatorName: 'Ana', customerName: '' });
    expect(html).toContain('CUPOM NÃO FISCAL');
    expect(html).toContain('11.222.333/0001-81');
    expect(html).toContain('Refrigerante Lata');
    expect(html).toContain('Promoção Leve 2');
    expect(html).toContain('Desconto no item');
    expect(html).toContain('Desconto na venda');
    expect(html).toContain('Dinheiro');
    expect(html).toContain('Troco');
    expect(html.replace(/\s+/g, ' ')).toMatch(/TOTAL<\/span><span>R\$ 11,50/);
  });
});
