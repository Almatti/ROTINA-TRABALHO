# PDV Varejo — versão local de validação

PDV (ponto de venda) para varejo brasileiro: React + TypeScript (strict) + Vite, com dados em **IndexedDB** (Dexie) no próprio navegador.

> **Situação atual:** o banco principal é a nuvem (Supabase, área `pdv`). O sistema só abre depois de entrar com a conta e abrir a loja da nuvem. Não há NFC-e.
> O comprovante impresso é **sem valor fiscal**. Os dados ficam somente no navegador e no dispositivo em que foram criados.

## Como rodar

Requisitos: Node 18+ (testado com Node 22).

```bash
cd pdv
npm install
npm run dev        # http://localhost:5173
npm test           # 19 testes (domínio e serviços com IndexedDB simulado)
npm run build      # checagem de tipos + build estático em dist/
npm run preview    # serve o build em http://localhost:4173
```

No primeiro acesso, o assistente pede:
- o nome da loja;
- o nome e o PIN do administrador;
- se deve carregar os **produtos de demonstração** e **30 dias de vendas fictícias**. Os dois vêm identificados como exemplo e ficam **desligados** por padrão (para uso real, deixe assim).

A câmera (leitura de código de barras) só funciona em `https://` ou `localhost`.

## Instalar como app

O PDV pode ser instalado como aplicativo e abre mesmo sem internet (os dados já ficam no aparelho).

- **Computador (Chrome ou Edge):** abra o endereço e clique no ícone de instalar na barra de endereço, ou menu ⋮ → “Instalar PDV Varejo”.
- **Android (Chrome):** menu ⋮ → “Instalar app” ou “Adicionar à tela inicial”.
- **iPhone/iPad (Safari):** botão Compartilhar → “Adicionar à Tela de Início”.

Todos os aparelhos usam a mesma loja na nuvem. O navegador guarda só uma cópia de trabalho para o caixa vender sem internet; o que for feito offline é enviado quando a conexão volta.
Atualizações publicadas chegam sozinhas na próxima vez que o app abrir com internet.

## Módulos

