# 0002: desconto só com queda observada no histórico próprio

Data: 2026-12-31. Issues: #184 (consolidada em #679). Regra: BR-CONT-013.

## Problema

O preço "de" informado pela loja pode ser inflado, e o anúncio o repetia como se fosse verdade.

## Decisão

- Guardar o preço visto na API oficial em `ProductPriceSnapshot`, por `marketplace` + ID do item.
- "De/por" só com queda abaixo da mediana observada **e** abaixo do preço anterior da loja.
- Produto do catálogo (preço anterior digitado) não mostra "de".

## Desvios do texto da #184

- A chave é `marketplace` + ID do item, não `productId`: o composer trabalha com links, sem linha em `Product`.
- Além de `capturedAt` há `lastSeenAt`. Preço igual não cria linha, e só o intervalo entre a primeira e a última vez
  que o preço foi visto conta. Sem isso, uma única consulta antiga "provaria" um desconto.

## Consequências

- No começo quase nenhuma oferta tem selo: o histórico precisa acumular pelo menos 7 dias observados.
- Sem coleta agendada, o histórico só cresce quando alguém gera um anúncio do item.
- A Shopee não informa preço anterior na consulta de produto, então não recebe selo.
- Fora daqui: ranking por desempenho (item 3 da #184) e atualização de preço em lote (item 4).
