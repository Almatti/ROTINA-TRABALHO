// Telas de "Puxar dados fiscais" (por produto, no editor; e em lote, na lista de produtos).
import { useEffect, useMemo, useRef, useState } from 'react';
import { FileUp, FileText, ShieldCheck } from 'lucide-react';
import type { FiscalData, Sku } from '../domain/types';
import { parseNFeXml } from '../domain/importers';
import { useApp } from '../app/context';
import {
  applyBulkPull,
  candidateFrom,
  conflictNoteFor,
  defaultsFrom,
  fiscalFromCandidate,
  hasDisagreement,
  MATCH_LABEL,
  matchSku,
  planBulkPull,
  savedDocSources,
  sourceFromParsed,
  type DocSource,
  type FiscalCandidate,
  type PlanRow,
} from '../services/fiscalPull';
import { Alert, Badge, Button, Empty, Modal, Select } from '../ui/kit';

const candText = (c: FiscalCandidate) => `NCM ${c.ncm}${c.cest ? ' · CEST ' + c.cest : ''}${c.origem !== '' ? ' · origem ' + c.origem : ''}`;

function DefaultsInfo() {
  const { settings } = useApp();
  const d = defaultsFrom(settings);
  return (
    <Alert icon={<ShieldCheck size={18} />}>
      Vem da nota do fornecedor: <b>NCM, CEST e origem</b>. O CFOP e o CST/CSOSN da nota são da venda do fornecedor e ficam só como referência.{' '}
      {d.cfopVenda || d.cstCsosn ? (
        <>Campos vazios de <b>CFOP da venda</b> e <b>CST/CSOSN</b> recebem o padrão da loja ({[d.cfopVenda && `CFOP ${d.cfopVenda}`, d.cstCsosn && `CST/CSOSN ${d.cstCsosn}`].filter(Boolean).join(', ')}).</>
      ) : (
        <>Para preencher também <b>CFOP da venda</b> e <b>CST/CSOSN</b>, defina os padrões com o contador em Configurações → Fiscal.</>
      )}{' '}
      Tudo fica <b>pendente de revisão</b>. O sistema não liga produto à nota pelo nome: só por vínculo da importação, código de barras ou código do fornecedor, ou pela sua escolha.
    </Alert>
  );
}

/** Botão para carregar XMLs de NF-e só para leitura (não dá entrada no estoque). */
function XmlLoader({ onLoaded }: { onLoaded: (s: DocSource[]) => void }) {
  const { toast } = useApp();
  const ref = useRef<HTMLInputElement>(null);
  const read = async (files: FileList | null) => {
    if (!files?.length) return;
    const out: DocSource[] = [];
    for (const f of Array.from(files)) {
      try {
        const isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
        const parsed = isPdf ? await (await import('../domain/nfePortalPdf')).parsePortalPdf(await f.arrayBuffer()) : parseNFeXml(await f.text());
        out.push(await sourceFromParsed(parsed, f.name));
      } catch (e) {
        toast('error', `${f.name}: ${(e as Error).message}`);
      }
    }
    if (out.length) {
      toast('success', `${out.length} nota(s) lida(s). Nada foi lançado no estoque.`);
      onLoaded(out);
    }
    if (ref.current) ref.current.value = '';
  };
  return (
    <>
      <input ref={ref} type="file" accept=".xml,.pdf,text/xml,application/xml,application/pdf" multiple hidden onChange={(e) => read(e.target.files)} />
      <Button size="sm" variant="soft" onClick={() => ref.current?.click()}>
        <FileUp size={14} /> Ler NF-e de compra (XML ou PDF do Portal)
      </Button>
    </>
  );
}

const mergeSources = (cur: DocSource[], add: DocSource[]) => [...cur.filter((c) => !add.some((a) => a.key === c.key)), ...add];

// ---------- No editor do produto ----------
type EditorSku = Pick<Sku, 'id' | 'variantName' | 'barcodes' | 'internalCode' | 'fiscal'>;