| Tela | O que faz |
|---|---|
| **Vender** | <ul><li>Busca por nome, código interno ou código de barras.</li><li>Leitor USB/Bluetooth no modo teclado, ou câmera.</li><li>Carrinho com imagem, variação, desconto e subtotal.</li><li>Aviso de estoque negativo.</li><li>Código desconhecido: cadastrar o produto ou vincular o código a um existente.</li><li>Venda avulsa: descrição e valor manuais, sem criar produto e sem mexer no estoque (opcionalmente salva no cadastro, com dados fiscais pendentes).</li><li>Desconto por item ou no total, com valor original, desconto e valor final.</li><li>Alteração de preço só nesta venda, com a senha da proprietária; o cadastro só muda numa ação separada, também autorizada.</li><li>Promoções ativas aplicadas automaticamente.</li><li>Suspender e recuperar vendas.</li><li>O rascunho é salvo automaticamente.</li></ul> |
| **Pagamento** | <ul><li>Formas configuráveis.</li><li>Dinheiro com troco.</li><li>Divisão por valor, por pessoa ou por itens, inclusive quantidades parciais. Cada unidade só pode ser paga uma vez.</li><li>Maquininha e parcelas, com taxa e líquido estimados.</li><li>“Pendurar conta / Fiado” com cliente, vencimento e autorização; pode abater do haver do cliente, mostrando saldo anterior, valor da compra, haver usado e saldo restante.</li><li>Pagamento com haver do cliente, com confirmação.</li></ul> |
| **Caixa** | <ul><li>Abertura obrigatória.</li><li>Troco sugerido a partir do fechamento anterior. Pode ser editado, informando o motivo.</li><li>Sangria, reforço, saída e entrada avulsa.</li><li>Fechamento em 4 passos: contagem por cédulas e moedas, conferência (esperado × contado), destino (retirada + troco do dia seguinte) e resumo.</li></ul> |
| **Contas de clientes** | <ul><li>Dois saldos separados: <b>Cliente deve</b> e <b>Cliente tem em haver</b>. Nunca se compensam sozinhos.</li><li>Extrato com data, hora, operador, valor, origem e saldos atualizados.</li><li>Lançar na conta produtos do catálogo ou valores avulsos (sem registrar venda).</li><li>Receber parcial ou total; compensar com haver (com confirmação); adicionar haver pago adiantado ou concedido por administrador.</li><li>Enviar itens selecionados ao PDV (veja as regras abaixo).</li></ul> |
| **Promoções** | <ul><li>Campanhas com nome, produtos/variações, percentual, valor de desconto ou preço promocional e vigência.</li><li>Ativar, pausar, encerrar e consultar campanhas anteriores, com histórico.</li><li>Promoção abaixo da margem mínima: alerta com a margem de cada item e exige a senha da proprietária.</li><li>Não acumula com desconto manual, salvo se ativado em Configurações → Loja.</li></ul> |
| **Histórico** | <ul><li>Vendas com filtros: data, hora, operador, forma de pagamento, situação, cliente, produto, categoria e valor.</li><li>Detalhe da venda, cancelamento e devolução parcial.</li><li>Valor efetivamente recebido da maquininha.</li><li>Trilha de auditoria.</li></ul> |
| **Produtos** | <ul><li>Produto com variações: cada SKU tem códigos, imagem, custo, preço, estoque e dados fiscais próprios.</li><li>Foto local, reduzida para 800 px.</li><li>Imagem da web: buscar no Google Imagens e colar/arrastar, ou baixar pelo link (função `api/imagem.js` na Vercel, só imagens públicas, até 5 MB, sem acesso a endereços internos).</li><li>Histórico de preço.</li></ul> |
| **Estoque** | <ul><li>Saldos com alertas: abaixo do mínimo, zerado e negativo.</li><li>Movimentações manuais com motivo.</li><li>Inventário com contagem, divergências e aplicação.</li></ul> |
| **Precificação** | <ul><li>Margem, markup e preço sugerido para a margem mínima (30%) e a desejada (40%).</li><li>Simulação e aplicação com motivo.</li></ul> |
| **Importar notas** | <ul><li>NF-e (XML), PDF da consulta completa do Portal da NF-e e CSV.</li><li>Prévia, vínculo com produtos, conversão de embalagem e bloqueio de nota repetida.</li><li>O estoque só entra após confirmação.</li><li>A conversão da embalagem vem da própria nota (ex.: 1 CX = 9 unidades) e o custo do produto é por unidade.</li><li>O custo inclui o que é pago além do produto: ICMS-ST, FCP-ST, IPI, frete, seguro e outras despesas, menos desconto. A soma é conferida com o total da nota. ICMS próprio, PIS e COFINS já estão no preço.</li></ul> |
| **Relatórios** | <ul><li>Visão geral, produtos, recorrência por SKU, taxas e recebíveis, caixa, fiado e estoque.</li><li>Exportação CSV e impressão/PDF.</li><li>As definições das métricas aparecem na própria tela.</li></ul> |
| **Configurações** | Loja e regras, operadores, formas de pagamento, maquininhas e tabelas de taxas com vigência, atalhos, levantamento fiscal (sem segredos), backup e integrações. |

### Atalhos padrão

Os atalhos podem ser alterados em Configurações → Atalhos.

| Tecla | Ação |
|---|---|
| F1 | Ajuda |
| F2 | Busca |
| F3 | Pagamento |
| F4 | Nova venda / limpar |
| F5 | Histórico |
| F6 | Caixa |
| F7 | Fiado |
| Esc | Fecha diálogos |

## Regras de cálculo

- **Dinheiro esperado na gaveta** = abertura + vendas em dinheiro + fiado recebido em dinheiro + reforços/entradas − sangrias − estornos em espécie − outras saídas.
  - Pix, cartão e transferência **não** entram na gaveta.
