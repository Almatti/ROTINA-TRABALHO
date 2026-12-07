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
export type PaymentKind = 'dinheiro' | 'pix' | 'credito' | 'debito' | 'transferencia' | 'outro';

export interface PaymentMethod {
  id: ID;
  name: string;
  kind: PaymentKind;
  physicalCash: boolean; // somente dinheiro em espécie entra na gaveta
  usesAcquirer: boolean; // pede maquininha/conta recebedora
  allowsInstallments: boolean;
  active: boolean;
  order: number;
}

export interface Acquirer {
  id: ID;
  name: string; // "Maquininha Stone", "Conta Banco X"...
  notes: string;
  active: boolean;
  createdAt: ISODateTime;
}

export interface FeeSchedule {
  id: ID;
  acquirerId: ID;
  validFrom: ISODate; // vigência: vale para pagamentos a partir desta data
  pixBp: number;
  debitoBp: number;
  creditoAvistaBp: number;
  creditoParceladoBp: Record<string, number>; // "2".."12" -> bp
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

export interface SaleItem {
  id: ID;
  skuId: ID;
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
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  paidCents: number; // efetivamente pago (sem fiado)
  fiadoCents: number;
  changeCents: number;
  negativeStock: boolean;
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
export type ReceivableStatus = 'aberto' | 'quitado' | 'cancelado';
export interface Receivable {
  id: ID;
  customerId: ID;
  saleId: ID | '';
  saleNumber: number;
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

export type ReceivableEventType = 'abertura' | 'baixa' | 'cancelamento' | 'estorno';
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
  | 'estorno';

export interface CashMovement {
  id: ID;
  sessionId: ID;
  kind: CashMovementKind;
  methodKind: PaymentKind;
  physicalCash: boolean;
  amountCents: number; // efeito no caixa (positivo entra, negativo sai)
  reason: string;
  refType: 'venda' | 'pagamento' | 'fiado' | 'manual' | 'cancelamento' | 'devolucao' | '';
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
  | 'inventario';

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
  action: PurchaseLineAction;
  skuId: ID | '';
}

export interface PurchaseDoc {
  id: ID;
  source: 'xml_nfe' | 'csv' | 'manual';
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
}

// ---------- Rascunhos (carrinho em andamento / vendas suspensas) ----------
export interface DraftItem {
  id: ID;
  skuId: ID;
  qty: number;
  discountCents: number;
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
}
export interface DraftFiado {
  shareId: ID | '';
  customerId: ID;
  amountCents: number;
  dueDate: ISODate | '';
  notes: string;
  authorizedBy: ID | '';
}
export interface SaleDraft {
  id: ID; // 'current' para o carrinho ativo
  status: 'ativo' | 'suspensa';
  label: string;
  customerId: ID | '';
  items: DraftItem[];
  shares: PaymentShare[];
  payments: DraftPayment[];
  fiado: DraftFiado | null;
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
