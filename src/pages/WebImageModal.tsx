// Escolher imagem da web para um produto: colar, arrastar ou informar o link.
// A imagem é reduzida e guardada no aparelho, como uma foto enviada do computador.
import { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, ExternalLink, Globe, Link2 } from 'lucide-react';
import { Alert, Button, Field, Input, Modal } from '../ui/kit';

const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

function fileFrom(blob: Blob, name = 'imagem-web'): File {
  const ext = (blob.type.split('/')[1] || 'img').replace('jpeg', 'jpg');
  return new File([blob], `${name}.${ext}`, { type: blob.type });
}

/** Baixa a imagem: primeiro direto (quando o site permite); senão pela função da Vercel. */
export async function downloadImage(rawUrl: string): Promise<File> {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new Error('Link inválido. Copie o endereço completo da imagem (começando com https://).');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Use um link http ou https.');
  try {
    const r = await fetch(url.href, { mode: 'cors', credentials: 'omit' });
    const type = (r.headers.get('content-type') || '').split(';')[0];
    if (r.ok && OK_TYPES.includes(type)) return fileFrom(await r.blob());
  } catch {
    /* site bloqueia o download direto: tenta pela função */
  }
  let r: Response;
  try {
    r = await fetch(`/api/imagem?url=${encodeURIComponent(url.href)}`);
  } catch {
    throw new Error('Sem conexão com a internet para baixar a imagem.');
  }
  const type = (r.headers.get('content-type') || '').split(';')[0];
  if (!r.ok || !OK_TYPES.includes(type)) {
    let msg = 'Não foi possível baixar a imagem por este link.';
    try {
      const j = await r.json();
      if (j?.error) msg = j.error;
    } catch {
      if (r.status === 404) msg = 'O download por link só funciona na versão publicada. Copie e cole a imagem.';
    }
    throw new Error(msg);
  }
  return fileFrom(await r.blob());
}

export function WebImageModal({ query, onClose, onPick }: { query: string; onClose: () => void; onPick: (f: File) => void }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [over, setOver] = useState(false);
  const done = useRef(false);

  const finish = (f: File) => {
    if (done.current) return;
    done.current = true;
    onPick(f);
    onClose();
  };
  const fromUrl = async (u: string) => {
    setErr('');
    setBusy(true);
    try {
      finish(await downloadImage(u));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // Ctrl+V / colar em qualquer lugar da janela.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'));
      const f = item?.getAsFile();
      if (f) {
        e.preventDefault();
        finish(f);
        return;
      }
      const text = e.clipboardData?.getData('text/plain')?.trim() ?? '';
      if (/^https?:\/\//i.test(text) && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        setLink(text);
        void fromUrl(text);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pasteButton = async () => {
    setErr('');
    try {
      if (!navigator.clipboard?.read) throw new Error('Este navegador não permite ler a área de transferência por botão. Use Ctrl+V (ou toque e segure → Colar).');
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith('image/'));
        if (type) return finish(fileFrom(await it.getType(type)));
      }
      const text = (await navigator.clipboard.readText?.())?.trim() ?? '';
      if (/^https?:\/\//i.test(text)) {
        setLink(text);
        return fromUrl(text);
      }
      throw new Error('Não há imagem copiada. No site, clique com o botão direito na imagem → "Copiar imagem".');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Não foi possível colar. Use Ctrl+V.');
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
    if (f) return finish(f);
    const uri = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    const html = e.dataTransfer.getData('text/html');
    const src = html.match(/<img[^>]+src="([^"]+)"/i)?.[1];
    const u = (src && /^https?:/i.test(src) ? src : uri).split('\n')[0].trim();
    if (/^https?:\/\//i.test(u)) {
      setLink(u);
      void fromUrl(u);
    } else setErr('Não reconheci uma imagem no que foi arrastado.');
  };

  const q = query.trim();
  return (
    <Modal title="Imagem da web" icon={<Globe size={18} />} onClose={onClose} footer={<Button variant="ghost" onClick={onClose}>Cancelar</Button>}>
      <div className="stack">
        <div className="card flat tight stack">
          <div className="strong small">1. Encontre a imagem</div>
          <div className="row">
            <Button size="sm" onClick={() => window.open(`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q || 'produto')}`, '_blank', 'noopener')}>
              <ExternalLink size={14} /> Buscar no Google Imagens{q ? `: “${q.length > 40 ? q.slice(0, 40) + '…' : q}”` : ''}
            </Button>
          </div>
          <span className="tiny muted">Abra a imagem desejada e clique com o botão direito → <b>Copiar imagem</b> (no celular: toque e segure → Copiar).</span>
        </div>

        <div
          className={`drop-zone${over ? ' over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          <div className="strong small">2. Cole ou arraste aqui</div>
          <Button variant="primary" onClick={pasteButton} loading={busy}><ClipboardPaste size={16} /> Colar imagem</Button>
          <span className="tiny muted">Ou pressione <b>Ctrl+V</b>, ou arraste a imagem de outra aba para este quadro.</span>
        </div>

        <Field label="Ou cole o link da imagem" hint="O endereço da própria imagem (clique com o botão direito → “Copiar endereço da imagem”).">
          <div className="row nowrap">
            <div className="input-icon grow">
              <Link2 size={18} />
              <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…/imagem.jpg" onKeyDown={(e) => e.key === 'Enter' && link && fromUrl(link)} />
            </div>
            <Button onClick={() => fromUrl(link)} disabled={!link.trim()} loading={busy}>Baixar</Button>
          </div>
        </Field>

        {err && <Alert tone="danger">{err}</Alert>}
        <Alert tone="info">Use imagens que você tem direito de usar (do fabricante, do fornecedor ou suas). A imagem é reduzida e guardada só neste aparelho.</Alert>
      </div>
    </Modal>
  );
}
