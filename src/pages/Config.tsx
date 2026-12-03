import { useRef, useState } from 'react';
import { Download, Upload, Trash2, HardDrive } from 'lucide-react';
import { exportBackup, importBackup, loadSeed, resetAll, setConfig, useConfig } from '../data/store';
import { seedData } from '../data/seed';
import { downloadBlob, fmtDateTime, today } from '../lib/format';
import { Card, Field, PageHeader, Select, toast } from '../components/ui';

export default function Config() {
  const cfg = useConfig();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [espaco, setEspaco] = useState<string>('');

  const backup = async (arquivos: boolean) => {
    setBusy(true);
    try {
      const blob = await exportBackup(arquivos);
      downloadBlob(blob, `painel360-backup-${today()}${arquivos ? '-completo' : ''}.json`);
      setConfig({ ultimoBackup: new Date().toISOString() });
      toast('Backup baixado');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Configurações" />
      <div className="grid grid-2">
        <Card title="Você e a empresa">
          <div className="form">
            <Field label="Seu nome">
              <input value={cfg.nomeUsuaria} onChange={(e) => setConfig({ nomeUsuaria: e.target.value })} />
            </Field>
            <Field label="Empresa">
              <input value={cfg.empresa} onChange={(e) => setConfig({ empresa: e.target.value })} />
            </Field>
            <Field label="Aparência">
              <Select value={cfg.tema} onChange={(v) => setConfig({ tema: v })} options={{ auto: 'Igual ao aparelho', claro: 'Claro', escuro: 'Escuro' }} />
            </Field>
          </div>
        </Card>

        <Card title="Backup (cópia de segurança)">
          <div className="col gap-s small">
            <p>
              Hoje seus dados ficam guardados <b>só neste navegador, neste aparelho</b>. Se limpar os dados do navegador ou trocar de celular, eles somem. Por isso, baixe um backup toda semana e guarde no Google Drive.
            </p>
            <p className="muted">Último backup: {cfg.ultimoBackup ? fmtDateTime(cfg.ultimoBackup) : 'nunca'}</p>
            <div className="row gap-s wrap">
              <button className="btn primary" disabled={busy} onClick={() => backup(true)}>
                <Download size={16} /> Backup completo (com imagens)
              </button>
              <button className="btn" disabled={busy} onClick={() => backup(false)}>
                <Download size={16} /> Só textos e números
              </button>
            </div>
            <p className="muted">Para passar tudo para outro aparelho: baixe o backup completo aqui, abra o sistema no outro aparelho e use “Restaurar backup”.</p>
            <div className="row gap-s wrap">
              <button className="btn" onClick={() => fileRef.current?.click()}>
                <Upload size={16} /> Restaurar backup
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  if (!window.confirm('Restaurar vai SUBSTITUIR tudo que está neste aparelho pelo conteúdo do backup. Continuar?')) return;
                  try {
                    setBusy(true);
                    await importBackup(await f.text());
                    toast('Backup restaurado');
                  } catch (err) {
                    alert('Não consegui ler esse arquivo: ' + String(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
              <button
                className="btn"
                onClick={async () => {
                  const est = await navigator.storage?.estimate?.();
                  setEspaco(est ? `${((est.usage ?? 0) / 1048576).toFixed(1)} MB usados de ~${((est.quota ?? 0) / 1048576 / 1024).toFixed(1)} GB disponíveis` : 'Não disponível neste navegador');
                }}
              >
                <HardDrive size={16} /> Ver espaço usado
              </button>
            </div>
            {espaco && <p className="muted">{espaco}</p>}
          </div>
        </Card>

        <Card title="Recomeçar">
          <p className="small muted mb">Apaga tudo deste aparelho. Faça um backup antes.</p>
          <div className="row gap-s wrap">
            <button
              className="btn danger"
              onClick={async () => {
                if (!window.confirm('Apagar TODOS os dados deste aparelho? Não dá para desfazer.')) return;
                if (!window.confirm('Tem certeza mesmo? Fez backup?')) return;
                await resetAll();
                toast('Tudo apagado');
              }}
            >
              <Trash2 size={16} /> Apagar tudo
            </button>
            <button
              className="btn"
              onClick={async () => {
                if (!window.confirm('Recolocar os modelos iniciais (rotinas, prompts, links, tabela de preços)? Isso substitui essas listas.')) return;
                const s = seedData();
                await loadSeed({ rotinas: s.rotinas, prompts: s.prompts, favoritos: s.favoritos, produtos: s.produtos });
                toast('Modelos recolocados');
              }}
            >
              Recolocar modelos iniciais
            </button>
          </div>
        </Card>

        <Card title="Sobre">
          <div className="small col gap-s">
            <p>Painel 360 — versão 1.0.</p>
            <p className="muted">
              Próximo passo planejado: conectar ao Supabase para sincronizar entre celular e computador e ter backup automático. A estrutura já está pronta para essa troca.
            </p>
          </div>
        </Card>
      </div>
    </>
  );
}
