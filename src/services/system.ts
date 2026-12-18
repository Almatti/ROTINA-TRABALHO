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
    // A loja recebe só dinheiro, débito, crédito e Pix: desativa (uma vez) depósito/transferência.
    // Não apaga, porque pagamentos antigos apontam para a forma; pode ser reativada em Configurações.
    if (!(await db.meta.get('fix.semTransferencia'))) {
      for (const m of await db.paymentMethods.toArray()) if (!m.system && m.active && (m.kind === 'transferencia' || m.kind === 'outro')) await db.paymentMethods.update(m.id, { active: false });
      await db.meta.put({ key: 'fix.semTransferencia', value: 1 });
    }
    await ensureOwnerSecret();
  });
}
