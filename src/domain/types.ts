// Modelo de dados do PDV.
// Convenções:
//  - Valores monetários: inteiros em CENTAVOS (sufixo `Cents`). Nunca usar float para dinheiro.
//  - Percentuais de taxa/margem: inteiros em PONTOS-BASE (1% = 100 bp; 1,99% = 199 bp). Sufixo `Bp`.
//  - Datas/horas: string ISO 8601 (UTC) gerada por `new Date().toISOString()`.
//  - Datas "de calendário" (vigência, vencimento): 'AAAA-MM-DD'.
//  - Identificadores: string estável (UUID v4).
// O esquema foi pensado para migrar 1:1 para tabelas no Supabase/Postgres na etapa futura.

export type ID = string;
export type ISODate = string; // AAAA-MM-DD
export type ISODateTime = string;

// ---------- Configuração ----------
export type RegimeTributario = '' | 'simples' | 'simples_excesso' | 'presumido' | 'real' | 'mei';

export interface ShortcutMap {
  help: string;
  search: string;
  pay: string;
  newSale: string;
  history: string;
  cash: string;
  customer: string;
}

export interface StoreSettings {
  id: 'store';
  storeName: string;
  legalName: string;
  cnpj: string;
  ie: string;
  uf: string;
  city: string;
  address: string;
  phone: string;
  regime: RegimeTributario;
  terminalName: string;
  minMarginBp: number; // 3000 = 30%
  targetMarginBp: number; // 4000 = 40%
  allowNegativeStock: boolean;
  fiadoRequiresAdmin: boolean;
  maxDiscountBpWithoutAdmin: number;
  /** Permite somar desconto manual sobre item em promoção. Padrão: false (não acumula). */
  allowPromoStacking: boolean;
  shortcutsEnabled: boolean;
  shortcuts: ShortcutMap;
  // Preparação fiscal (sem segredos aqui). Certificado e CSC nunca ficam no navegador.
  fiscal: {
    nfceEnabled: false; // Literal: a emissão real só será habilitada com integração aprovada.
    ambiente: 'nao_configurado' | 'homologacao' | 'producao';
    credenciamentoStatus: 'desconhecido' | 'nao_iniciado' | 'em_andamento' | 'credenciado';
    certificadoStatus: 'desconhecido' | 'nao_possui' | 'possui_a1' | 'possui_a3';
    cscStatus: 'desconhecido' | 'nao_possui' | 'possui';
    contadorNome: string;
    contadorContato: string;
    observacoes: string;
    /** Padrões definidos com o contador; só preenchem campos vazios ao puxar dados fiscais. */
    cfopVendaPadrao?: string;
    cstCsosnPadrao?: string;
  };
  updatedAt: ISODateTime;
}

// ---------- Pessoas ----------
export type OperatorRole = 'admin' | 'operador';
export interface Operator {
  id: ID;
  name: string;
  code: string; // identificação curta (matrícula)
  role: OperatorRole;
  pinHash: string; // hash SHA-256 de um PIN simples. Autenticação robusta virá com o Supabase.
  active: boolean;
  createdAt: ISODateTime;
}

