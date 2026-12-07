// Adiciona um código de barras não encontrado a um produto/variação existente.
import { useState } from 'react';
import { db } from '../../data/db';
import { useApp } from '../../app/context';
import { searchCatalog, useCatalog } from '../../app/hooks';
import { audit, BusinessError } from '../../services/core';
import { findByExactCode } from '../../services/products';
import { validGtin } from '../../domain/importers';
import { Alert, Button, Input, Modal, Thumb } from '../../ui/kit';
import { formatBRL } from '../../domain/money';

export function AttachCodeModal({ code, onClose, onDone }: { code: string; onClose: () => void; onDone: () => void }) {
  const { operator, toast, fail } = useApp();
  const { list } = useCatalog();
  const [q, setQ] = useState('');
  const res = searchCatalog(list, q).slice(0, 30);
  const attach = async (skuId: string) => {
    try {
      const dup = await findByExactCode(code);
      if (dup.length) throw new BusinessError(`O código já pertence a "${dup[0].label}".`);
      await db.transaction('rw', db.skus, db.audit, async () => {
        const s = await db.skus.get(skuId);
        if (!s) throw new BusinessError('Variação não encontrada.');
        await db.skus.update(skuId, { barcodes: [...s.barcodes, code], updatedAt: new Date().toISOString() });
        await audit(operator!.id, 'sku.codigo_adicionado', 'sku', skuId, `Código ${code} adicionado pelo PDV`);
      });
      toast('success', 'Código adicionado. Leia novamente para vender.');
      onDone();
    } catch (e) {
      fail(e);
    }
  };
  return (
    <Modal title={`Vincular código ${code}`} onClose={onClose} size="wide">
      <div className="stack">
        {/^\d+$/.test(code) && !validGtin(code) && <Alert tone="warn">Este código não parece um GTIN/EAN válido (dígito verificador). Confira antes de vincular.</Alert>}
        <Input autoFocus placeholder="Buscar o produto que recebe este código" value={q} onChange={(e) => setQ(e.target.value)} />
        {res.map((e) => (
          <div key={e.sku.id} className="list-item">
            <Thumb imageId={e.sku.imageId || e.product.imageId} />
            <div className="grow">
              <div className="strong small">{e.label}</div>
              <div className="tiny muted">{[e.sku.internalCode, ...e.sku.barcodes].filter(Boolean).join(' · ') || 'sem códigos'} · {formatBRL(e.sku.priceCents)}</div>
            </div>
            <Button size="sm" variant="primary" onClick={() => attach(e.sku.id)}>
              Vincular
            </Button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
