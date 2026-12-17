import { describe, expect, it } from 'vitest';
import { contentBox } from './imageStandard';

function img(w: number, h: number, bg: number[], rect: { x: number; y: number; w: number; h: number }, fg = [200, 0, 0, 255]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const inside = x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
      d.set(inside ? fg : bg, (y * w + x) * 4);
    }
  return d;
}

describe('padronização de fotos', () => {
  it('acha o produto em fundo branco, transparente ou liso', () => {
    expect(contentBox(img(40, 60, [255, 255, 255, 255], { x: 10, y: 5, w: 8, h: 30 }), 40, 60)).toEqual({ x: 10, y: 5, w: 8, h: 30 });
    expect(contentBox(img(40, 40, [0, 0, 0, 0], { x: 2, y: 3, w: 4, h: 5 }), 40, 40)).toEqual({ x: 2, y: 3, w: 4, h: 5 });
    expect(contentBox(img(30, 30, [120, 200, 120, 255], { x: 5, y: 5, w: 10, h: 10 }, [20, 20, 120, 255]), 30, 30)).toEqual({ x: 5, y: 5, w: 10, h: 10 });
  });
  it('imagem toda em branco não tem conteúdo', () => {
    expect(contentBox(img(10, 10, [255, 255, 255, 255], { x: 0, y: 0, w: 0, h: 0 }), 10, 10)).toBeNull();
  });
});
