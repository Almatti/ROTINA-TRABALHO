// Contrato para a futura sincronização remota (Supabase). Não implementado nesta etapa.
// Estratégia planejada de migração:
//  1. Exportar backup local (Configurações → Backup).
//  2. Criar as tabelas no Supabase espelhando src/data/db.ts (mesmos nomes/campos, centavos como bigint).
//  3. Importar por lote em modo "revisão": detectar duplicidades por id, código de barras e chave de NF-e.
//  4. Usuária confirma; só então o adaptador remoto passa a ser a fonte da verdade.
//  5. Habilitar Supabase Auth (operadores), RLS por loja, Storage para imagens e backups.
export interface RemoteSync {
  readonly connected: boolean;
  pushAll(): Promise<void>;
  pullChanges(since: string): Promise<void>;
}

export const remoteSync: RemoteSync = {
  connected: false,
  async pushAll() {
    throw new Error('Sincronização remota não configurada (etapa futura).');
  },
  async pullChanges() {
    throw new Error('Sincronização remota não configurada (etapa futura).');
  },
};
