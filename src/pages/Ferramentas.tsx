import { useState } from 'react';
import { ExternalLink, Plus, Trash2, Wrench } from 'lucide-react';
import { addItem, removeItem, setConfig, updateItem, useCol, useConfig } from '../data/store';
import type { Ferramenta } from '../data/types';
import { FORMAS_PAGAMENTO } from '../lib/constants';
import { brl, num } from '../lib/format';
import { Badge, Card, Empty, Field, Modal, NumInput, PageHeader, Select, Stat, confirmar } from '../components/ui';

export const PERIODOS: Record<Ferramenta['periodicidade'], string> = { mensal: 'Mensal', anual: 'Anual', semanal: 'Semanal', unico: 'Pagamento único' };

/** Valor mensal equivalente de uma ferramenta. */
export const mensal = (f: Ferramenta) =>
  !f.ativa ? 0 : f.periodicidade === 'mensal' ? f.valor : f.periodicidade === 'anual' ? f.valor / 12 : f.periodicidade === 'semanal' ? (f.valor * 52) / 12 : 0;

export function useCustoFerramentas() {
  const fs = useCol('ferramentas');
  const cfg = useConfig();
  const mes = fs.reduce((s, f) => s + mensal(f), 0);
  return { mes, ano: mes * 12, dia: (mes * 12) / 365, hora: cfg.horasTrabalhoMes ? mes / cfg.horasTrabalhoMes : 0 };
}

