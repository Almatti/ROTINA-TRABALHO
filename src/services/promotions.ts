// Campanhas promocionais: cadastro, ativação, pausa, encerramento e histórico.
// Promoção que deixa algum SKU abaixo da margem mínima só é ativada com a senha da proprietária.
import { db, uid } from '../data/db';
import type { Promotion, PromoStatus } from '../domain/types';
import { nowISO } from '../domain/dates';
import { formatBRL, formatBp } from '../domain/money';
import { promoMargins } from '../domain/promo';
import { audit, BusinessError, getSettings } from './core';
import { verifyOwnerPassword } from './authz';

export const PROMO_STATUS_LABEL: Record<PromoStatus, string> = { rascunho: 'Rascunho', ativa: 'Ativa', pausada: 'Pausada', encerrada: 'Encerrada' };

export function emptyPromotion(operatorId: string): Promotion {
  const t = nowISO();
  const end = new Date(Date.now() + 7 * 86400000).toISOString();
  return { id: uid(), name: '', skuIds: [], type: 'percentual', value: 1000, startsAt: t, endsAt: end, status: 'rascunho', belowMinMarginAuthorized: false, notes: '', createdBy: operatorId, createdAt: t, updatedAt: t, history: [] };
}

function validate(p: Promotion) {
  if (!p.name.trim()) throw new BusinessError('Informe o nome da campanha.');
  if (!p.skuIds.length) throw new BusinessError('Selecione ao menos um produto/variação.');
  if (!(p.value > 0)) throw new BusinessError('Informe o desconto ou o preço promocional.');
  if (p.type === 'percentual' && p.value >= 10000) throw new BusinessError('Percentual deve ser menor que 100%.');
  if (!(p.startsAt < p.endsAt)) throw new BusinessError('O fim da vigência deve ser depois do início.');
}

/** SKUs que ficariam abaixo da margem mínima com esta promoção. */
export async function belowMarginRows(p: Promotion) {
  const settings = await getSettings();
  const skus = await db.skus.bulkGet(p.skuIds);
  return promoMargins(p, skus.filter(Boolean).map((s) => s!), settings.minMarginBp).filter((r) => r.belowMin);
}

/**
 * Salva a campanha. Se o status final for 'ativa' e algum SKU ficar abaixo da margem mínima,
 * exige a senha da proprietária (verificada aqui, no serviço).
 */
export async function savePromotion(operatorId: string, input: Promotion, ownerPassword?: string): Promise<Promotion> {
  validate(input);
  const prev = await db.promotions.get(input.id);
  if (prev?.status === 'encerrada') throw new BusinessError('Campanha encerrada não pode ser alterada. Crie uma nova.');
  const settings = await getSettings();
  const below = input.status === 'ativa' ? await belowMarginRows(input) : [];
  let authorized = input.status === 'ativa' ? false : input.belowMinMarginAuthorized;
  if (below.length) {
    if (!ownerPassword) throw new BusinessError('BELOW_MARGIN');
    if (!(await verifyOwnerPassword(ownerPassword, { operatorId, why: `promoção "${input.name}" abaixo da margem mínima` }))) throw new BusinessError('Senha de autorização incorreta.');
    authorized = true;
  }
  const t = nowISO();
  const action = !prev ? 'criada' : prev.status !== input.status ? `status: ${PROMO_STATUS_LABEL[prev.status]} → ${PROMO_STATUS_LABEL[input.status]}` : 'editada';
  const row: Promotion = {
    ...input,
    name: input.name.trim(),
    belowMinMarginAuthorized: authorized,
    updatedAt: t,
    createdAt: prev?.createdAt ?? input.createdAt,
    history: [...(prev?.history ?? []), { at: t, operatorId, action, notes: below.length ? `Autorizada abaixo da margem mínima (${formatBp(settings.minMarginBp)}) em ${below.length} item(ns)` : '' }],
  };
  await db.transaction('rw', db.promotions, db.audit, async () => {
    await db.promotions.put(row);
    await audit(operatorId, 'promocao.' + (prev ? 'alterar' : 'criar'), 'promotion', row.id, `Campanha "${row.name}" ${action}`, {
      type: row.type,
      value: row.type === 'percentual' ? formatBp(row.value) : formatBRL(row.value),
      skus: row.skuIds.length,
      belowMargin: below.map((b) => ({ skuId: b.skuId, promo: b.promoCents, margin: b.marginBp })),
    });
  });
  return row;
}

export async function setPromotionStatus(operatorId: string, id: string, status: PromoStatus, ownerPassword?: string) {
  const p = await db.promotions.get(id);
  if (!p) throw new BusinessError('Campanha não encontrada.');
  if (p.status === 'encerrada') throw new BusinessError('Campanha já encerrada.');
  if (status === 'ativa' && p.endsAt <= nowISO()) throw new BusinessError('O período desta campanha já terminou. Ajuste as datas antes de ativar.');
  return savePromotion(operatorId, { ...p, status }, ownerPassword);
}