- **Margem** = (preço − custo) / preço.
- **Markup** = (preço − custo) / custo.
- **Preço para margem m** = custo / (1 − m), arredondado para cima no centavo.
- **Taxa da maquininha**:
  - usa a tabela vigente na data do pagamento (a maior `validFrom` que seja menor ou igual à data);
  - fica gravada no pagamento;
  - não altera o total da venda nem o caixa;
  - uma tabela nova **não** é retroativa. Recálculo só por ação explícita do administrador, com motivo e registro.
- **Recorrência por SKU** = unidades vendidas ÷ dias do período. Por semana = ×7; por mês = ×30.
  - O resultado é marcado como “poucos dados” quando o período tem menos de 7 dias ou menos de 3 dias com venda.
  - É uma média histórica, não uma previsão.
- **Valores** em centavos inteiros; percentuais em pontos-base (1% = 100). Isso evita erros de arredondamento.

## Contas de clientes: regras

- **Venda a prazo** (fiado de venda concluída): ao enviar ao PDV, ele faz um *recebimento* que liquida a venda original. Não cria venda nova, não duplica receita e não baixa estoque de novo.
- **Lançamento sem venda**: ao enviar ao PDV, os itens viram uma venda nova, paga na hora ou deixada na conta. O que já tinha sido pago aparece como “Já pago na conta”.
- Produto do catálogo lançado na conta **baixa o estoque no lançamento** (a mercadoria saiu da loja) e não baixa de novo na conversão. Cancelar o lançamento devolve ao estoque.
- Não é permitido misturar os dois tipos no mesmo envio.
- Toda baixa fica ligada ao item e ao pagamento correspondentes.

## Senha de autorização da proprietária

- Usada para alterar preço no PDV, atualizar o cadastro a partir do PDV e ativar promoção abaixo da margem mínima.
- A senha inicial foi informada por você. Ela **não está gravada em texto** no código nem no banco: fica só o hash PBKDF2-SHA256 (210 mil iterações, com sal). Troque em Configurações → Loja.
- 5 tentativas erradas bloqueiam por 5 minutos. Tentativas erradas ficam na auditoria.
- **Limitação:** é um controle operacional local. Quem tem acesso ao navegador e às ferramentas de desenvolvedor pode contornar. Antes do uso online, ela deve ser substituída por uma credencial segura verificada no servidor (marcada no código como `mustReplaceBeforeOnline`).

## Modelo de dados (IndexedDB, `src/data/db.ts`)

| Grupo | Tabelas |
|---|---|
| Cadastros | `settings`, `operators`, `customers`, `suppliers`, `categories` |
| Catálogo | `products`, `skus` (variação vendável; `barcodes` com índice múltiplo), `images` (Blob), `priceHistory` |
| Vendas e recebimentos | `paymentMethods`, `acquirers`, `feeSchedules`, `sales` (itens e divisões embutidos), `payments`, `receivables`, `receivableEvents` |
| Caixa | `cashSessions`, `cashMovements` (`physicalCash` indica o que entra na gaveta) |
| Estoque e compras | `stockMovements`, `inventories`, `purchases` (índice `accessKey` contra duplicidade) |
| Contas e promoções | `credits` (extrato do haver, valores com sinal), `promotions` |
| Sistema | `drafts`, `audit`, `meta` (inclui o hash da senha da proprietária) |

- Os tipos estão em `src/domain/types.ts`.
- Toda gravação passa pelos serviços em `src/services/*`. Cada operação roda em uma transação e gera um registro de auditoria.
- Nada é apagado fisicamente: cancelamentos e devoluções criam movimentos vinculados.
- As regras puras, sem banco, ficam em `src/domain/*`: dinheiro, preço, taxas, caixa, carrinho e divisão, relatórios e importadores.

## Dados fiscais: puxar das notas de compra

Use **Produtos → Puxar dados fiscais** (todas as variações da loja, em lote) ou, no editor de um produto, **aba Fiscal → Puxar dados fiscais** (todas as variações daquele produto).

