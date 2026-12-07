// Ponto de extensão para emissão fiscal (NFC-e modelo 65).
// NÃO há emissão nesta etapa. Nenhum documento gerado pelo PDV tem validade fiscal.
// A emissão real exige: credenciamento na SEFAZ do estado, certificado digital (A1/A3),
// CSC (Código de Segurança do Contribuinte), dados fiscais revisados por produto,
// configuração do emitente, regras de contingência e testes em HOMOLOGAÇÃO antes da PRODUÇÃO.
// Certificado e CSC devem ficar em um backend seguro (ex.: Edge Function), nunca no navegador.
import type { Sale, StoreSettings } from '../domain/types';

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
