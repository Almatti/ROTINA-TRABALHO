// Importação de notas de compra (XML NF-e / CSV) com prévia, vínculo e confirmação.
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, FileCode2, FileSpreadsheet, FileText, Upload } from 'lucide-react';
import { db } from '../data/db';
import type { PurchaseDoc, PurchaseLine } from '../domain/types';
import { EXTRA_LABELS, lineProductCents, parseNFeXml, parsePurchaseCsv, stockUnitCostCents, type ParsedPurchase } from '../domain/importers';
import { formatBRL, formatQty, roundCents } from '../domain/money';
import { fmtDateTime } from '../domain/dates';
import { useApp } from '../app/context';
import { useCatalog } from '../app/hooks';
import { importedState, type ImportedState, confirmPurchase, suggestMatches, type DuplicateHint } from '../services/purchases';
import { Alert, Badge, Button, Card, Empty, Modal, MoneyInput, NumberInput, Select, Switch } from '../ui/kit';

export function ImportarPage() {
  const { operator, settings, toast, fail, confirm } = useApp();
  const { list } = useCatalog();
  const docs = useLiveQuery(() => db.purchases.orderBy('importedAt').reverse().toArray(), []) ?? [];
  const [parsed, setParsed] = useState<ParsedPurchase | null>(null);
  const [fileName, setFileName] = useState('');
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [hints, setHints] = useState<Record<number, DuplicateHint[]>>({});
  const [dup, setDup] = useState<ImportedState | undefined>();
  const [busy, setBusy] = useState(false);
  const [withTaxes, setWithTaxes] = useState(true); // somar impostos e despesas da nota ao custo
  const [view, setView] = useState<PurchaseDoc | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setFileName(f.name);
    try {
      let p: ParsedPurchase;
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        const { parsePortalPdf } = await import('../domain/nfePortalPdf');
        p = await parsePortalPdf(await f.arrayBuffer());
      } else {
        const text = await f.text();
        p = /\.xml$/i.test(f.name) || text.trimStart().startsWith('<') ? parseNFeXml(text) : parsePurchaseCsv(text);
      }
      setParsed(p);
      const prev = await importedState(p.accessKey);
      setDup(prev);
      const supplier = p.supplierCnpj ? await db.suppliers.where('cnpj').equals(p.supplierCnpj).first() : undefined;
      const h: Record<number, DuplicateHint[]> = {};
      const ls: PurchaseLine[] = [];
      for (const l of p.lines) {
        const m = await suggestMatches(l, supplier?.id ?? '');
        h[l.lineNo] = m;
        const strong = m.find((x) => x.reason === 'codigo_barras');
        if (prev?.lineNos.has(l.lineNo)) {
          // Item que já deu entrada numa importação anterior desta nota: fica bloqueado.
          const before = prev.docs.flatMap((d) => d.lines).find((x) => x.lineNo === l.lineNo && x.action !== 'ignorar');
          ls.push({ ...l, action: 'ignorar', skuId: before?.skuId ?? '' });
        } else ls.push(strong ? { ...l, action: 'vincular', skuId: strong.skuId } : l);
      }
      setHints(h);
      setLines(ls);
    } catch (e) {
      fail(e);
      setParsed(null);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const setLine = (i: number, patch: Partial<PurchaseLine>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  return (
    <>
      <Card hero>
        <div className="row between">
          <div className="stack" style={{ maxWidth: 620 }}>
            <h2>Importar nota de compra</h2>
            <p className="muted small">Prioridade: <b>XML da NF-e</b> → CSV/planilha → digitação manual. Nada é gravado antes da sua confirmação; o estoque só entra após confirmar. Dá para importar uma nota em partes: cada item da nota só entra no estoque uma vez.</p>
          </div>
          <div className="row">
            <input ref={fileRef} type="file" accept=".xml,.csv,.txt,.pdf,text/xml,application/xml,text/csv" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            <Button variant="primary" size="lg" onClick={() => fileRef.current?.click()}>
              <Upload size={18} /> Selecionar arquivo
            </Button>
          </div>
        </div>
      </Card>
      <div className="grid cols-3">
        <div className="list-item"><FileCode2 size={20} /><div className="small"><b>XML NF-e</b><br /><span className="muted tiny">Fornecedor, número, chave, itens, NCM, CEST, custos.</span></div></div>
        <div className="list-item"><FileSpreadsheet size={20} /><div className="small"><b>CSV</b><br /><span className="muted tiny">Colunas: codigo; ean; descricao; unidade; quantidade; custo_unitario; ncm; cest</span></div></div>
        <div className="list-item"><FileText size={20} /><div className="small"><b>PDF da consulta do Portal NF-e</b><br /><span className="muted tiny">“Consulta completa” em nfe.fazenda.gov.br salva como PDF. Lê o texto do arquivo (sem OCR) e confere a soma dos itens. DANFE escaneado não é lido.</span></div></div>
      </div>

      {parsed && (
        <Card title={`Prévia: ${fileName}`} sub={parsed.source !== 'csv' ? `${parsed.source === 'pdf_portal' ? 'PDF da consulta · ' : ''}NF-e nº ${parsed.number} série ${parsed.series} · ${parsed.supplierName} (${parsed.supplierCnpj}) · emissão ${parsed.issueDate ? fmtDateTime(parsed.issueDate) : '—'}` : 'Arquivo CSV'} actions={<Badge>{formatBRL(parsed.totalCents)}</Badge>}>
          <div className="stack">
            {dup && (dup.lineNos.size >= lines.length
              ? <Alert tone="danger">Todos os {lines.length} itens desta NF-e já foram importados (última vez em {fmtDateTime(dup.docs[dup.docs.length - 1].importedAt)}). Nada a importar, para não duplicar estoque.</Alert>
              : <Alert tone="info">Esta NF-e já foi importada <b>em parte</b>: {dup.lineNos.size} de {lines.length} itens deram entrada (em {dup.docs.map((d) => fmtDateTime(d.importedAt)).join(', ')}). Esses itens aparecem como <b>já importado</b> e não entram de novo; agora você importa só os que faltam.</Alert>)}
            {parsed.warnings.map((w) => <Alert key={w} tone="warn">{w}</Alert>)}
            <Alert>Para cada linha escolha: <b>vincular</b> a um produto existente, <b>criar</b> novo produto ou <b>ignorar</b>. <b>Conversão</b> = unidades que vêm em cada embalagem da nota (ex.: 1 CX = 12 UN); o custo unitário do produto é o custo da embalagem dividido por ela. Quando a nota informa a quantidade por embalagem, a conversão já vem preenchida. Dados fiscais da nota entram como “importado de NF-e – pendente de revisão”.</Alert>
            <div className="row between">
              <Switch checked={withTaxes} onChange={setWithTaxes} label={<span className="small"><b>Somar impostos e despesas ao custo</b> (ICMS-ST, FCP-ST, IPI, frete, seguro e outras despesas, menos desconto)</span>} />
              {(() => {
                const prod = lines.filter((l) => l.action !== 'ignorar').reduce((a, l) => a + lineProductCents(l), 0);
                const ext = withTaxes ? lines.filter((l) => l.action !== 'ignorar').reduce((a, l) => a + (l.extraCents ?? 0), 0) : 0;
                return <span className="small">Produtos {formatBRL(prod)} + impostos/desp. {formatBRL(ext)} = <b>{formatBRL(prod + ext)}</b> (nota: {formatBRL(parsed.totalCents)})</span>;
              })()}
            </div>
            <p className="tiny muted">ICMS próprio, PIS e COFINS já estão dentro do preço do produto e não são somados de novo. Se a empresa aproveita crédito desses impostos (Regime Normal), confirme com o contador o custo a usar. IBS/CBS de 2026 são informativos e não entram.</p>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>#</th><th>Item da nota</th><th>Ação</th><th>Produto do sistema</th><th className="num">Qtd. nota</th><th className="num">Conversão</th><th className="num">Entra no estoque</th><th className="num">Custo un. nota</th><th className="num" title="ICMS-ST + FCP-ST + IPI + frete + seguro + outras despesas − desconto, total da linha">Impostos e desp.</th><th className="num">Custo un. estoque</th></tr></thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={l.lineNo} style={{ opacity: l.action === 'ignorar' ? 0.5 : 1 }}>
                      <td className="small">{l.lineNo}</td>
                      <td className="small" style={{ minWidth: 220 }}>
                        <div className="strong">{l.description}</div>
                        <div className="tiny muted">{[l.supplierCode && `cód. ${l.supplierCode}`, l.barcode && `EAN ${l.barcode}`, l.barcodeUnit && `EAN unidade ${l.barcodeUnit}`, l.ncm && `NCM ${l.ncm}`, l.cest && `CEST ${l.cest}`, l.unit].filter(Boolean).join(' · ')}</div>
                        {(hints[l.lineNo] ?? []).length > 0 && <div className="tiny" style={{ color: 'var(--warn)' }}>Possível duplicidade: {hints[l.lineNo].map((h) => `${h.label} (${h.reason === 'codigo_barras' ? 'código de barras' : h.reason === 'codigo_fornecedor' ? 'código' : 'descrição'})`).join('; ')}</div>}
                      </td>
                      <td>
                        {dup?.lineNos.has(l.lineNo) ? <Badge tone="ok">Já importado</Badge> : <Select value={l.action} onChange={(v) => setLine(i, { action: v as PurchaseLine['action'], skuId: v === 'vincular' ? l.skuId || hints[l.lineNo]?.[0]?.skuId || '' : '' })} style={{ width: 120, height: 36 }}>
                          <option value="vincular">Vincular</option>
                          <option value="criar">Criar novo</option>
                          <option value="ignorar">Ignorar</option>
                        </Select>}
                      </td>
                      <td style={{ minWidth: 200 }}>
                        {l.action === 'vincular' ? (
                          <Select value={l.skuId} onChange={(v) => setLine(i, { skuId: v })} style={{ height: 36 }}>
                            <option value="">Selecione…</option>
                            {(hints[l.lineNo] ?? []).map((h) => <option key={'h' + h.skuId} value={h.skuId}>★ {h.label}</option>)}
                            {list.map((e) => <option key={e.sku.id} value={e.sku.id}>{e.label}</option>)}
                          </Select>
                        ) : l.action === 'criar' ? <span className="tiny muted">Novo produto com preço sugerido p/ margem desejada (revisar)</span> : '—'}
                      </td>
                      <td className="num" style={{ width: 100 }}><NumberInput value={l.qty} min={0} onChange={(n) => setLine(i, { qty: n })} style={{ height: 36 }} /></td>
                      <td className="num" style={{ width: 110 }}>
                        <NumberInput value={l.conversion} min={0} onChange={(n) => setLine(i, { conversion: n || 1 })} style={{ height: 36 }} />
                        {l.conversionFromDoc ? <div className="tiny muted" title="Quantidade tributável ÷ quantidade comercial, informadas na nota">nota: {l.conversionFromDoc} {l.unitTrib} por {l.unit}</div> : l.conversion === 1 && /^(CX|FD|PCT|PC|DZ|FARDO|PACK|KIT)$/i.test(l.unit) ? <div className="tiny" style={{ color: 'var(--warn)' }}>{l.unit}: informe quantas unidades vêm</div> : null}
                      </td>
                      <td className="num">{formatQty(+(l.qty * l.conversion).toFixed(3))}</td>
                      <td className="num" style={{ width: 130 }}><MoneyInput value={l.unitCostCents} onChange={(c) => setLine(i, { unitCostCents: c })} /></td>
                      <td className="num" style={{ width: 130, opacity: withTaxes ? 1 : 0.4 }} title={l.extras ? (Object.keys(EXTRA_LABELS) as (keyof typeof EXTRA_LABELS)[]).filter((k) => l.extras![k]).map((k) => `${EXTRA_LABELS[k]}: ${k === 'desconto' ? '−' : ''}${formatBRL(l.extras![k])}`).join('\n') || 'Sem impostos/despesas adicionais na nota' : 'Informe se houver (ST, IPI, frete…)'}>
                        <MoneyInput value={l.extraCents ?? 0} disabled={!withTaxes} onChange={(c) => setLine(i, { extraCents: c })} />
                        {l.extras && (l.extraCents ?? 0) !== 0 && <div className="tiny muted">{(Object.keys(EXTRA_LABELS) as (keyof typeof EXTRA_LABELS)[]).filter((k) => l.extras![k]).map((k) => EXTRA_LABELS[k]).join(' + ')}</div>}
                      </td>
                      <td className="num strong">{formatBRL(stockUnitCostCents(withTaxes ? l : { ...l, extraCents: 0 }))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row between">
              <Button variant="ghost" onClick={() => setParsed(null)}>Rejeitar / cancelar</Button>
              <Button variant="primary" size="lg" loading={busy} disabled={!lines.some((l) => l.action !== 'ignorar')} onClick={async () => {
                const n = lines.filter((l) => l.action !== 'ignorar').length;
                const r = await confirm({ title: 'Confirmar importação', message: `Gravar ${n} linha(s) e dar entrada no estoque? Esta ação gera movimentações rastreáveis.`, confirmLabel: 'Confirmar e dar entrada' });
                if (!r) return;
                setBusy(true);
                try {
                  await confirmPurchase(operator!.id, parsed, withTaxes ? lines : lines.map((l) => ({ ...l, extraCents: 0 })), fileName, settings.targetMarginBp);
                  toast('success', dup ? 'Itens que faltavam importados e estoque atualizado.' : 'Nota importada e estoque atualizado.');
                  setParsed(null);
                } catch (e) {
                  fail(e);
                } finally {
                  setBusy(false);
                }
              }}>
                <CheckCircle2 size={18} /> Confirmar importação
              </Button>
            </div>
          </div>
        </Card>
      )}

      <Card title="Documentos importados">
        {docs.length === 0 ? <Empty title="Nenhuma nota importada" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Importado em</th><th>Origem</th><th>Fornecedor</th><th>Número</th><th className="num">Linhas</th><th className="num">Total</th><th></th></tr></thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td className="small">{fmtDateTime(d.importedAt)}</td>
                    <td><Badge>{d.source === 'xml_nfe' ? 'XML NF-e' : d.source === 'pdf_portal' ? 'PDF Portal NF-e' : d.source.toUpperCase()}</Badge></td>
                    <td className="small">{d.supplierName || '—'}</td>
                    <td className="small">{d.number ? `${d.number}/${d.series}` : d.fileName}{d.complementOf && <> <Badge>complemento</Badge></>}</td>
                    <td className="num">{d.lines.filter((l) => l.action !== 'ignorar').length}</td>
                    <td className="num">{formatBRL(d.totalCents)}</td>
                    <td><Button size="sm" onClick={() => setView(d)}>Detalhes</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {view && <DocModal doc={view} onClose={() => setView(null)} />}
    </>
  );
}

function DocModal({ doc, onClose }: { doc: PurchaseDoc; onClose: () => void }) {
  const { bySku } = useCatalog();
  useEffect(() => undefined, []);
  return (
    <Modal title={doc.number ? `NF-e ${doc.number}/${doc.series}` : doc.fileName} size="wide" onClose={onClose}>
      <div className="stack">
        {doc.accessKey && <p className="tiny muted">Chave: {doc.accessKey}</p>}
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Item</th><th>Ação</th><th>Produto</th><th className="num">Qtd. estoque</th><th className="num">Custo</th></tr></thead>
            <tbody>
              {doc.lines.map((l) => (
                <tr key={l.lineNo}>
                  <td className="small">{l.description}</td>
                  <td><Badge tone={l.action === 'ignorar' ? 'neutral' : 'ok'}>{l.action}</Badge></td>
                  <td className="small">{bySku.get(l.skuId)?.label ?? '—'}</td>
                  <td className="num">{formatQty(l.qty * l.conversion)}</td>
                  <td className="num">{formatBRL(l.unitCostCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
