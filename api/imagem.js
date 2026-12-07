// Função da Vercel: baixa uma imagem pública da web para o cadastro de produtos.
// Usada só quando o site de origem bloqueia o download direto pelo navegador (CORS).
// Proteções: apenas http/https, apenas imagens, até 5 MB, 8 s de limite,
// sem acesso a endereços internos/privados (inclusive após redirecionamentos).
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

function privateIp(ip) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

async function assertPublic(url) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Use um link http ou https.');
  if (url.username || url.password) throw new Error('Link inválido.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Endereço não permitido.');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error('Endereço não permitido.');
}

const fail = (status, message) => new Response(JSON.stringify({ error: message }), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function GET(request) {
  const raw = new URL(request.url).searchParams.get('url') || '';
  let url;
  try {
    url = new URL(raw);
  } catch {
    return fail(400, 'Link inválido.');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let res;
    for (let i = 0; ; i++) {
      await assertPublic(url);
      res = await fetch(url, { redirect: 'manual', signal: ctrl.signal, headers: { accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,image/*;q=0.8', 'user-agent': 'Mozilla/5.0 (compatible; PDV-Varejo/1.0)' } });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        if (i >= MAX_REDIRECTS) return fail(400, 'Redirecionamentos demais.');
        url = new URL(res.headers.get('location'), url);
        continue;
      }
      break;
    }
    if (!res.ok) return fail(502, `O site respondeu com erro (${res.status}).`);
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(type)) return fail(415, 'O link não é de uma imagem (JPG, PNG, WEBP, GIF ou AVIF). Abra a imagem e copie o endereço dela.');
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > MAX_BYTES) return fail(413, 'Imagem muito grande (máximo 5 MB).');
    const reader = res.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        ctrl.abort();
        return fail(413, 'Imagem muito grande (máximo 5 MB).');
      }
      chunks.push(value);
    }
    return new Response(new Blob(chunks, { type }), { status: 200, headers: { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  } catch (e) {
    if (e && e.name === 'AbortError') return fail(504, 'O site demorou demais para responder.');
    return fail(400, e && e.message ? e.message : 'Não foi possível baixar a imagem.');
  } finally {
    clearTimeout(timer);
  }
}