- A fonte é o **XML da NF-e de compra**: as notas já importadas em *Importar* e as que você carregar ali só para consulta (nada entra no estoque).
- A variação é ligada ao item da nota **apenas** por vínculo feito na importação, mesmo código de barras (GTIN) ou mesmo código do fornecedor (do mesmo fornecedor). **Nunca pelo nome.** No editor, você também pode escolher manualmente o item da nota.
- O que vem da nota: **NCM, CEST e origem**. O CFOP e o CST/CSOSN da nota são da operação do fornecedor e ficam apenas como referência ou observação.
- **CFOP da venda** e **CST/CSOSN** vêm dos padrões que você define com o contador em *Configurações → Fiscal*. Eles só preenchem campos vazios.
- Quando notas diferentes trazem dados diferentes para a mesma variação, a tela marca "notas divergentes" e registra as duas nas observações.
- Tudo o que for puxado fica **pendente de revisão**. Variações que já têm NCM não são alteradas pelo lote.
- **Copiar para as outras variações** (aba Fiscal): replica os dados fiscais de uma variação nas demais, também como pendentes.
- Não há consulta online por código de barras: os serviços que oferecem isso exigem conta e chave de acesso, que não foram configuradas.

## Exclusões (somente administrador)

Toda exclusão pede o PIN do administrador e um motivo. O motivo fica registrado na auditoria. Cada exclusão também remove o que depende do registro, para caixa, estoque e contas continuarem batendo.

- **Venda** (Histórico → abrir venda → Excluir venda):
  - o estoque volta, os pagamentos saem do caixa e o fiado da venda é apagado;
  - se a venda veio de uma conta de cliente, os itens voltam a ficar pendentes na conta, e os pagamentos que já existiam continuam valendo;
  - para devolução real ao cliente, use "Cancelar venda", que mantém o registro.
- **Produto** (Produtos → editar → Excluir produto): apaga as variações, fotos, histórico de preço e movimentações de estoque. As vendas antigas mantêm o nome do item.
- **Cliente** (Contas de clientes → cliente → Excluir cliente): apaga junto toda a conta do cliente.
- **Conta do cliente:**
  - excluir um lançamento: se for produto, a quantidade volta ao estoque;
  - excluir um crédito (haver) não usado: se foi pago, o valor sai do caixa;
  - "Zerar conta": apaga todas as pendências e o haver do cliente.
  - O fiado de uma venda sai excluindo a venda ou zerando a conta.
- **Estoque:**
  - excluir uma movimentação manual (entrada, perda, ajuste…): o saldo é recalculado;
  - "Zerar": leva o saldo a zero com uma correção, e o histórico fica;
  - as movimentações de venda e de conta de cliente saem excluindo a venda ou o lançamento de origem.

## Importar produtos de planilha

Produtos → **Importar planilha** aceita um .xlsx com a aba **Produtos** e a aba **Variações** (uma linha por variação, ligada ao produto pelo nome). Mostra a prévia antes de gravar e cria as categorias que faltarem. Códigos ou códigos de barras repetidos ficam só na primeira variação, com aviso. Você escolhe se o estoque da planilha entra (só positivos, todos ou nenhum); o saldo entra como ajuste "Saldo inicial (importação de planilha)". Produtos com o mesmo nome de um já cadastrado não são importados de novo. Ao escolher a planilha de novo, a tela mostra a **conferência**: quantos produtos e variações da planilha já estão cadastrados, as variações que faltam (estas são adicionadas ao importar) e as divergências de preço, custo, código e estoque mínimo (só informa; não altera o cadastro). Dados fiscais não vêm da planilha e ficam pendentes.

## Nuvem (Supabase)

- **Onde fica:** no projeto Supabase **"Almatti's Project"**, numa área própria chamada **`pdv`**. O PDV não lê nem grava nenhuma tabela do sistema de pedidos (`public`), e não há funções do PDV fora de `pdv`.
- **Tabelas:**
  - `pdv.stores`: lojas;
  - `pdv.members`: quem acessa cada loja;
  - `pdv.records`: cada registro do app, com tabela, id, conteúdo em JSON e data da alteração.
