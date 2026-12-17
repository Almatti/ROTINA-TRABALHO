// Cadastro de produtos e variações (SKUs), com imagem, códigos, custo/preço e dados fiscais.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDelete } from '../app/useDelete';
import { deleteProduct } from '../services/deletions';
import { Barcode, Copy, FileText, Globe, ImagePlus, Layers, Plus, Power, Search, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { db } from '../data/db';
import type { FiscalData, Product, Sku } from '../domain/types';
import { formatBRL, formatBp, formatQty } from '../domain/money';
import { fmtDateTime } from '../domain/dates';
import { pricing } from '../domain/pricing';
import { validCest, validGtin, validNcm } from '../domain/importers';
import { useApp } from '../app/context';
import { searchCatalog, useCatalog, useLookups } from '../app/hooks';
import { newProduct, newSku, prepareImage, saveCategory, saveProduct, saveSupplier, setProductActive, storeImage } from '../services/products';
import { linkedCost, linkedUnits, manualStockMovement } from '../services/stock';
import { WebImageModal } from './WebImageModal';
import { standardizeAllImages } from '../services/imageStandard';
import { BulkFiscalPullModal, ProductFiscalPullModal } from './FiscalPull';
import { ProductSheetImportModal } from './ProductSheetImport';
import { Alert, Badge, Button, Card, Empty, Field, Input, Modal, MoneyInput, NumberInput, Select, Switch, Tabs, Thumb } from '../ui/kit';

export function ProdutosPage() {
  const { routeParam, go, operator, fail, toast, confirm } = useApp();
  const { list } = useCatalog();
  const { categories } = useLookups();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [status, setStatus] = useState<'ativos' | 'inativos' | 'todos'>('ativos');
  const [editing, setEditing] = useState<{ productId?: string; code?: string } | null>(null);
  const [bulkFiscal, setBulkFiscal] = useState(false);
  const [sheetImport, setSheetImport] = useState(false);
  const [stdProgress, setStdProgress] = useState<string>('');
  const standardize = async () => {
    const r = await confirm({ title: 'Padronizar fotos', message: 'Todas as fotos dos produtos ficam no mesmo padrão: quadradas, fundo branco, produto inteiro e centralizado, com a mesma margem (as bordas vazias são cortadas). As fotos novas já entram assim. Pode levar alguns segundos.', confirmLabel: 'Padronizar' });
    if (!r) return;
    try {
      const res = await standardizeAllImages(operator!.id, (d, t) => setStdProgress(`${d}/${t}`));
      toast('success', res.ok ? `${res.ok} foto(s) padronizada(s).${res.failed ? ` ${res.failed} não puderam ser lidas.` : ''}` : 'Todas as fotos já estavam padronizadas.');
    } catch (e) {
      fail(e);
    } finally {
      setStdProgress('');
    }
  };

  useEffect(() => {
    if (routeParam.startsWith('novo:')) {
      setEditing({ code: routeParam.slice(5) });
      go('produtos');
    } else if (routeParam.startsWith('editar:')) {
      setEditing({ productId: routeParam.slice(7) });
      go('produtos');
    }
  }, [routeParam, go]);

  const groups = useMemo(() => {
    const filtered = searchCatalog(list, q).filter((e) => (!cat || e.product.categoryId === cat) && (status === 'todos' || (status === 'ativos' ? e.product.active : !e.product.active)));
    const m = new Map<string, typeof filtered>();
    for (const e of filtered) m.set(e.product.id, [...(m.get(e.product.id) ?? []), e]);
    return [...m.values()];
  }, [list, q, cat, status]);

  return (
    <>
      <Card>
        <div className="row">
          <div className="input-icon grow" style={{ minWidth: 220 }}>
            <Search size={18} />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, código interno ou código de barras" />
          </div>
          <Select value={cat} onChange={setCat} style={{ width: 200 }}>
            <option value="">Todas as categorias</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <Tabs value={status} onChange={setStatus} items={[{ value: 'ativos', label: 'Ativos' }, { value: 'inativos', label: 'Inativos' }, { value: 'todos', label: 'Todos' }]} />
          <Button onClick={() => setSheetImport(true)} title="Cadastra produtos e variações a partir de uma planilha .xlsx">
            <Upload size={16} /> Importar planilha
          </Button>
          <Button onClick={standardize} loading={!!stdProgress} title="Deixa todas as fotos no mesmo padrão (quadradas, fundo branco, centralizadas)">
            <ImagePlus size={16} /> {stdProgress ? `Padronizando ${stdProgress}` : 'Padronizar fotos'}
          </Button>
          <Button onClick={() => setBulkFiscal(true)} title="Preenche NCM, CEST e origem a partir das NF-e de compra">
            <FileText size={16} /> Puxar dados fiscais
          </Button>
          <Button variant="primary" onClick={() => setEditing({})}>
            <Plus size={16} /> Novo produto
          </Button>
        </div>
      </Card>
      <Card title={`${groups.length} produto(s)`} sub="Clique para editar. Variações são SKUs independentes para venda, estoque e relatórios.">
        {groups.length === 0 ? (
          <Empty title="Nenhum produto encontrado">
            <Button variant="primary" onClick={() => setEditing({ code: /^\d{6,}$/.test(q) ? q : '' })}>
              <Plus size={16} /> Cadastrar
            </Button>
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Produto</th>
                  <th className="hide-mobile">Categoria</th>
                  <th className="hide-mobile">Códigos</th>
                  <th className="num">Preço</th>
                  <th className="num">Estoque</th>
                  <th>Situação</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const p = g[0].product;
                  const prices = g.map((e) => e.sku.priceCents);
                  const stock = g.reduce((a, e) => a + (e.linked ? 0 : e.sku.stockQty), 0);
                  const fiscalPending = g.some((e) => e.sku.fiscal.review !== 'revisado');
                  return (
                    <tr key={p.id} className="clickable" onClick={() => setEditing({ productId: p.id })}>
                      <td>
                        <div className="row nowrap">
                          <Thumb imageId={p.imageId || g[0].sku.imageId} />
                          <div style={{ minWidth: 0 }}>
                            <div className="strong ellipsis">{p.name}</div>
                            <div className="tiny muted">{p.hasVariants ? `${g.length} variação(ões): ${g.map((e) => e.sku.variantName).join(', ')}` : p.brand || p.unit}</div>
                          </div>
                        </div>
                      </td>
                      <td className="small hide-mobile">{categories.find((c) => c.id === p.categoryId)?.name ?? '—'}</td>
                      <td className="tiny hide-mobile">{g.flatMap((e) => [e.sku.internalCode, ...e.sku.barcodes]).filter(Boolean).slice(0, 3).join(' · ') || '—'}</td>
                      <td className="num">{Math.min(...prices) === Math.max(...prices) ? formatBRL(prices[0]) : `${formatBRL(Math.min(...prices))} – ${formatBRL(Math.max(...prices))}`}</td>
                      <td className="num">
                        <Badge tone={stock < 0 ? 'danger' : g.some((e) => !e.linked && e.sku.stockQty <= e.sku.minStock) ? 'warn' : 'ok'}>{formatQty(stock)}</Badge>
                      </td>
                      <td>
                        <div className="row" style={{ gap: 4 }}>
                          <Badge tone={p.active ? 'ok' : 'neutral'}>{p.active ? 'ativo' : 'inativo'}</Badge>
                          {fiscalPending && <Badge tone="warn">fiscal pendente</Badge>}
                          {!g.every((e) => e.sku.priceCents) && <Badge tone="danger">sem preço</Badge>}
                        </div>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon
                          title={p.active ? 'Desativar' : 'Ativar'}
                          onClick={async () => {
                            const r = await confirm({ title: p.active ? 'Desativar produto' : 'Ativar produto', message: p.active ? `"${p.name}" deixará de aparecer no PDV. O histórico é mantido.` : `Reativar "${p.name}"?` });
                            if (!r) return;
                            try {
                              await setProductActive(operator!.id, p.id, !p.active);
                              toast('success', p.active ? 'Produto desativado.' : 'Produto ativado.');
                            } catch (e) {
                              fail(e);
                            }
                          }}
                        >
                          <Power size={15} />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {bulkFiscal && <BulkFiscalPullModal onClose={() => setBulkFiscal(false)} />}
      {sheetImport && <ProductSheetImportModal onClose={() => setSheetImport(false)} />}
      {editing && <ProductEditor productId={editing.productId} initialCode={editing.code} onClose={() => setEditing(null)} />}
    </>
  );
}

interface SkuForm extends Sku {
  initialStock: number;
  isNew: boolean;
  newImage?: Blob;
}

export function ProductEditor({ productId, initialCode, onClose }: { productId?: string; initialCode?: string; onClose: () => void }) {
  const { operator, settings, toast, fail, confirm, isAdmin } = useApp();
  const { categories, suppliers } = useLookups();
  const del = useDelete();
  const existing = useLiveQuery(async () => {
    if (!productId) return null;
    const p = await db.products.get(productId);
    const skus = await db.skus.where('productId').equals(productId).toArray();
    return p ? { p, skus } : null;
  }, [productId]);
  const [product, setProduct] = useState<Product | null>(null);
  const [skus, setSkus] = useState<SkuForm[]>([]);
  const [newImage, setNewImage] = useState<Blob | null>(null);
  const [removedImages, setRemovedImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [openSku, setOpenSku] = useState(0);
  const [tab, setTab] = useState<'dados' | 'fiscal' | 'historico'>('dados');
  const fileRef = useRef<HTMLInputElement>(null);
  // undefined = fechado; null = foto do produto; número = foto da variação
  const [webFor, setWebFor] = useState<number | null | undefined>(undefined);
  const [pullFiscal, setPullFiscal] = useState(false);
  const [packDiv, setPackDiv] = useState<number | null>(null); // dividir custo da embalagem
  const [packTax, setPackTax] = useState(0); // impostos/despesas da embalagem (ST, IPI, frete…)
  const [unitForm, setUnitForm] = useState<{ per: number; price: number } | null>(null); // criar variação "por unidade"

  useEffect(() => {
    if (product) return;
    if (productId && existing) {
      setProduct(existing.p);
      setSkus(existing.skus.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((s) => ({ ...s, initialStock: 0, isNew: false })));
    } else if (!productId) {
      const p = newProduct();
      setProduct(p);
      setSkus([{ ...newSku(p.id), barcodes: initialCode ? [initialCode] : [], initialStock: 0, isNew: true }]);
    }
  }, [existing, productId, product, initialCode]);

  const previewUrl = useMemo(() => (newImage ? URL.createObjectURL(newImage) : ''), [newImage]);
  useEffect(() => () => (previewUrl ? URL.revokeObjectURL(previewUrl) : undefined), [previewUrl]);

  if (!product) return null;
  const setSku = (i: number, patch: Partial<SkuForm>) => setSkus(skus.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const setFiscal = (i: number, patch: Partial<FiscalData>) => setSku(i, { fiscal: { ...skus[i].fiscal, ...patch, updatedAt: new Date().toISOString(), source: patch.review ? skus[i].fiscal.source : 'manual' } });

  const pickImage = async (file: File | undefined, skuIndex?: number) => {
    if (!file) return;
    try {
      const blob = await prepareImage(file);
      if (skuIndex == null) setNewImage(blob);
      else setSku(skuIndex, { newImage: blob });
    } catch (e) {
      fail(e);
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      let imageId = product.imageId;
      if (newImage) {
        if (product.imageId) setRemovedImages((r) => [...r, product.imageId]);
        imageId = await storeImage(newImage);
      }
      const finalSkus: Sku[] = [];
      for (const s of skus) {
        let img = s.imageId;
        if (s.newImage) img = await storeImage(s.newImage);
        const { initialStock: _i, isNew: _n, newImage: _ni, ...rest } = s;
        finalSkus.push({ ...rest, imageId: img, unit: rest.unit || product.unit });
      }
      await saveProduct(operator!.id, { product: { ...product, imageId, hasVariants: skus.length > 1 || product.hasVariants }, skus: finalSkus, removedImageIds: [...removedImages, ...(newImage && product.imageId ? [product.imageId] : [])] });
      for (const s of skus) if (s.isNew && s.initialStock > 0) await manualStockMovement(operator!.id, s.id, 'entrada', s.initialStock, 'Estoque inicial no cadastro');
      toast('success', `Produto "${product.name}" salvo.`);
      onClose();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const s = skus[openSku];
  const pr = s ? pricing(s.costCents, s.priceCents, settings.minMarginBp, settings.targetMarginBp) : null;

  return (
    <Modal title={productId ? 'Editar produto' : 'Novo produto'} size="xwide" onClose={onClose} footer={
      <>
        {productId && isAdmin && (
          <Button variant="danger" style={{ marginRight: 'auto' }} onClick={async () => {
            if (await del({ title: 'Excluir produto', message: `"${product.name}" e todas as variações, fotos, histórico de preço e movimentações de estoque serão apagados. As vendas antigas continuam mostrando o nome do item. Se só quer parar de vender, use "Desativar".`, run: (op, reason) => deleteProduct(op, productId, reason), done: 'Produto excluído.' })) onClose();
          }}><Trash2 size={16} /> Excluir produto</Button>
        )}
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="primary" size="lg" onClick={save} loading={busy}>Salvar produto</Button>
      </>
    }>
      <div className="grid editor-grid">
        <div className="stack">
          <div className="row nowrap">
            {previewUrl ? <div className="thumb xl"><img src={previewUrl} alt="" /></div> : <Thumb imageId={product.imageId} size="xl" />}
            <div className="stack">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => pickImage(e.target.files?.[0])} />
              <Button size="sm" onClick={() => fileRef.current?.click()}>
                <ImagePlus size={15} /> {product.imageId || newImage ? 'Trocar' : 'Foto'}
              </Button>
              <Button size="sm" variant="soft" onClick={() => setWebFor(null)}>
                <Globe size={15} /> Da web
              </Button>
              {(product.imageId || newImage) && (
                <Button size="sm" variant="ghost" onClick={() => { if (product.imageId) setRemovedImages([...removedImages, product.imageId]); setProduct({ ...product, imageId: '' }); setNewImage(null); }}>
                  <Trash2 size={15} /> Remover
                </Button>
              )}
              <span className="tiny muted">JPG, PNG, WEBP · reduzida para 800px, guardada localmente.</span>
            </div>
          </div>
          <Field label="Nome do produto">
            <Input value={product.name} onChange={(e) => setProduct({ ...product, name: e.target.value })} autoFocus placeholder="Ex.: Refrigerante lata 350 ml" />
          </Field>
          <Field label="Descrição curta">
            <Input value={product.description} onChange={(e) => setProduct({ ...product, description: e.target.value })} />
          </Field>
          <div className="grid cols-2 keep-2">
            <Field label="Categoria">
              <Select
                value={product.categoryId}
                onChange={async (v) => {
                  if (v === '__new') {
                    const name = window.prompt('Nome da nova categoria');
                    if (name) {
                      try {
                        const c = await saveCategory(operator!.id, name);
                        setProduct({ ...product, categoryId: c.id });
                      } catch (e) {
                        fail(e);
                      }
                    }
                  } else setProduct({ ...product, categoryId: v });
                }}
              >
                <option value="">—</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="__new">+ Nova categoria…</option>
              </Select>
            </Field>
            <Field label="Marca">
              <Input value={product.brand} onChange={(e) => setProduct({ ...product, brand: e.target.value })} />
            </Field>
            <Field label="Unidade de venda">
              <Select value={product.unit} onChange={(v) => { setProduct({ ...product, unit: v }); setSkus(skus.map((x) => ({ ...x, unit: v }))); }}>
                {['UN', 'KG', 'G', 'L', 'ML', 'CX', 'PCT', 'DZ', 'M'].map((u) => <option key={u}>{u}</option>)}
              </Select>
            </Field>
            <Field label="Fornecedor">
              <Select
                value={product.supplierId}
                onChange={async (v) => {
                  if (v === '__new') {
                    const name = window.prompt('Nome do fornecedor');
                    if (name) {
                      try {
                        const sp = await saveSupplier(operator!.id, { name });
                        setProduct({ ...product, supplierId: sp.id });
                      } catch (e) {
                        fail(e);
                      }
                    }
                  } else setProduct({ ...product, supplierId: v });
                }}
              >
                <option value="">—</option>
                {suppliers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="__new">+ Novo fornecedor…</option>
              </Select>
            </Field>
          </div>
          <Field label="Observações internas">
            <textarea className="input" value={product.notes} onChange={(e) => setProduct({ ...product, notes: e.target.value })} />
          </Field>
          <Switch checked={product.active} onChange={(v) => setProduct({ ...product, active: v })} label="Produto ativo" />
          {productId && <p className="tiny muted">Criado em {fmtDateTime(product.createdAt)} · alterado em {fmtDateTime(product.updatedAt)}</p>}
        </div>

        <div className="stack">
          <div className="row between">
            <div className="row">
              <Layers size={18} />
              <strong>Variações / SKUs</strong>
              <Switch
                checked={product.hasVariants || skus.length > 1}
                onChange={(v) => {
                  if (!v && skus.length > 1) return toast('warn', 'Remova as variações extras antes (as já usadas em vendas só podem ser desativadas).');
                  setProduct({ ...product, hasVariants: v });
                }}
                label={<span className="small">Possui variações (sabor, tamanho, embalagem)</span>}
              />
            </div>
            {(product.hasVariants || skus.length > 1) && (
              <Button size="sm" variant="soft" onClick={() => { setSkus([...skus, { ...newSku(product.id), unit: product.unit, costCents: s?.costCents ?? 0, priceCents: s?.priceCents ?? 0, fiscal: { ...(s?.fiscal ?? newSku('').fiscal) }, initialStock: 0, isNew: true }]); setOpenSku(skus.length); }}>
                <Plus size={14} /> Variação
              </Button>
            )}
          </div>
          {skus.length > 1 && (
            <div className="row" style={{ gap: 6 }}>
              {skus.map((x, i) => (
                <button key={x.id} className={`chip ${i === openSku ? 'active' : ''}`} onClick={() => setOpenSku(i)}>
                  {x.variantName || `Variação ${i + 1}`}
                  {!x.active && ' (inativa)'}
                </button>
              ))}
            </div>
          )}
          {s && (
            <div className="card flat stack" key={s.id}>
              <Tabs value={tab} onChange={setTab} items={[{ value: 'dados', label: 'Venda e estoque' }, { value: 'fiscal', label: <span className="row nowrap" style={{ gap: 6 }}>Fiscal {s.fiscal.review !== 'revisado' && <ShieldAlert size={14} />}</span> }, { value: 'historico', label: 'Histórico de preço' }]} />
              {tab === 'dados' && (
                <>
                  {(product.hasVariants || skus.length > 1) && (
                    <Field label="Nome da variação">
                      <Input value={s.variantName} onChange={(e) => setSku(openSku, { variantName: e.target.value })} placeholder="Ex.: Morango, 2 L, Caixa c/ 12" />
                    </Field>
                  )}
                  <div className="grid cols-2">
                    <Field label="Código interno">
                      <Input value={s.internalCode} onChange={(e) => setSku(openSku, { internalCode: e.target.value.trim() })} />
                    </Field>
                    <Field label="Códigos de barras (separe por vírgula)" hint={s.barcodes.some((b) => /^\d+$/.test(b) && !validGtin(b)) ? '⚠ algum código não tem dígito verificador GTIN válido' : 'EAN/GTIN; pode ter mais de um'}>
                      <div className="input-icon">
                        <Barcode size={18} />
                        <Input value={s.barcodes.join(', ')} onChange={(e) => setSku(openSku, { barcodes: e.target.value.split(/[,;\s]+/).filter(Boolean) })} />
                      </div>
                    </Field>
                    {s.stockLink ? (
                    <Field label="Custo da unidade" hint="Calculado: custo do maço ÷ unidades por maço (atualiza sozinho).">
                      <Input value={formatBRL(linkedCost(skus.find((x) => x.id === s.stockLink!.skuId)?.costCents ?? s.costCents, s.stockLink.perPack))} readOnly />
                    </Field>
                    ) : (
                    <Field
                      label="Custo unitário"
                      hint={
                        packDiv == null ? (
                          <button type="button" className="link" onClick={() => setPackDiv(s.packQty > 1 ? s.packQty : 12)}>Custo está pela caixa ou sem impostos? Recalcular</button>
                        ) : undefined
                      }
                    >
                      <MoneyInput value={s.costCents} onChange={(c) => setSku(openSku, { costCents: c })} />
                    </Field>
                    )}
                    <Field label="Preço de venda" hint={pr && pr.marginBp != null ? `Margem ${formatBp(pr.marginBp)} · markup ${pr.markupBp != null ? formatBp(pr.markupBp) : '—'}` : undefined}>
                      <MoneyInput value={s.priceCents} onChange={(c) => setSku(openSku, { priceCents: c })} />
                    </Field>
                  </div>
                  {packDiv != null && (
                    <div className="row card flat" style={{ padding: 10 }}>
                      <span className="small">(Embalagem {formatBRL(s.costCents)} + impostos/desp.</span>
                      <div style={{ width: 120 }} title="ICMS-ST + FCP-ST + IPI + frete + seguro + outras despesas − desconto desta embalagem, como na nota">
                        <MoneyInput value={packTax} onChange={setPackTax} />
                      </div>
                      <span className="small">) ÷</span>
                      <div style={{ width: 80 }}>
                        <NumberInput value={packDiv} min={1} decimals={0} onChange={(n) => setPackDiv(n)} aria-label="Unidades na embalagem" />
                      </div>
                      <span className="small">unidades = <b>{formatBRL(Math.round((s.costCents + packTax) / (packDiv > 0 ? packDiv : 1)))}</b> por unidade</span>
                      <Button size="sm" variant="primary" disabled={!(packDiv > 1 || packTax)} onClick={() => { setSku(openSku, { costCents: Math.round((s.costCents + packTax) / (packDiv > 0 ? packDiv : 1)) }); setPackDiv(null); setPackTax(0); toast('info', 'Custo recalculado. Salve o produto para gravar (fica no histórico de preço).'); }}>Aplicar</Button>
                      <Button size="sm" variant="ghost" onClick={() => { setPackDiv(null); setPackTax(0); }}>Cancelar</Button>
                    </div>
                  )}
                  {pr && s.costCents > 0 && (
                    <div className="row">
                      {pr.belowMin && <Badge tone="danger">Abaixo da margem mínima ({formatBp(settings.minMarginBp)})</Badge>}
                      <Button size="sm" variant="ghost" onClick={() => setSku(openSku, { priceCents: pr.priceForMinCents ?? s.priceCents })}>
                        Mín. {formatBp(settings.minMarginBp)}: {formatBRL(pr.priceForMinCents ?? 0)}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setSku(openSku, { priceCents: pr.priceForTargetCents ?? s.priceCents })}>
                        Desejada {formatBp(settings.targetMarginBp)}: {formatBRL(pr.priceForTargetCents ?? 0)}
                      </Button>
                    </div>
                  )}
                  {s.stockLink ? (
                    <LinkedStockInfo sku={s} parent={skus.find((x) => x.id === s.stockLink!.skuId)} onPer={(n) => setSku(openSku, { stockLink: { ...s.stockLink!, perPack: n } })} onOpenParent={() => setOpenSku(skus.findIndex((x) => x.id === s.stockLink!.skuId))} />
                  ) : (
                  <>
                  <div className="grid cols-3 keep-2">
                    <Field label="Unidade">
                      <Input value={s.unit} onChange={(e) => setSku(openSku, { unit: e.target.value.toUpperCase() })} />
                    </Field>
                    <Field label="Unid. por embalagem">
                      <NumberInput value={s.packQty} min={0} onChange={(n) => setSku(openSku, { packQty: n })} />
                    </Field>
                    <Field label="Estoque mínimo">
                      <NumberInput value={s.minStock} min={0} onChange={(n) => setSku(openSku, { minStock: n })} />
                    </Field>
                  </div>
                  {s.isNew ? (
                    <Field label="Estoque inicial" hint="Gera uma movimentação de entrada rastreável.">
                      <NumberInput value={s.initialStock} min={0} onChange={(n) => setSku(openSku, { initialStock: n })} />
                    </Field>
                  ) : (
                    <Alert>Saldo atual: <b>{formatQty(s.stockQty)}</b>. Para alterar, use Estoque → movimentação (motivo obrigatório).</Alert>
                  )}
                  {(() => {
                    const children = skus.filter((x) => x.stockLink?.skuId === s.id);
                    if (children.length)
                      return (
                        <Alert tone="info">
                          Também vendido <b>por unidade</b>:{' '}
                          {children.map((c) => (
                            <button key={c.id} type="button" className="link" onClick={() => setOpenSku(skus.indexOf(c))}>
                              {c.variantName} ({c.stockLink!.perPack} un. por maço, {formatBRL(c.priceCents)} cada)
                            </button>
                          ))}
                          . No PDV aparece a escolha "Maço ou unidade".
                        </Alert>
                      );
                    if (s.unit === 'KG') return null;
                    if (!unitForm)
                      return (
                        <div className="row between card flat" style={{ padding: 10 }}>
                          <span className="small muted">Vende este maço/pacote fechado e também a unidade solta (cigarro, palheiro…)?</span>
                          <Button size="sm" variant="soft" onClick={() => { const per = s.packQty > 1 ? s.packQty : 20; setUnitForm({ per, price: Math.round(s.priceCents / per) }); }}>
                            <Plus size={14} /> Vender também por unidade
                          </Button>
                        </div>
                      );
                    return (
                      <div className="card flat stack" style={{ padding: 12 }}>
                        <strong className="small">Venda por unidade</strong>
                        <div className="grid cols-2">
                          <Field label="Unidades em cada maço/pacote">
                            <NumberInput value={unitForm.per} min={2} decimals={0} onChange={(n) => setUnitForm({ ...unitForm, per: n })} />
                          </Field>
                          <Field label="Preço da unidade" hint={unitForm.per > 1 ? `Custo da unidade: ${formatBRL(linkedCost(s.costCents, unitForm.per))}` : undefined}>
                            <MoneyInput value={unitForm.price} onChange={(c) => setUnitForm({ ...unitForm, price: c })} />
                          </Field>
                        </div>
                        <p className="tiny muted">Cria a variação "{(s.variantName || 'Maço') + ' – unidade'}". Ela não tem estoque próprio: cada unidade vendida baixa 1/{unitForm.per || '?'} deste maço. Entradas e contagens continuam sendo feitas no maço.</p>
                        <div className="row">
                          <Button size="sm" variant="primary" disabled={!(unitForm.per >= 2 && Number.isInteger(unitForm.per)) || unitForm.price <= 0} onClick={() => {
                            const baseName = s.variantName || 'Maço';
                            const child: SkuForm = {
                              ...newSku(product.id),
                              variantName: `${baseName} – unidade`,
                              internalCode: s.internalCode ? `${s.internalCode}-UN` : '',
                              unit: 'UN',
                              packQty: 1,
                              costCents: linkedCost(s.costCents, unitForm.per),
                              priceCents: unitForm.price,
                              fiscal: { ...s.fiscal },
                              stockLink: { skuId: s.id, perPack: unitForm.per },
                              initialStock: 0,
                              isNew: true,
                            };
                            const next = skus.map((x, i) => (i === openSku && !x.variantName ? { ...x, variantName: baseName } : x));
                            setSkus([...next, child]);
                            setProduct({ ...product, hasVariants: true });
                            setOpenSku(next.length);
                            setUnitForm(null);
                            toast('info', 'Variação por unidade criada. Confira e salve o produto.');
                          }}>Criar variação por unidade</Button>
                          <Button size="sm" variant="ghost" onClick={() => setUnitForm(null)}>Cancelar</Button>
                        </div>
                      </div>
                    );
                  })()}
                  </>
                  )}
                  {(product.hasVariants || skus.length > 1) && (
                    <div className="row between">
                      <div className="row">
                        <SkuImage sku={s} onWeb={() => setWebFor(openSku)} onPick={(f) => pickImage(f, openSku)} onRemove={() => { if (s.imageId) setRemovedImages([...removedImages, s.imageId]); setSku(openSku, { imageId: '', newImage: undefined }); }} />
                      </div>
                      <div className="row">
                        <Switch checked={s.active} onChange={(v) => setSku(openSku, { active: v })} label="Variação ativa" />
                        <Button size="sm" variant="ghost" onClick={() => { const c = { ...s, id: crypto.randomUUID(), variantName: s.variantName + ' (cópia)', internalCode: '', barcodes: [], imageId: '', newImage: undefined, stockQty: 0, initialStock: 0, isNew: true }; setSkus([...skus, c]); setOpenSku(skus.length); }}>
                          <Copy size={14} /> Duplicar
                        </Button>
                        {s.isNew && skus.length > 1 && (
                          <Button size="sm" variant="danger" onClick={async () => { if (await confirm({ title: 'Remover variação', message: 'Remover esta variação ainda não salva?' })) { setSkus(skus.filter((_, i) => i !== openSku)); setOpenSku(0); } }}>
                            <Trash2 size={14} />
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
              {tab === 'fiscal' && (
                <>
                  <div className="row">
                    <Button size="sm" variant="soft" onClick={() => setPullFiscal(true)}>
                      <FileText size={14} /> Puxar dados fiscais{skus.length > 1 ? ' (todas as variações)' : ''}
                    </Button>
                    {skus.length > 1 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          if (!(await confirm({ title: 'Copiar dados fiscais', message: `Copiar NCM, CEST, origem, CFOP e CST/CSOSN de "${s.variantName || 'esta variação'}" para as outras ${skus.length - 1} variação(ões)? Elas ficam pendentes de revisão.` }))) return;
                          const src = s.fiscal;
                          setSkus(skus.map((x, i) => (i === openSku ? x : { ...x, fiscal: { ...x.fiscal, ncm: src.ncm, cest: src.cest, origem: src.origem, cfopVenda: src.cfopVenda, cstCsosn: src.cstCsosn, cfopCompraRef: src.cfopCompraRef, source: src.source, sourceRef: src.sourceRef ? `${src.sourceRef} (copiado de ${s.variantName || 'outra variação'})` : '', updatedAt: new Date().toISOString(), review: 'pendente', reviewedBy: '' } })));
                          toast('success', 'Copiado. Salve o produto para gravar.');
                        }}
                      >
                        <Copy size={14} /> Copiar para as outras variações
                      </Button>
                    )}
                  </div>
                  <FiscalForm f={s.fiscal} onChange={(patch) => setFiscal(openSku, patch)} reviewer={operator?.name ?? ''} />
                </>
              )}
              {tab === 'historico' && <PriceHistoryList skuId={s.id} />}
            </div>
          )}
        </div>
      </div>
      {pullFiscal && (
        <ProductFiscalPullModal
          productName={product.name}
          supplierId={product.supplierId}
          skus={skus}
          onClose={() => setPullFiscal(false)}
          onApply={(by) => {
            setSkus(skus.map((x) => (by[x.id] ? { ...x, fiscal: by[x.id] } : x)));
            setPullFiscal(false);
            toast('success', `Dados fiscais preenchidos em ${Object.keys(by).length} variação(ões). Confira e salve o produto.`);
          }}
        />
      )}
      {webFor !== undefined && (
        <WebImageModal
          query={[product.name, product.brand, webFor != null ? skus[webFor]?.variantName : ''].filter(Boolean).join(' ')}
          onClose={() => setWebFor(undefined)}
          onPick={(f) => pickImage(f, webFor ?? undefined)}
        />
      )}
    </Modal>
  );
}

function SkuImage({ sku, onPick, onRemove, onWeb }: { sku: SkuForm; onPick: (f: File | undefined) => void; onRemove: () => void; onWeb: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const url = useMemo(() => (sku.newImage ? URL.createObjectURL(sku.newImage) : ''), [sku.newImage]);
  return (
    <>
      {url ? <div className="thumb"><img src={url} alt="" /></div> : <Thumb imageId={sku.imageId} />}
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => onPick(e.target.files?.[0])} />
      <Button size="sm" variant="ghost" onClick={() => ref.current?.click()}>
        <Upload size={14} /> Foto da variação
      </Button>
      <Button size="sm" variant="ghost" onClick={onWeb}>
        <Globe size={14} /> Da web
      </Button>
      {(sku.imageId || sku.newImage) && <Button size="sm" variant="ghost" icon onClick={onRemove} aria-label="Remover foto"><Trash2 size={14} /></Button>}
    </>
  );
}

const SOURCE_LABEL = { manual: 'Digitado manualmente', nfe_compra: 'Importado de NF-e de compra', consulta_oficial: 'Consulta em fonte oficial' };

function FiscalForm({ f, onChange, reviewer }: { f: FiscalData; onChange: (p: Partial<FiscalData>) => void; reviewer: string }) {
  return (
    <div className="stack">
      <Alert tone="warn">
        Dados fiscais devem ser conferidos pelo contador. O sistema <b>não</b> sugere classificação pelo nome do produto e não há consulta oficial automática configurada. Use “Puxar dados fiscais” para trazer NCM, CEST e origem das NF-e de compra; isso reflete a operação do fornecedor e precisa de revisão.
      </Alert>
      <div className="row">
        <Badge tone="neutral">Origem: {SOURCE_LABEL[f.source]}</Badge>
        {f.sourceRef && <span className="tiny muted ellipsis" style={{ maxWidth: 380 }}>{f.sourceRef}</span>}
        <Badge tone={f.review === 'revisado' ? 'ok' : f.review === 'conflito' ? 'danger' : 'warn'}>{f.review === 'revisado' ? `Revisado por ${f.reviewedBy}` : f.review === 'conflito' ? 'Conflito' : 'Pendente de revisão'}</Badge>
      </div>
      <div className="grid cols-3 keep-2">
        <Field label="NCM" error={f.ncm && !validNcm(f.ncm) ? 'NCM tem 8 dígitos' : null}>
          <Input value={f.ncm} inputMode="numeric" onChange={(e) => onChange({ ncm: e.target.value.replace(/\D/g, '').slice(0, 8), review: 'pendente' })} />
        </Field>
        <Field label="CEST (se aplicável)" error={!validCest(f.cest) ? 'CEST tem 7 dígitos' : null}>
          <Input value={f.cest} inputMode="numeric" onChange={(e) => onChange({ cest: e.target.value.replace(/\D/g, '').slice(0, 7), review: 'pendente' })} />
        </Field>
        <Field label="Origem da mercadoria">
          <Select value={f.origem} onChange={(v) => onChange({ origem: v, review: 'pendente' })}>
            <option value="">—</option>
            {['0 – Nacional', '1 – Estrangeira (importação direta)', '2 – Estrangeira (mercado interno)', '3 – Nacional, importação > 40%', '4 – Nacional, processos básicos', '5 – Nacional, importação ≤ 40%', '6 – Estrangeira sem similar (direta)', '7 – Estrangeira sem similar (interno)', '8 – Nacional, importação > 70%'].map((o) => (
              <option key={o} value={o[0]}>{o}</option>
            ))}
          </Select>
        </Field>
        <Field label="CFOP da venda">
          <Input value={f.cfopVenda} inputMode="numeric" onChange={(e) => onChange({ cfopVenda: e.target.value.replace(/\D/g, '').slice(0, 4), review: 'pendente' })} />
        </Field>
        <Field label="CST / CSOSN">
          <Input value={f.cstCsosn} onChange={(e) => onChange({ cstCsosn: e.target.value.slice(0, 4), review: 'pendente' })} />
        </Field>
        <Field label="CFOP no documento de compra" hint="Somente referência">
          <Input value={f.cfopCompraRef} disabled />
        </Field>
      </div>
      <Field label="Observações fiscais">
        <textarea className="input" value={f.observacoes} onChange={(e) => onChange({ observacoes: e.target.value })} />
      </Field>
      <div className="row">
        <Button size="sm" variant={f.review === 'revisado' ? 'ok' : 'default'} onClick={() => onChange({ review: 'revisado', reviewedBy: reviewer })}>
          Marcar como revisado por mim
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onChange({ review: 'pendente', reviewedBy: '' })}>
          Voltar para pendente
        </Button>
      </div>
    </div>
  );
}

function PriceHistoryList({ skuId }: { skuId: string }) {
  const { operators } = useApp();
  const rows = useLiveQuery(() => db.priceHistory.where('skuId').equals(skuId).reverse().sortBy('at'), [skuId]) ?? [];
  if (!rows.length) return <Empty title="Sem alterações registradas" />;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr><th>Data</th><th className="num">Custo</th><th className="num">Preço</th><th>Motivo</th><th>Por</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="small">{fmtDateTime(r.at)}</td>
              <td className="num small">{formatBRL(r.oldCostCents)} → {formatBRL(r.newCostCents)}</td>
              <td className="num small">{formatBRL(r.oldPriceCents)} → {formatBRL(r.newPriceCents)}</td>
              <td className="small">{r.reason}</td>
              <td className="small">{operators.find((o) => o.id === r.operatorId)?.name ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Variação vendida por unidade: mostra de onde sai o estoque. */
function LinkedStockInfo({ sku, parent, onPer, onOpenParent }: { sku: Sku; parent?: Sku; onPer: (n: number) => void; onOpenParent: () => void }) {
  const per = sku.stockLink!.perPack;
  return (
    <div className="stack">
      <div className="grid cols-2">
        <Field label="Unidades em cada maço/pacote" hint="Cada unidade vendida baixa 1/N do maço.">
          <NumberInput value={per} min={2} decimals={0} onChange={onPer} />
        </Field>
        <Field label="Disponível agora">
          <Input value={parent ? `${formatQty(linkedUnits(parent.stockQty, per))} un. (${formatQty(parent.stockQty)} maço(s))` : '—'} readOnly />
        </Field>
      </div>
      <Alert tone="info">
        Esta variação <b>não tem estoque próprio</b>: o estoque é o do maço{' '}
        <button type="button" className="link" onClick={onOpenParent}>{parent?.variantName || 'principal'}</button>. Entradas, NF-e e contagens são lançadas no maço. Vender 1 maço baixa 1; vender 1 unidade baixa 1/{per}.
      </Alert>
    </div>
  );
}