export interface Customer {
  id: ID;
  name: string;
  phone: string;
  document: string;
  notes: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Supplier {
  id: ID;
  name: string;
  cnpj: string;
  phone: string;
  notes: string;
  createdAt: ISODateTime;
}

// ---------- Catálogo ----------
export interface Category {
  id: ID;
  name: string;
  createdAt: ISODateTime;
}

export interface Product {
  id: ID;
  name: string;
  description: string;
  categoryId: ID | '';
  brand: string;
  unit: string; // UN, KG, CX, LT...
  supplierId: ID | '';
  imageId: ID | '';
  notes: string;
  active: boolean;
  hasVariants: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type FiscalSource = 'manual' | 'nfe_compra' | 'consulta_oficial';
export type FiscalReview = 'pendente' | 'revisado' | 'conflito';

export interface FiscalData {
  ncm: string;
  cest: string;
  origem: string; // 0..8
  cfopVenda: string; // CFOP da operação de venda (NÃO copiar da NF-e de compra)
  cstCsosn: string;
  cfopCompraRef: string; // apenas referência do documento de compra
  observacoes: string;
  source: FiscalSource;
  sourceRef: string; // ex.: chave da NF-e, URL da consulta
  consultedAt: ISODateTime | '';
  updatedAt: ISODateTime | '';
  review: FiscalReview;
  reviewedBy: string;
}

export interface Sku {
  id: ID;
  productId: ID;
  variantName: string; // '' quando o produto não tem variações
  internalCode: string;
  barcodes: string[];
  imageId: ID | '';
  costCents: number;
  priceCents: number;
  unit: string;
  packQty: number; // unidades por embalagem de venda
  fiscal: FiscalData;
  stockQty: number; // saldo (pode ser negativo; aceita fração p/ KG)
  /**
   * Venda fracionada (ex.: cigarro/palheiro vendido por unidade): esta variação não tem estoque próprio;
   * cada unidade vendida baixa 1/perPack da variação "maço" indicada em skuId. O custo é derivado do maço.
   */
  stockLink?: { skuId: ID; perPack: number } | null;
  minStock: number;
  active: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface ImageAsset {
  id: ID;
  blob: Blob;
  mime: string;
  size: number;
  origin: string; // "upload local" — origem documentada
  /** Foto já padronizada (quadrada, fundo branco, produto centralizado). */
  standardized?: boolean;
  createdAt: ISODateTime;
}

export interface PriceHistory {
  id: ID;
  skuId: ID;
  at: ISODateTime;
  operatorId: ID | '';
  oldCostCents: number;
  newCostCents: number;
  oldPriceCents: number;
  newPriceCents: number;
  reason: string;
}

// ---------- Pagamentos e taxas ----------
export type PaymentKind = 'dinheiro' | 'pix' | 'credito' | 'debito' | 'transferencia' | 'outro' | 'haver';
/** Forma de pagamento do sistema: uso do saldo em haver do cliente (não é dinheiro novo). */
export const HAVER_METHOD_ID = 'sys-haver';

export interface PaymentMethod {
  id: ID;
  name: string;
  kind: PaymentKind;
  physicalCash: boolean; // somente dinheiro em espécie entra na gaveta
  usesAcquirer: boolean; // pede maquininha/conta recebedora
  allowsInstallments: boolean;
  active: boolean;
  order: number;
  system?: boolean; // forma interna (ex.: haver do cliente) — não editável e não aparece como botão comum
}

export interface Acquirer {
  id: ID;
  name: string; // "Maquininha Stone", "Conta Banco X"...
  notes: string;
  active: boolean;
  createdAt: ISODateTime;
}

/** Bandeira do cartão (a taxa da maquininha pode mudar por bandeira). */
export type CardBrand = 'visa' | 'mastercard' | 'elo' | 'hipercard' | 'amex' | 'outra';

/** Taxas próprias de uma bandeira (substituem as taxas padrão de débito/crédito da tabela). */
export interface BrandRates {
  debitoBp: number;
  creditoAvistaBp: number;
  creditoParceladoBp: Record<string, number>;
}

export interface FeeSchedule {
  id: ID;
  acquirerId: ID;
  validFrom: ISODate; // vigência: vale para pagamentos a partir desta data
  pixBp: number;
  debitoBp: number;
  creditoAvistaBp: number;
  creditoParceladoBp: Record<string, number>; // "2".."12" -> bp
  /** Bandeiras com taxa diferente da padrão (as que não estão aqui usam débito/crédito padrão). */
  brandRates?: Partial<Record<CardBrand, BrandRates>>;
  transferenciaBp: number;
  outroBp: number;
  pixDays: number;
  debitoDays: number;
  creditoDays: number;
  createdAt: ISODateTime;
  createdBy: ID | '';
}

// ---------- Vendas ----------
export type SaleStatus = 'concluida' | 'cancelada';

export type ItemKind = 'sku' | 'avulso';

/** Alteração manual de preço no PDV (vale só para a venda). */
export interface PriceOverride {
  originalCents: number;
  newCents: number;
  operatorId: ID;
  authorizedAt: ISODateTime;
  reason: string;
}

export interface SaleItem {
  id: ID;
  kind?: ItemKind; // ausente em vendas antigas = 'sku'
  skuId: ID; // '' quando avulso
  productId: ID;
  name: string;
  variantName: string;
  internalCode: string;
  categoryId: ID | '';
  unitPriceCents: number;
  unitCostCents: number;
  qty: number;
  discountCents: number;
  totalCents: number; // unitPrice*qty - desconto
  stockBefore: number;
  stockAfter: number;
  returnedQty: number;
  /** Preço de tabela no momento da venda (antes de promoção/alteração). */
  originalUnitPriceCents?: number;
  promoId?: ID;
  promoName?: string;
  promoDiscountCents?: number; // desconto promocional total da linha
  priceOverride?: PriceOverride | null;
  /** Parte do desconto no total da venda rateada nesta linha (já incluída em discountCents). */
  saleDiscountShareCents?: number;
  /** Item vindo de lançamento em conta cujo estoque já foi baixado no lançamento. */
  stockMovedAtLaunch?: boolean;
  /** Pendências fiscais deste item (ex.: avulso sem NCM). */
  fiscalIssues?: string[];
}

export interface ShareAllocation {
  itemId: ID;
  qty: number;
  amountCents: number;
}

export interface PaymentShare {
  id: ID;
  payerLabel: string; // "Pessoa 1", "Ana"...
  allocations: ShareAllocation[]; // vazio = divisão por valor (sem itens)
  amountCents: number;
}

export interface Sale {
  id: ID;
  number: number;
  sessionId: ID;
  terminal: string;
  operatorId: ID;
  customerId: ID | '';
  status: SaleStatus;
  items: SaleItem[];
  shares: PaymentShare[];
  subtotalCents: number; // Σ preço praticado × qtd (após promoção/alteração), antes de descontos manuais
  discountCents: number; // descontos manuais (itens + total da venda)
  saleDiscountCents?: number; // parte de discountCents aplicada no total da venda
  originalCents?: number; // Σ preço de tabela × qtd
  promoDiscountCents?: number;
  totalCents: number;
  paidCents: number; // efetivamente pago (sem fiado), inclui uso de haver
  fiadoCents: number;
  changeCents: number;
  negativeStock: boolean;
  /** Recebimentos de conta convertidos nesta venda (itens lançados na conta e depois vendidos). */
  fromReceivableIds?: ID[];
  /** Situação fiscal: nesta versão nenhuma venda é emitida. Pendências ficam registradas. */
  fiscalStatus?: 'nao_emitida';
  fiscalIssues?: string[];
  notes: string;
  createdAt: ISODateTime;
  completedAt: ISODateTime;
  canceledAt: ISODateTime | '';
  cancelReason: string;
  canceledBy: ID | '';
}

export type PaymentStatus = 'ativo' | 'estornado';

export interface Payment {
  id: ID;
  saleId: ID | ''; // '' para baixa de fiado avulsa
  receivableId: ID | '';
  sessionId: ID | '';
  shareId: ID | '';
  payerLabel: string;
  methodId: ID;
  methodName: string;
  kind: PaymentKind;
  physicalCash: boolean;
  amountCents: number; // valor aplicado à venda (bruto pago pelo cliente)
  tenderedCents: number; // valor entregue (dinheiro)
  changeCents: number;
  acquirerId: ID | '';
  acquirerName: string;
  installments: number;
  cardBrand?: CardBrand | '';
  feeScheduleId: ID | '';
  feeBp: number;
  feeCents: number;
  netCents: number; // líquido estimado
  expectedSettlement: ISODate | '';
  actualNetCents: number | null; // valor realizado informado/importado
  actualNote: string;
  status: PaymentStatus;
  createdAt: ISODateTime;
  operatorId: ID;
  feeRecalcLog: string[];
}

// ---------- Fiado ----------
export type ReceivableStatus = 'aberto' | 'quitado' | 'cancelado' | 'convertido';

/** Item lançado na conta sem venda registrada. */
export interface AccountItem {
  kind: ItemKind;
  skuId: ID | '';
  description: string;
  qty: number;
  unitPriceCents: number;
  totalCents: number;
}
export interface Receivable {
  id: ID;
  customerId: ID;
  saleId: ID | '';
  saleNumber: number;
  /** 'venda': fiado de venda concluída (receita já registrada). 'lancamento': itens/valor lançados na conta, ainda sem venda. */
  origin?: 'venda' | 'lancamento';
  item?: AccountItem | null;
  stockMoved?: boolean; // lançamento de produto do catálogo: estoque baixado no lançamento
  convertedSaleId?: ID | '';
  description: string;
  originalCents: number;
  balanceCents: number;
  dueDate: ISODate | '';
  status: ReceivableStatus;
  operatorId: ID;
  authorizedBy: ID | '';
  notes: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type ReceivableEventType = 'abertura' | 'baixa' | 'cancelamento' | 'estorno' | 'conversao' | 'liquidacao_pdv';
export interface ReceivableEvent {
  id: ID;
  receivableId: ID;
  type: ReceivableEventType;
  amountCents: number;
  paymentId: ID | '';
  operatorId: ID;
  notes: string;
  at: ISODateTime;
}

// ---------- Haver do cliente (crédito para compras futuras) ----------
export type CreditKind = 'credito' | 'uso' | 'estorno' | 'ajuste';
export interface CreditEntry {
  id: ID;
  customerId: ID;
  kind: CreditKind;
  amountCents: number; // + aumenta o haver, − consome o haver
  origin: 'pagamento_antecipado' | 'credito_concedido' | 'venda' | 'compensacao' | 'ajuste' | 'estorno';
  refType: 'venda' | 'fiado' | 'pagamento' | 'manual' | '';
  refId: ID | '';
  paymentId: ID | '';
  operatorId: ID;
  authorizedBy: ID | '';
  notes: string;
  at: ISODateTime;
}

// ---------- Campanhas promocionais ----------
export type PromoType = 'percentual' | 'valor_off' | 'preco_fixo';
export type PromoStatus = 'rascunho' | 'ativa' | 'pausada' | 'encerrada';
export interface Promotion {
  id: ID;
  name: string;
  skuIds: ID[];
  type: PromoType;
  value: number; // bp para percentual; centavos para valor_off/preco_fixo
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  status: PromoStatus;
  belowMinMarginAuthorized: boolean;
  notes: string;
  createdBy: ID;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  history: { at: ISODateTime; operatorId: ID; action: string; notes: string }[];
}

// ---------- Caixa ----------
export interface CashClosing {
  countedCents: number;
  denominations: Record<string, number>; // valor da cédula/moeda em centavos -> quantidade
  expectedCents: number;
  diffCents: number;
  withdrawCents: number;
  leaveCents: number; // troco para o próximo dia
  notes: string;
  operatorId: ID;
  closedAt: ISODateTime;
  summary: Record<string, number>;
}

export interface CashSession {
  id: ID;
  terminal: string;
  operatorId: ID;
  status: 'aberto' | 'fechado';
  openedAt: ISODateTime;
  openingSuggestedCents: number;
  openingCents: number;
  openingChangeReason: string;
  closing: CashClosing | null;
}

export type CashMovementKind =
  | 'abertura'
  | 'venda'
  | 'recebimento_fiado'
  | 'reforco'
  | 'sangria'
  | 'saida'
  | 'entrada'
  | 'estorno'
  | 'credito_cliente';

export interface CashMovement {
  id: ID;
  sessionId: ID;
  kind: CashMovementKind;
  methodKind: PaymentKind;
  physicalCash: boolean;
  amountCents: number; // efeito no caixa (positivo entra, negativo sai)
  reason: string;
  refType: 'venda' | 'pagamento' | 'fiado' | 'manual' | 'cancelamento' | 'devolucao' | 'credito' | '';
  refId: ID | '';
  operatorId: ID;
  at: ISODateTime;
}

// ---------- Estoque ----------
export type StockMovementType =
  | 'entrada'
  | 'venda'
  | 'devolucao'
  | 'cancelamento'
  | 'ajuste'
  | 'perda'
  | 'avaria'
  | 'consumo'
  | 'correcao'
  | 'inventario'
  | 'conta';

export interface StockMovement {
  id: ID;
  skuId: ID;
  type: StockMovementType;
  qty: number; // com sinal
  balanceAfter: number;
  unitCostCents: number;
  reason: string;
  refType: string;
  refId: ID | '';
  operatorId: ID | '';
  at: ISODateTime;
}

export interface InventoryLine {
  skuId: ID;
  systemQty: number;
  countedQty: number | null;
}
export interface InventoryCount {
  id: ID;
  name: string;
  status: 'aberto' | 'aplicado' | 'descartado';
  lines: InventoryLine[];
  operatorId: ID;
  createdAt: ISODateTime;
  closedAt: ISODateTime | '';
  notes: string;
}

// ---------- Compras / importação ----------
export type PurchaseLineAction = 'vincular' | 'criar' | 'ignorar';
export interface PurchaseLine {
  lineNo: number;
  supplierCode: string;
  barcode: string;
  description: string;
  ncm: string;
  cest: string;
  cfop: string;
  origem: string;
  cstCsosn: string;
  unit: string;
  qty: number;
  unitCostCents: number;
  totalCents: number;
  conversion: number; // unidades de estoque por unidade da nota
  /** Da nota: unidade/quantidade tributável e GTIN da unidade (ex.: 1 CX comercial = 9 GR tributáveis). */
  unitTrib?: string;
  qtyTrib?: number;
  barcodeUnit?: string;
  /** Conversão sugerida pela própria nota (quantidade tributável ÷ quantidade comercial). */
  conversionFromDoc?: number;
  /**
   * Impostos e despesas pagos ALÉM do valor do produto, total da linha (centavos): ICMS-ST + FCP-ST + IPI
   * + frete + seguro + outras despesas − desconto. Entra no custo. ICMS próprio, PIS e COFINS já estão no preço.
   */
  extraCents?: number;
  extras?: PurchaseLineExtras;
  action: PurchaseLineAction;
  skuId: ID | '';
}

export interface PurchaseLineExtras {
  icmsSt: number;
  fcpSt: number;
  ipi: number;
  frete: number;
  seguro: number;
  outras: number;
  desconto: number;
}

export interface PurchaseDoc {
  id: ID;
  source: 'xml_nfe' | 'pdf_portal' | 'csv' | 'manual';
  accessKey: string; // chave de 44 dígitos (NF-e)
  number: string;
  series: string;
  issueDate: ISODateTime | '';
  supplierId: ID | '';
  supplierName: string;
  supplierCnpj: string;
  totalCents: number;
  fileName: string;
  lines: PurchaseLine[];
  status: 'confirmado';
  importedAt: ISODateTime;
  operatorId: ID;
  /** Importação em partes: id do primeiro documento desta mesma nota (este traz só os itens que faltavam). */
  complementOf?: ID;
}

// ---------- Rascunhos (carrinho em andamento / vendas suspensas) ----------
export interface DraftItem {
  id: ID;
  kind?: ItemKind; // ausente = 'sku'
  skuId: ID; // '' quando avulso
  qty: number;
  discountCents: number;
  /** Venda avulsa: descrição e preço informados manualmente. */
  description?: string;
  avulsoPriceCents?: number;
  priceOverride?: PriceOverride | null;
  /** Vindo de um lançamento em conta (estoque já baixado no lançamento). */
  fromReceivableId?: ID;
  stockMovedAtLaunch?: boolean;
}
export interface DraftPayment {
  id: ID;
  shareId: ID | '';
  payerLabel: string;
  methodId: ID;
  amountCents: number;
  tenderedCents: number;
  acquirerId: ID | '';
  installments: number;
  cardBrand?: CardBrand | '';
}
export interface DraftFiado {
  shareId: ID | '';
  customerId: ID;
  amountCents: number;
  dueDate: ISODate | '';
  notes: string;
  authorizedBy: ID | '';
}
/** Recebimento de conta no PDV: liquida fiado de venda já registrada, sem criar nova venda. */
export interface DraftReceivable {
  receivableId: ID;
  amountCents: number;
}
export interface SaleDraft {
  id: ID; // 'current' para o carrinho ativo
  mode?: 'venda' | 'recebimento'; // ausente = venda
  status: 'ativo' | 'suspensa';
  label: string;
  customerId: ID | '';
  items: DraftItem[];
  shares: PaymentShare[];
  payments: DraftPayment[];
  fiado: DraftFiado | null;
  /** Desconto no total da venda (centavos). */
  saleDiscountCents?: number;
  receivables?: DraftReceivable[];
  /** Valor já pago em lançamentos de conta convertidos nesta venda. */
  priorPaidCents?: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  operatorId: ID | '';
}

// ---------- Auditoria ----------
export interface AuditLog {
  id: ID;
  at: ISODateTime;
  operatorId: ID | '';
  action: string;
  entity: string;
  entityId: ID | '';
  summary: string;
  data: unknown;
}

export interface MetaRow {
  key: string;
  value: unknown;
}