- **Acesso:** regras de acesso (RLS) por loja. Quem não é membro da loja não vê nem grava nada, e visitantes sem login não têm acesso ao espaço `pdv`.
- **Contas:** o PDV entra com uma conta **já existente** no projeto e não cria contas. Toda conta nova nesse projeto ganha um perfil no sistema de pedidos, e isso misturaria os sistemas. Os operadores do caixa continuam entrando com o PIN.
- **Como funciona:**
  - o app grava primeiro no aparelho e funciona sem internet;
  - com conexão, envia a fila de alterações e baixa as dos outros aparelhos: ao abrir o app, a cada 30 s, ao voltar a internet e logo depois de cada alteração;
  - em conflito, vence a alteração mais recente;
  - o estoque é recalculado pelas movimentações, para que dois caixas vendendo ao mesmo tempo não sobrescrevam o saldo um do outro.
- **Não sincroniza:** vendas em espera (carrinho), operador logado, nome do terminal e tentativas de senha. Cada aparelho tem os seus.
- **Primeiro uso:**
  1. Ao abrir o sistema, a tela "Entrar no PDV" pede a conta. Um aparelho que já tinha dados mostra "Enviar os dados deste aparelho para a nuvem (nova loja)"; sem loja nenhuma, "Criar a loja".
  2. Em qualquer outro aparelho: entrar com a mesma conta → "Abrir esta loja".
  3. O topo da tela mostra "Nuvem: salvo", "enviando N" ou "atenção" (clique para ver em Configurações → Integrações).
- **Painel do Supabase:** o schema `pdv` já está exposto em Data API.
- **Limitação:** dois aparelhos vendendo **sem internet** ao mesmo tempo podem gerar o mesmo número de venda. Os valores e o estoque ficam certos; só a numeração se repete.

## Backup

Configurações → Backup:

- **Começar a usar (apagar todos os dados de teste)**: só para administradores; pede o PIN e a palavra COMEÇAR.
  - Apaga tudo: produtos, fotos, categorias, clientes, fornecedores, vendas, caixas, estoque, contas de clientes, promoções, notas importadas e auditoria. Também zera a numeração das vendas.
  - Mantém somente os dados da empresa, as maquininhas com as taxas, os operadores, as formas de pagamento e a senha da proprietária.
- **Exportar**: gera um arquivo JSON com todos os dados, inclusive as imagens. Faça ao menos um por dia e guarde fora do computador.
- **Validar / restaurar**:
  - o arquivo é verificado antes de qualquer gravação: formato, versão, chaves, duplicidades e vínculos;
  - a restauração substitui todos os dados atuais em uma única transação, após confirmação.
- **Armazenamento persistente**: o app pede ao navegador que não apague os dados sozinho.

## Limitações conhecidas

- Os dados ficam em um único navegador e dispositivo, sem sincronização. Limpar os dados do navegador apaga o PDV.
- A identificação de operador é local: nome + PIN, com hash SHA-256. Não é autenticação forte.
- **NFC-e não implementada.** A arquitetura está preparada (`src/integrations/fiscal.ts`), mas a emissão fica desativada no código: o tipo `nfceEnabled: false` é literal.
- PDF: só a **consulta completa do Portal da NF-e** (www.nfe.fazenda.gov.br) salva como PDF pelo navegador. O sistema lê o texto digital do arquivo, sem OCR, e confere a soma dos itens com o "Valor Total dos Produtos". DANFE de fornecedor e nota escaneada não são lidos; para eles, use o XML.
- Os dados fiscais dos produtos começam como **pendentes de revisão**.
  - Os que vêm da NF-e de compra são marcados com origem “nf-e de compra”.
  - O sistema não classifica tributação pelo nome do produto.
- Item avulso não tem dados fiscais: fica registrado como pendência fiscal da venda e não poderá constar em NFC-e quando a emissão for habilitada.
- As taxas da maquininha de demonstração são **exemplos**. Cadastre as taxas reais do seu contrato.

