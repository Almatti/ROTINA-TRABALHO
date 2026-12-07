// Dados internos que precisam existir em qualquer banco (novo, antigo ou restaurado de backup).
import { db } from '../data/db';
import { HAVER_METHOD_ID, type PaymentMethod } from '../domain/types';
import { ensureOwnerSecret } from './authz';

export const HAVER_METHOD: PaymentMethod = {
  id: HAVER_METHOD_ID,
  name: 'Haver do cliente',
  kind: 'haver',
  physicalCash: false,
  usesAcquirer: false,
  allowsInstallments: false,
  active: true,
  order: 99,
  system: true,
};

export async function ensureSystemData() {
  await db.transaction('rw', db.paymentMethods, db.meta, async () => {
    if (!(await db.paymentMethods.get(HAVER_METHOD_ID))) await db.paymentMethods.put(HAVER_METHOD);
    await ensureOwnerSecret();
  });
}
