# Painel 360

Sistema pessoal de gestão para marketing, social media, trade, design e parte contábil da JK CHOPP.
Feito em React + Vite + TypeScript. Funciona no computador e no celular (pode ser instalado na tela inicial).

## O que tem

| Seção | Para que serve |
| --- | --- |
| Início | Resumo do dia: tarefas, rotina, compromissos, postagens, contas e alertas |
| Equipe virtual | 7 funcionários por setor (gerente, comercial, financeiro, marketing, estoque, rotas e administrativo). Leem os dados do painel, avisam e deixam mensagem ou ação pronta. Regras em `src/lib/equipe.ts`; nada é enviado sem a pessoa |
| Tarefas | Lista, "hoje e próximas" e quadro (Kanban) com subtarefas, comentários, anexos, prioridade e etiquetas |
| Projetos | Metas, etapas, checklist, tarefas, branding (paleta, fontes, elementos, fotos), aprovações/aceites, arquivos, links e comentários |
| Agenda | Calendário único com compromissos, prazos, postagens, etapas e contas |
| Rotina e semana | Hábitos diários/semanais/mensais com sequência, e foco da semana |
| Postagens | Planejamento por etapa (ideia → publicado), semana e lista; legenda, roteiro, CTA, mídias |
| Simulador Instagram | Perfil (grade 3:4), feed com carrossel, story e reels 9:16 com áreas cobertas e aviso de proporção |
| CRM | Funil de clientes, retornos, histórico de conversas, atalho para WhatsApp |
| Métricas | Números mensais por canal, comparação com mês anterior e meta, gráfico |
| Biblioteca | Prompts com copiar (e preencher [CAMPOS]), links e mural de referências |
| Bloco de notas | Notas coloridas, fixar, busca |
| Contábil | Lançamentos, contas a pagar/receber, fluxo de caixa, DRE, precificação (margem x markup), MEI/DAS, fechamento do mês e exportação CSV |
| Orçamentos | Itens, custo, margem, desconto, frete; imprimir/PDF e texto para WhatsApp |
| Ferramentas | Assinaturas com custo por dia/mês/ano/hora para embutir nos trabalhos |

## Onde os dados ficam

Hoje tudo fica no navegador (IndexedDB), no aparelho em que foi usado. Use **Configurações → Backup** para salvar e restaurar.

A camada de dados é isolada em `src/data/adapter.ts` (interface `StorageAdapter`). Para usar Supabase, crie um adaptador que implemente a mesma interface e troque a linha `export const adapter = ...`. O restante do sistema não muda.

## Rodar

```bash
npm install
npm run dev      # desenvolvimento
npm run build    # gera a pasta dist/
```
