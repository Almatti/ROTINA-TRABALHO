// Tela de importação de produtos e variações a partir de planilha .xlsx.
import { useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { useApp } from '../app/context';
import { formatBRL, formatQty } from '../domain/money';
import { readXlsx } from '../domain/xlsx';
import { applyProductImport, planProductImport, summarizeCheck, type ImportPlan, type StockMode } from '../services/productImport';
import { Alert, Badge, Button, Field, Modal, Select } from '../ui/kit';

export function ProductSheetImportModal({ onClose }: { onClose: () => void }) {
  const { operator, toast, fail } = useApp();
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [fileName, setFileName] = useState('');
  const [stockMode, setStockMode] = useState<StockMode>('positivos');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [err, setErr] = useState('');

  const load = async (f: File | undefined) => {
    if (!f) return;
    setErr('');
    setPlan(null);
    setFileName(f.name);
    try {
      if (!/\.xlsx$/i.test(f.name)) throw new Error('Envie a planilha no formato .xlsx (Excel). Se estiver no Google Planilhas: Arquivo → Fazer download → Microsoft Excel (.xlsx).');
      setPlan(await planProductImport(await readXlsx(await f.arrayBuffer())));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const todo = plan?.products.filter((p) => !p.exists) ?? [];
  const check = plan ? summarizeCheck(plan) : null;
  const skuCount = todo.reduce((a, p) => a + p.skus.length, 0) + (check?.missingSkus ?? 0);
  const neg = todo.reduce((a, p) => a + p.skus.filter((s) => s.stock < 0).length, 0);
  const nothing = !!plan && !todo.length && !check?.missingSkus;

  const confirm = async () => {
    if (!plan || !operator) return;
    setBusy(true);
    try {
      const r = await applyProductImport(operator.id, plan, stockMode, (d, t) => setProgress(`${d} de ${t}`));
      toast('success', `Importados ${r.products} produto(s) e ${r.skus} variação(ões)${r.stockMoves ? `, com saldo inicial em ${r.stockMoves}` : ''}.`);
      onClose();
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Importar produtos de planilha"
      icon={<FileSpreadsheet size={20} />}
      size="xwide"
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={busy} disabled={!plan || nothing} onClick={confirm}>
            <Upload size={16} /> {busy ? `Importando ${progress}` : nothing ? 'Nada novo para importar' : `Importar ${todo.length} produto(s) e ${skuCount} variação(ões)`}
          </Button>
        </>
      }
    >
      <div className="stack">
        <p className="small muted">
          Formato aceito: aba <b>Produtos</b> (Nome, Código, Código de barras, Marca, Categoria, Preço de venda, Custo atual, Estoque atual…) e aba <b>Variações</b> (Produto, Nome da variação, Código, Código de barras, Preço, Custo, Estoque…). Produtos com o mesmo nome de um já cadastrado são ignorados, então importar de novo não duplica.
        </p>
        <Field label="Planilha (.xlsx)">
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => load(e.target.files?.[0])} disabled={busy} />
        </Field>
        {err && <Alert tone="danger">{err}</Alert>}
        {plan && (
          <>
            {check && check.productsFound > 0 && (
              <div className="stack" style={{ gap: 8 }}>
                <b>Conferência com o que já está cadastrado</b>
                <Alert tone={check.productsMissing || check.missingSkus || check.diffs.length ? 'warn' : 'ok'}>
                  Produtos da planilha cadastrados: <b>{check.productsFound} de {check.productsTotal}</b> · Variações cadastradas: <b>{check.skusFound} de {check.skusTotal}</b>
                  {check.productsMissing > 0 && <> · Faltam <b>{check.productsMissing}</b> produto(s)</>}
                  {check.missingSkus > 0 && <> · Faltam <b>{check.missingSkus}</b> variação(ões)</>}
                  {' · '}Divergências de preço, custo ou código: <b>{check.diffs.length}</b>
                </Alert>
                {check.diffs.length > 0 && (
                  <details open>
                    <summary className="small"><b>{check.diffs.length} divergência(s)</b> — o importador não altera produtos existentes; corrija no cadastro se for o caso</summary>
                    <ul className="small" style={{ maxHeight: 180, overflow: 'auto' }}>{check.diffs.map((w, i) => <li key={i}>{w}</li>)}</ul>
                  </details>
                )}
                {check.codeNotes.length > 0 && (
                  <details>
                    <summary className="small">{check.codeNotes.length} código(s) repetido(s) na planilha, mantido(s) só na primeira variação (esperado)</summary>
                    <ul className="small" style={{ maxHeight: 180, overflow: 'auto' }}>{check.codeNotes.map((w, i) => <li key={i}>{w}</li>)}</ul>
                  </details>
                )}
                {check.stockDiffs.length > 0 && (
                  <details>
                    <summary className="small">{check.stockDiffs.length} saldo(s) diferente(s) da planilha (normal depois de vendas, entradas ou se os negativos começaram em 0)</summary>
                    <ul className="small" style={{ maxHeight: 180, overflow: 'auto' }}>{check.stockDiffs.map((w, i) => <li key={i}>{w}</li>)}</ul>
                  </details>
                )}
              </div>
            )}
            <div className="row">
              <Badge tone="ok">{todo.length} produto(s) novos</Badge>
              <Badge>{skuCount} variação(ões)</Badge>
              {plan.products.length > todo.length && <Badge tone="warn">{plan.products.length - todo.length} já cadastrado(s)</Badge>}
              <span className="small muted">{fileName}</span>
            </div>
            <Field label="Estoque atual da planilha" hint={neg ? `${neg} variação(ões) estão com estoque negativo na planilha.` : undefined}>
              <Select value={stockMode} onChange={(v) => setStockMode(v as StockMode)}>
                <option value="positivos">Lançar só saldos positivos (negativos começam em 0)</option>
                <option value="todos">Lançar todos os saldos, inclusive negativos</option>
                <option value="nenhum">Não lançar estoque (começar tudo em 0)</option>
              </Select>
            </Field>
            <Alert tone="info">Dados fiscais (NCM, CEST, origem) não estão na planilha e ficam pendentes. Use “Puxar dados fiscais” com as notas de compra ou preencha com o contador.</Alert>
            {plan.warnings.length > 0 && (
              <details>
                <summary className="small"><b>{plan.warnings.length} aviso(s)</b> — códigos repetidos ficam só na primeira variação</summary>
                <ul className="small" style={{ maxHeight: 180, overflow: 'auto' }}>
                  {plan.warnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              </details>
            )}
            <div style={{ maxHeight: 360, overflow: 'auto' }}>
              <table className="table">
                <thead>
                  <tr><th>Produto / variação</th><th>Código</th><th>Cód. barras</th><th className="num">Custo</th><th className="num">Preço</th><th className="num">Estoque</th></tr>
                </thead>
                <tbody>
                  {plan.products.map((p) => [
                    <tr key={p.name} style={p.exists ? { opacity: 0.5 } : undefined}>
                      <td colSpan={6}><b>{p.name}</b> <span className="small muted">{[p.brand, p.category].filter(Boolean).join(' · ')}</span>{p.exists && <> <Badge tone="warn">já cadastrado</Badge></>}</td>
                    </tr>,
                    ...p.skus.map((s, i) => (
                      <tr key={p.name + i} style={p.exists ? { opacity: 0.5 } : undefined}>
                        <td className="small" style={{ paddingLeft: 24 }}>{s.variantName || '(única)'}</td>
                        <td className="small">{s.internalCode || '—'}</td>
                        <td className="small">{s.barcode || '—'}</td>
                        <td className="num small">{formatBRL(s.costCents)}</td>
                        <td className="num small">{formatBRL(s.priceCents)}</td>
                        <td className="num small">{formatQty(s.stock)}</td>
                      </tr>
                    )),
                  ])}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