export function ProductFiscalPullModal({ productName, supplierId, skus, onApply, onClose }: { productName: string; supplierId: string; skus: EditorSku[]; onApply: (bySkuId: Record<string, FiscalData>) => void; onClose: () => void }) {
  const { settings } = useApp();
  const [saved, setSaved] = useState<DocSource[] | null>(null);
  const [extra, setExtra] = useState<DocSource[]>([]);
  const [pick, setPick] = useState<Record<string, string>>({}); // skuId → candidate key ('' = não aplicar)

  useEffect(() => {
    void savedDocSources().then(setSaved);
  }, []);
  const sources = useMemo(() => [...(saved ?? []), ...extra], [saved, extra]);
  const matches = useMemo(() => Object.fromEntries(skus.map((s) => [s.id, matchSku(s, supplierId, sources)])), [skus, supplierId, sources]);
  // Itens disponíveis para escolha manual: notas carregadas agora e notas importadas do mesmo fornecedor.
  const manualPool = useMemo(() => sources.filter((src) => !src.saved || (supplierId && src.supplierId === supplierId)), [sources, supplierId]);
  const allCands = useMemo(() => {
    const m = new Map<string, FiscalCandidate>();
    for (const list of Object.values(matches)) for (const c of list) m.set(c.key, c);
    for (const src of manualPool) for (const l of src.lines) if (l.ncm) { const c = candidateFrom(src, l, 'escolha'); if (!m.has(c.key)) m.set(c.key, c); }
    return m;
  }, [matches, manualPool]);

  // Pré-seleção: a nota mais recente que corresponde, para variações ainda sem NCM.
  useEffect(() => {
    setPick((cur) => {
      const next = { ...cur };
      for (const s of skus) if (next[s.id] === undefined && matches[s.id]?.length && !s.fiscal.ncm) next[s.id] = matches[s.id][0].key;
      return next;
    });
  }, [matches, skus]);

  const chosen = skus.filter((s) => pick[s.id] && allCands.has(pick[s.id]));
  const apply = () => {
    const out: Record<string, FiscalData> = {};
    for (const s of chosen) {
      const c = allCands.get(pick[s.id])!;
      out[s.id] = fiscalFromCandidate(s.fiscal, c, defaultsFrom(settings), conflictNoteFor(matches[s.id] ?? []));
    }
    onApply(out);
  };

  return (
    <Modal
      title={`Puxar dados fiscais – ${productName || 'produto'}`}
      icon={<FileText size={18} />}
      size="xwide"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!chosen.length} onClick={apply}>
            Preencher {chosen.length} variação(ões)
          </Button>
        </>
      }
    >
      <div className="stack">
        <DefaultsInfo />
        <div className="row between">
          <span className="small muted">
            {saved == null ? 'Procurando nas notas importadas…' : `${saved.length} nota(s) importada(s) no sistema${extra.length ? ` + ${extra.length} lida(s) agora` : ''}.`}
          </span>
          <XmlLoader onLoaded={(add) => setExtra((cur) => mergeSources(cur, add))} />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Variação</th>
                <th>Atual</th>
                <th>Puxar de</th>
              </tr>
            </thead>
            <tbody>
              {skus.map((s, i) => {
                const m = matches[s.id] ?? [];
                const c = pick[s.id] ? allCands.get(pick[s.id]) : undefined;
                const others = [...allCands.values()].filter((x) => !m.some((y) => y.key === x.key));
                return (
                  <tr key={s.id}>
                    <td>
                      <div className="strong">{s.variantName || (skus.length > 1 ? `Variação ${i + 1}` : 'Produto')}</div>
                      <div className="tiny muted">{[...s.barcodes, s.internalCode].filter(Boolean).join(' · ') || 'sem códigos'}</div>
                    </td>
                    <td className="small">{s.fiscal.ncm ? `NCM ${s.fiscal.ncm}` : <span className="muted">vazio</span>}</td>
                    <td style={{ minWidth: 320 }}>
                      <Select value={pick[s.id] ?? ''} onChange={(v) => setPick({ ...pick, [s.id]: v })}>
                        <option value="">— não alterar —</option>
                        {m.length > 0 && (
                          <optgroup label="Encontrados nas notas">
                            {m.map((x) => (
                              <option key={x.key} value={x.key}>{`${candText(x)} — ${x.docLabel} (${MATCH_LABEL[x.reason]})`}</option>
                            ))}
                          </optgroup>
                        )}
                        {others.length > 0 && (
                          <optgroup label="Escolher outro item das notas">
                            {others.map((x) => (
                              <option key={x.key} value={x.key}>{`${x.description} — ${candText(x)} (${x.docLabel}, item ${x.lineNo})`}</option>
                            ))}
                          </optgroup>
                        )}
                      </Select>
                      <div className="row" style={{ gap: 4, marginTop: 4 }}>
                        {!m.length && <Badge tone="neutral">nenhuma nota com este código</Badge>}
                        {hasDisagreement(m) && <Badge tone="danger">notas divergentes – confira</Badge>}
                        {c && s.fiscal.ncm && s.fiscal.ncm !== c.ncm && <Badge tone="warn">substitui NCM {s.fiscal.ncm}</Badge>}
                        {c && <span className="tiny muted ellipsis" style={{ maxWidth: 360 }}>{c.description}</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {skus.some((s) => !(matches[s.id] ?? []).length) && (
          <p className="tiny muted">
            Sem correspondência? Leia o XML da nota de compra deste produto e escolha o item em “Escolher outro item das notas”, ou cadastre o mesmo código de barras da nota na variação.
          </p>
        )}
      </div>
    </Modal>
  );
}

// ---------- Em lote (lista de produtos) ----------
const STATUS_LABEL: Record<PlanRow['status'], { text: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' }> = {
  preencher: { text: 'pronto para preencher', tone: 'ok' },
  divergente: { text: 'notas divergentes', tone: 'danger' },
  ja_tem: { text: 'já tem NCM', tone: 'neutral' },
  sem_nota: { text: 'sem nota correspondente', tone: 'neutral' },
};

export function BulkFiscalPullModal({ onClose }: { onClose: () => void }) {
  const { operator, settings, toast, fail } = useApp();
  const [extra, setExtra] = useState<DocSource[]>([]);
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [sel, setSel] = useState<Record<string, string>>({}); // skuId → candidate key
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void planBulkPull(extra).then((r) => {
      if (!alive) return;
      setRows(r);
      setSel((cur) => {
        const next: Record<string, string> = {};
        for (const row of r) {
          if (cur[row.skuId] !== undefined) next[row.skuId] = cur[row.skuId];
          else if (row.status === 'preencher') next[row.skuId] = row.candidates[0].key;
        }
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [extra]);

  const visible = (rows ?? []).filter((r) => showAll || r.status === 'preencher' || r.status === 'divergente');
  const counts = (rows ?? []).reduce((a, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {} as Record<string, number>);
  const picks = (rows ?? []).filter((r) => sel[r.skuId]).map((r) => ({ skuId: r.skuId, candidate: r.candidates.find((c) => c.key === sel[r.skuId])!, all: r.candidates })).filter((p) => p.candidate);

  const apply = async () => {
    setBusy(true);
    try {
      const n = await applyBulkPull(operator!.id, picks, defaultsFrom(settings));
      toast('success', `Dados fiscais preenchidos em ${n} variação(ões). Revise e marque como revisado.`);
      onClose();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Puxar dados fiscais das notas de compra"
      icon={<FileText size={18} />}
      size="xwide"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={busy} disabled={!picks.length} onClick={apply}>
            Preencher {picks.length} variação(ões)
          </Button>
        </>
      }
    >
      <div className="stack">
        <DefaultsInfo />
        <div className="row between">
          <div className="row" style={{ gap: 6 }}>
            <Badge tone="ok">{counts.preencher ?? 0} prontas</Badge>
            <Badge tone="danger">{counts.divergente ?? 0} divergentes</Badge>
            <Badge tone="neutral">{counts.ja_tem ?? 0} já têm NCM</Badge>
            <Badge tone="neutral">{counts.sem_nota ?? 0} sem nota</Badge>
          </div>
          <div className="row">
            <Button size="sm" variant="ghost" onClick={() => setShowAll(!showAll)}>{showAll ? 'Mostrar só as que dá para preencher' : 'Mostrar todas'}</Button>
            <XmlLoader onLoaded={(add) => setExtra((cur) => mergeSources(cur, add))} />
          </div>
        </div>
        {rows == null ? (
          <p className="small muted">Procurando nas notas…</p>
        ) : !visible.length ? (
          <Empty title="Nada para preencher">
            <p className="small muted" style={{ maxWidth: 480 }}>
              Nenhuma variação sem NCM corresponde às notas importadas. Leia os XMLs das notas de compra (botão acima) — a correspondência é feita pelo código de barras ou pelo código do fornecedor.
            </p>
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}></th>
                  <th>Produto / variação</th>
                  <th>Atual</th>
                  <th>Da nota</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const st = STATUS_LABEL[r.status];
                  return (
                    <tr key={r.skuId}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Selecionar ${r.label}`}
                          disabled={!r.candidates.length}
                          checked={!!sel[r.skuId]}
                          onChange={(e) => setSel({ ...sel, [r.skuId]: e.target.checked ? r.candidates[0].key : '' })}
                        />
                      </td>
                      <td className="small strong">{r.label}</td>
                      <td className="small">{r.current.ncm ? `NCM ${r.current.ncm}` : <span className="muted">vazio</span>}</td>
                      <td className="small" style={{ minWidth: 280 }}>
                        {!r.candidates.length ? (
                          <span className="muted">—</span>
                        ) : r.candidates.length === 1 ? (
                          <>
                            <div>{candText(r.candidates[0])}</div>
                            <div className="tiny muted">{r.candidates[0].docLabel} · {MATCH_LABEL[r.candidates[0].reason]}</div>
                          </>
                        ) : (
                          <Select value={sel[r.skuId] || r.candidates[0].key} onChange={(v) => setSel({ ...sel, [r.skuId]: v })}>
                            {r.candidates.map((c) => (
                              <option key={c.key} value={c.key}>{`${candText(c)} — ${c.docLabel}`}</option>
                            ))}
                          </Select>
                        )}
                      </td>
                      <td><Badge tone={st.tone}>{st.text}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
