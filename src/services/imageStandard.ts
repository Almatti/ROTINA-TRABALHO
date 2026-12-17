// Padronização das fotos de produto: recorta as bordas vazias (fundo branco/transparente/uniforme),
// centraliza o produto num quadrado de fundo branco com a mesma margem para todas as fotos.
import { db } from '../data/db';
import { audit } from './core';

export const STD_SIZE = 600;
const MARGIN = 0.08; // 8% de respiro em cada lado

/** Caixa do conteúdo (ignora fundo parecido com a cor dos cantos, branco ou transparente). */
export function contentBox(data: Uint8ClampedArray, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  const px = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  };
  const corners = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)];
  const bg = corners.map((c) => (c[3] < 16 ? [255, 255, 255, 0] : c));
  const near = (a: number[], b: number[], tol: number) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= tol;
  // Os cantos só definem o fundo se forem parecidos entre si (fundo liso).
  const uniform = bg.every((c) => near(c, bg[0], 60));
  const isBg = (r: number, g: number, b: number, a: number) => {
    if (a < 16) return true;
    if (r > 238 && g > 238 && b > 238) return true;
    return uniform && near([r, g, b], bg[0], 48);
  };
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!isBg(data[i], data[i + 1], data[i + 2], data[i + 3])) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Gera a foto padronizada (quadrada, fundo branco, produto centralizado). */
export async function standardizeImage(source: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(source);
  const scale = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  const sw = Math.max(1, Math.round(bmp.width * scale));
  const sh = Math.max(1, Math.round(bmp.height * scale));
  const work = document.createElement('canvas');
  work.width = sw;
  work.height = sh;
  const wctx = work.getContext('2d', { willReadFrequently: true })!;
  wctx.drawImage(bmp, 0, 0, sw, sh);
  const box = contentBox(wctx.getImageData(0, 0, sw, sh).data, sw, sh) ?? { x: 0, y: 0, w: sw, h: sh };
  const out = document.createElement('canvas');
  out.width = STD_SIZE;
  out.height = STD_SIZE;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, STD_SIZE, STD_SIZE);
  const inner = STD_SIZE * (1 - 2 * MARGIN);
  const k = Math.min(inner / box.w, inner / box.h);
  const dw = box.w * k;
  const dh = box.h * k;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(work, box.x, box.y, box.w, box.h, (STD_SIZE - dw) / 2, (STD_SIZE - dh) / 2, dw, dh);
  return new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao processar imagem'))), 'image/webp', 0.88));
}

/** Padroniza todas as fotos já cadastradas (uma vez cada). */
export async function standardizeAllImages(operatorId: string, onProgress?: (done: number, total: number) => void) {
  const all = await db.images.toArray();
  const todo = all.filter((i) => !i.standardized && i.mime !== 'image/gif');
  let ok = 0;
  let failed = 0;
  for (const [n, img] of todo.entries()) {
    try {
      const blob = await standardizeImage(img.blob);
      await db.images.update(img.id, { blob, mime: blob.type || 'image/webp', size: blob.size, standardized: true });
      ok++;
    } catch {
      failed++;
    }
    onProgress?.(n + 1, todo.length);
  }
  if (ok) await audit(operatorId, 'imagem.padronizar', 'image', '', `${ok} foto(s) padronizada(s)${failed ? `, ${failed} com falha` : ''}`);
  return { ok, failed, skipped: all.length - todo.length };
}
