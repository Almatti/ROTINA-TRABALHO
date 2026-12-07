// Saldo em haver (crédito do cliente). Leitura usada dentro e fora de transações.
import { db } from '../data/db';

export async function haverBalanceOf(customerId: string): Promise<number> {
  const rows = await db.credits.where('customerId').equals(customerId).toArray();
  return rows.reduce((a, r) => a + r.amountCents, 0);
}

export async function debtBalanceOf(customerId: string): Promise<number> {
  const rows = await db.receivables.where('customerId').equals(customerId).filter((r) => r.status === 'aberto').toArray();
  return rows.reduce((a, r) => a + r.balanceCents, 0);
}