## Para emitir NFC-e no futuro (depende de você / contabilidade)

UF e regime tributário, credenciamento NFC-e na SEFAZ, certificado digital (A1 de preferência), CSC e seu ID, regras fiscais por produto (NCM, CEST, CFOP, CST/CSOSN, alíquotas) validadas pela contabilidade, escolha entre emissão direta ou provedor, plano de contingência e testes em **homologação** antes da produção. Os segredos (certificado e CSC) ficarão em um servidor, nunca no navegador.

## Próximos passos (somente com sua aprovação)

1. Criar um repositório GitHub próprio do PDV e um projeto Vercel separado.
2. Supabase:
   - schema espelhando as tabelas acima, com RLS por loja e usuário;
   - Auth para operadores;
   - Storage para imagens;
   - migração dos dados locais pelo backup JSON, com revisão de duplicidades.
3. Sincronização entre aparelhos (`src/integrations/remote.ts` descreve o plano).
4. NFC-e via provedor homologado, depois do levantamento fiscal.

## Venda de maço ou unidade (cigarro, palheiro…)

1. Em **Produtos → editar**, abra a variação do maço (ex.: "Uva") e clique em **Vender também por unidade**.
2. Informe quantas unidades vêm no maço (ex.: 20) e o preço da unidade → **Criar variação por unidade** → **Salvar produto**.
3. A nova variação ("Uva – unidade") **não tem estoque próprio**: cada unidade vendida baixa 1/20 do maço; o custo da unidade é o custo do maço ÷ 20 e acompanha as mudanças de custo do maço.
4. No **PDV**, ao tocar no produto aparece **"Maço ou unidade?"** com os dois botões e o saldo de cada um (ex.: 2 maços = 40 un.).
5. Entradas, importação de NF-e, contagens e ajustes de estoque são feitos no maço. Cancelamentos e devoluções devolvem a fração ao maço.

## Comprovante de venda (cupom não fiscal)

O botão **Imprimir comprovante** (ao concluir a venda e em **Histórico → venda**) imprime só o cupom, em formato de bobina 80 mm: dados da empresa (Configurações), nº da venda, data, operador, itens com quantidade × valor unitário, promoções/descontos, total, formas de pagamento, valor recebido, troco e fiado. Traz a indicação "CUPOM NÃO FISCAL – não é documento fiscal".

## Caixa: total vendido e líquido das maquininhas

- **Caixa atual** mostra o card **Total vendido** (todas as formas de pagamento, nº de vendas e ticket médio) além do dinheiro esperado na gaveta.
- A aba **Líquido das maquininhas** soma, por forma de pagamento e maquininha, o valor bruto, a taxa e o líquido (caixa atual, hoje, 7 dias, mês ou período) e a previsão de quando cada valor cai na conta. As taxas vêm das tabelas em Configurações → Maquininhas e taxas; quando o valor real recebido é informado no Histórico, vale o real.

## Fotos padronizadas

Toda foto nova é padronizada: as bordas vazias são cortadas e o produto fica inteiro, centralizado, num quadrado branco de 600×600 com a mesma margem. Para as fotos já cadastradas, use **Produtos → Padronizar fotos** (uma vez).

## Taxa por bandeira do cartão

Em Configurações → Maquininhas e taxas → Nova tabela de taxas, as taxas de débito/crédito são as **padrão** (ex.: Visa e Mastercard). Em "Taxa diferente por bandeira", ligue as bandeiras que a maquininha cobra diferente (Elo, Hipercard, Amex, outra) e informe débito, crédito à vista e parcelado delas. Com alguma bandeira marcada, o PDV pede a bandeira em todo pagamento no cartão daquela maquininha. Em vendas já feitas, a bandeira pode ser informada no Histórico (a taxa é recalculada e o ajuste fica registrado).

Formas de pagamento padrão: Dinheiro, Pix, Cartão de débito e Cartão de crédito. "Depósito / Transferência" foi desativada (pagamentos antigos continuam no histórico).