export default function Ferramentas() {
  const fs = useCol('ferramentas');
  const cfg = useConfig();
  const custo = useCustoFerramentas();
  const [edit, setEdit] = useState<Ferramenta | null>(null);
  const [horasJob, setHorasJob] = useState(10);
  const e = edit ? fs.find((x) => x.id === edit.id) ?? edit : null;
  const up = (patch: Partial<Ferramenta>) => e && updateItem('ferramentas', e.id, patch);
  const cats = Array.from(new Set(fs.map((f) => f.categoria).filter(Boolean)));
  const porCat = cats.map((c) => ({ c, v: fs.filter((f) => f.categoria === c).reduce((s, f) => s + mensal(f), 0) })).sort((a, b) => b.v - a.v);

  return (
    <>
      <PageHeader
        title="Ferramentas e assinaturas"
        subtitle="Quanto você gasta com Canva, Adobe, CapCut, IA, internet… por dia, mês e ano, e quanto isso pesa em cada trabalho."
        actions={
          <button
            className="btn primary"
            onClick={() => setEdit(addItem('ferramentas', { nome: '', categoria: 'Design', valor: 0, periodicidade: 'mensal', formaPagamento: 'Cartão de crédito', link: '', ativa: true, notas: '' }))}
          >
            <Plus size={16} /> Nova ferramenta
          </button>
        }
      />
      <div className="grid grid-4 mb">
        <Stat label="Por dia" value={brl(custo.dia)} />
        <Stat label="Por mês" value={brl(custo.mes)} />
        <Stat label="Por ano" value={brl(custo.ano)} />
        <Stat label="Por hora trabalhada" value={brl(custo.hora)} hint={`com ${cfg.horasTrabalhoMes} h/mês`} />
      </div>

      <div className="grid grid-2">
        <Card title="Suas ferramentas">
          {fs.length === 0 && <Empty icon={<Wrench size={28} />} title="Nenhuma ferramenta cadastrada" text="Ex.: Canva Pro, Adobe, CapCut, ChatGPT/Claude, Google One, internet." />}
          <div className="list">
            {[...fs]
              .sort((a, b) => mensal(b) - mensal(a))
              .map((f) => (
                <div key={f.id} className="list-item click" onClick={() => setEdit(f)} style={{ opacity: f.ativa ? 1 : 0.5 }}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 500 }}>{f.nome || 'Sem nome'}</div>
                    <div className="kcard-meta">
                      {f.categoria && <Badge>{f.categoria}</Badge>}
                      <span>
                        {brl(f.valor)} {PERIODOS[f.periodicidade].toLowerCase()}
                      </span>
                      {f.diaCobranca && <span>cobra dia {f.diaCobranca}</span>}
                      {!f.ativa && <span>cancelada</span>}
                    </div>
                  </div>
                  <strong>{brl(mensal(f))}/mês</strong>
                </div>
              ))}
          </div>
        </Card>
        <div className="col gap">
          <Card title="Quanto cobrar a mais em um trabalho">
            <p className="small muted mb">
              Suas ferramentas custam {brl(custo.hora)} por hora de trabalho. Informe quantas horas o trabalho leva para saber quanto incluir no preço só para pagar as ferramentas.
            </p>
            <div className="form">
              <Field label="Horas do trabalho">
                <NumInput value={horasJob} onChange={setHorasJob} />
              </Field>
              <Field label="Horas que você trabalha por mês">
                <NumInput value={cfg.horasTrabalhoMes} onChange={(n) => setConfig({ horasTrabalhoMes: n || 1 })} />
              </Field>
            </div>
            <div className="stat mt">
              <span className="stat-label">Incluir no orçamento</span>
              <strong className="stat-value">{brl(custo.hora * horasJob)}</strong>
              <span className="stat-hint">
                {num(horasJob, 1)} h × {brl(custo.hora)}/h
              </span>
            </div>
          </Card>
          {porCat.length > 0 && (
            <Card title="Por categoria (por mês)">
              {porCat.map(({ c, v }) => (
                <div key={c} className="row between list-item">
                  <span>{c}</span>
                  <span>
                    {brl(v)} <small className="muted">({custo.mes ? Math.round((v / custo.mes) * 100) : 0}%)</small>
                  </span>
                </div>
              ))}
            </Card>
          )}
        </div>
      </div>

      {e && (
        <Modal
          open
          title="Ferramenta"
          onClose={() => setEdit(null)}
          footer={
            <>
              <button className="btn danger" onClick={() => confirmar() && (removeItem('ferramentas', e.id), setEdit(null))}>
                <Trash2 size={16} /> Apagar
              </button>
              <button className="btn primary" onClick={() => setEdit(null)}>
                Pronto
              </button>
            </>
          }
        >
          <div className="form">
            <Field label="Nome">
              <input value={e.nome} autoFocus={!e.nome} onChange={(x) => up({ nome: x.target.value })} placeholder="Ex.: Canva Pro" />
            </Field>
            <Field label="Categoria">
              <input list="cats-ferr" value={e.categoria} onChange={(x) => up({ categoria: x.target.value })} />
              <datalist id="cats-ferr">
                {['Design', 'Vídeo', 'Inteligência artificial', 'Armazenamento', 'Redes sociais', 'Gestão', 'Internet/telefone', 'Contabilidade', ...cats].map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Valor (R$)">
              <NumInput prefix="R$" value={e.valor} onChange={(n) => up({ valor: n })} />
            </Field>
            <Field label="Cobrança">
              <Select value={e.periodicidade} onChange={(v) => up({ periodicidade: v })} options={PERIODOS} />
            </Field>
            <Field label="Dia da cobrança">
              <input type="number" min={1} max={31} value={e.diaCobranca ?? ''} onChange={(x) => up({ diaCobranca: Number(x.target.value) || undefined })} />
            </Field>
            <Field label="Forma de pagamento">
              <Select value={e.formaPagamento} onChange={(v) => up({ formaPagamento: v })} options={FORMAS_PAGAMENTO.map((f) => [f, f] as [string, string])} />
            </Field>
            <Field label="Link (site/login)" full>
              <div className="row gap-s">
                <input value={e.link} onChange={(x) => up({ link: x.target.value })} />
                {e.link && (
                  <a className="icon-btn" href={e.link.startsWith('http') ? e.link : 'https://' + e.link} target="_blank" rel="noreferrer">
                    <ExternalLink size={16} />
                  </a>
                )}
              </div>
            </Field>
            <Field label="Notas" full>
              <input value={e.notas} onChange={(x) => up({ notas: x.target.value })} placeholder="Ex.: conta no e-mail X, renova em março" />
            </Field>
            <label className="row gap-s full">
              <input type="checkbox" checked={e.ativa} onChange={(x) => up({ ativa: x.target.checked })} /> Assinatura ativa (desmarque se cancelou)
            </label>
          </div>
          <p className="muted small mt">Equivale a {brl(mensal(e))} por mês. Não guarde senhas aqui.</p>
        </Modal>
      )}
    </>
  );
}
