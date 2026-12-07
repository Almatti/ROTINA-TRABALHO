// Ponto de extensão para emissão fiscal (NFC-e modelo 65).
// NÃO há emissão nesta etapa. Nenhum documento gerado pelo PDV tem validade fiscal.
// A emissão real exige: credenciamento na SEFAZ do estado, certificado digital (A1/A3),
// CSC (Código de Segurança do Contribuinte), dados fiscais revisados por produto,
// configuração do emitente, regras de contingência e testes em HOMOLOGAÇÃO antes da PRODUÇÃO.
// Certificado e CSC devem ficar em um backend seguro (ex.: Edge Function), nunca no navegador.
import type { ItemKind, Sale, Sku, StoreSettings } from '../domain/types';

/**
 * Pendências fiscais de um item para uma futura NFC-e. Não inventa dados: só aponta o que falta.
 * Venda avulsa não tem NCM/CFOP/CST — por isso não pode ser emitida enquanto não for vinculada
 * a um produto com dados fiscais revisados. A venda avulsa não contorna exigências fiscais.
 */
export function fiscalIssuesForItem(kind: ItemKind, sku: Sku | undefined, label: string): string[] {
  if (kind === 'avulso') return [`"${label}": item avulso sem dados fiscais (NCM, CFOP, CST/CSOSN, origem). Cadastre o produto para emitir.`];
  if (!sku) return [`"${label}": produto não encontrado.`];
  const f = sku.fiscal;
  const out: string[] = [];
  const miss = [!f.ncm && 'NCM', !f.cfopVenda && 'CFOP de venda', !f.cstCsosn && 'CST/CSOSN', f.origem === '' && 'origem'].filter(Boolean);
  if (miss.length) out.push(`"${label}": falta ${miss.join(', ')}.`);
  if (f.review !== 'revisado') out.push(`"${label}": dados fiscais ${f.review === 'conflito' ? 'em conflito' : 'pendentes de revisão'}.`);
  return out;
}

export interface FiscalEmissionResult {
  status: 'autorizada' | 'rejeitada' | 'contingencia' | 'nao_configurado';
  message: string;
  accessKey?: string;
  protocol?: string;
}

export interface FiscalProvider {
  readonly name: string;
  isReady(settings: StoreSettings): { ready: boolean; missing: string[] };
  emitNfce(sale: Sale, settings: StoreSettings): Promise<FiscalEmissionResult>;
}

/** Provedor padrão: informa claramente que a emissão não está disponível. */
export const notConfiguredFiscal: FiscalProvider = {
  name: 'Não configurado',
  isReady(s) {
    const missing: string[] = [];
    if (!s.uf) missing.push('UF do emitente');
    if (!s.cnpj) missing.push('CNPJ');
    if (!s.ie) missing.push('Inscrição estadual');
    if (!s.regime) missing.push('Regime tributário');
    if (s.fiscal.credenciamentoStatus !== 'credenciado') missing.push('Credenciamento para NFC-e na SEFAZ');
    if (!['possui_a1', 'possui_a3'].includes(s.fiscal.certificadoStatus)) missing.push('Certificado digital');
    if (s.fiscal.cscStatus !== 'possui') missing.push('CSC (token) da SEFAZ');
    missing.push('Integração com provedor/SEFAZ (etapa futura, requer aprovação)');
    return { ready: false, missing };
  },
  async emitNfce() {
    return { status: 'nao_configurado', message: 'Emissão de NFC-e não está habilitada nesta versão local.' };
  },
};

export const fiscalProvider: FiscalProvider = notConfiguredFiscal;
