// Leitura de código de barras pela câmera do celular/tablet.
// Usa o BarcodeDetector nativo quando disponível; senão carrega o ZXing sob demanda (código local, sem rede).
import { useEffect, useRef, useState } from 'react';
import { CameraOff, Keyboard } from 'lucide-react';
import { Alert, Button, Input, Modal } from '../../ui/kit';

interface Props {
  onClose: () => void;
  onCode: (code: string) => void;
}

type DetectorLike = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

export function CameraScanner({ onClose, onCode }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const [manual, setManual] = useState('');
  const [status, setStatus] = useState('Solicitando permissão da câmera…');
  const done = useRef(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopZxing: (() => void) | null = null;
    const finish = (code: string) => {
      if (done.current) return;
      done.current = true;
      navigator.vibrate?.(80);
      onCode(code);
    };
    (async () => {
      if (!window.isSecureContext) {
        setError('A câmera só funciona em conexão segura (https) ou em localhost. Use a busca manual abaixo.');
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Este navegador não oferece acesso à câmera. Use a busca manual.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch (e) {
        const name = (e as Error).name;
        setError(name === 'NotAllowedError' ? 'Permissão da câmera negada. Libere o acesso nas configurações do navegador ou digite o código.' : 'Não foi possível abrir a câmera (' + name + '). Digite o código manualmente.');
        return;
      }
      const v = video.current!;
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => DetectorLike }).BarcodeDetector;
      if (BD) {
        setStatus('Aponte para o código de barras');
        const det = new BD({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'] });
        const tick = async () => {
          if (done.current) return;
          try {
            const r = await det.detect(v);
            if (r[0]?.rawValue) return finish(r[0].rawValue);
          } catch {
            /* quadro não pronto */
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } else {
        setStatus('Carregando leitor…');
        try {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          const reader = new BrowserMultiFormatReader();
          setStatus('Aponte para o código de barras');
          const controls = await reader.decodeFromVideoElement(v, (res) => {
            if (res) finish(res.getText());
          });
          stopZxing = () => controls.stop();
        } catch {
          setError('Leitor de código indisponível neste aparelho. Digite o código.');
        }
      }
    })();
    return () => {
      done.current = true;
      cancelAnimationFrame(raf);
      stopZxing?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);

  return (
    <Modal title="Ler código pela câmera" onClose={onClose}>
      <div className="stack">
        {error ? (
          <Alert tone="warn" icon={<CameraOff size={18} />}>
            {error}
          </Alert>
        ) : (
          <>
            <div className="camera-box">
              <video ref={video} playsInline muted />
              <div className="frame" />
              <div className="laser" />
            </div>
            <p className="muted small center">{status}</p>
          </>
        )}
        <form
          className="row nowrap"
          onSubmit={(e) => {
            e.preventDefault();
            if (manual.trim()) onCode(manual.trim());
          }}
        >
          <div className="input-icon grow">
            <Keyboard size={18} />
            <Input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Ou digite o código" inputMode="numeric" />
          </div>
          <Button type="submit" variant="primary">
            Buscar
          </Button>
        </form>
      </div>
    </Modal>
  );
}
