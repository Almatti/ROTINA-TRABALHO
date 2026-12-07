# Integrações futuras (NÃO conectadas nesta etapa)

Nada nesta pasta faz chamadas externas. Os arquivos descrevem os pontos de troca
para a etapa de integração, que só acontece após aprovação expressa.

| Integração | Situação | Onde entra |
| --- | --- | --- |
| Supabase (banco, auth, storage) | Não conectado | `remote.ts` → implementar `RemoteSync`; serviços em `src/services/*` passam a gravar via repositório remoto |
| GitHub (repositório novo e separado) | Não criado | Mover a pasta `pdv/` para um repositório próprio |
| Vercel (projeto novo e separado) | Não criado | `vercel.json` já pronto (Vite, saída `dist/`) |
| NFC-e / SEFAZ | Não implementado | `fiscal.ts` → `FiscalProvider`; emissão deve ocorrer em backend (certificado e CSC nunca no navegador) |
