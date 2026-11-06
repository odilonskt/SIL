## ADDED Requirements

### Requirement: Consumo vem só do backend
O medidor (`components/usage/usage-meter.tsx`) SHALL exibir apenas `used`, `limit` e, se existirem, `aiTokens.input` e
`aiTokens.output` devolvidos por `GET /usage/me` (`lib/api.ts`, `getMyUsage`). SHALL NOT estimar tokens, contar
gerações no cliente nem somar eventos locais. O único cálculo permitido é `used / limit` para desenhar a barra e escolher o
limiar.

#### Scenario: Sem tokens na resposta
- **WHEN** `GET /usage/me` não traz `aiTokens`
- **THEN** o medidor mostra só as gerações de IA e não mostra nenhum número de tokens

#### Scenario: Sem tokenizador no cliente
- **WHEN** se executa `rg -n "tiktoken|tokenizer|countTokens" packages/frontend/src`
- **THEN** a saída é vazia

### Requirement: Alertas em 50, 75, 90 e 100 por cento
Para cada métrica com `limit` numérico, o medidor SHALL mostrar a faixa da tabela D6 de `design.md`: informativo a partir de
50%, aviso a partir de 75%, "quase no limite" a partir de 90% e erro a partir de 100%, com um link para `/settings/billing`.
Cada faixa SHALL combinar cor, ícone e texto. A barra SHALL ter `role="progressbar"` com `aria-valuenow`, `aria-valuemin` e
`aria-valuemax`, e ficar visualmente limitada a 100% mesmo quando `used > limit`.

#### Scenario: Abaixo de 50%
- **WHEN** `used` é 4 e `limit` é 10
- **THEN** a barra aparece sem alerta

#### Scenario: Exatamente 75%
- **WHEN** `used` é 75 e `limit` é 100
- **THEN** aparece o alerta de aviso com o texto correspondente

#### Scenario: Acima do limite
- **WHEN** `used` é 12 e `limit` é 10
- **THEN** o alerta de erro aparece com o link para `/settings/billing`, a barra fica cheia e o texto mostra "12 de 10"

### Requirement: Anúncio uma vez por faixa
Quando uma métrica sobe de faixa, o medidor SHALL anunciar a nova faixa uma vez pela `LiveRegion`. Atualizações seguintes
na mesma faixa SHALL NOT repetir o anúncio.

#### Scenario: Polling na mesma faixa
- **WHEN** duas respostas seguidas mantêm a métrica em 80%
- **THEN** a `LiveRegion` recebe o texto de aviso uma única vez

### Requirement: Ilimitado, ausente e erro são estados distintos
`limit: null` SHALL aparecer como "Ilimitado", sem barra nem alerta. Métrica ausente na resposta SHALL ficar oculta. Falha
de `GET /usage/me` SHALL mostrar `ui/load-error` com "Tentar novamente", nunca zero. Com 404 (endpoint ainda inexistente),
o medidor SHALL ficar oculto.

#### Scenario: Endpoint indisponível
- **WHEN** `GET /usage/me` responde 500
- **THEN** o medidor mostra o erro com nova tentativa e nenhum valor "0"

#### Scenario: Plano ilimitado
- **WHEN** a métrica `publications` vem com `limit: null`
- **THEN** o texto é "Ilimitado" e nenhum alerta de faixa aparece

### Requirement: Lugar do medidor respeita o teto do dashboard
O medidor completo SHALL ficar em `/settings/billing`. Na visão geral do dashboard, SHALL aparecer só como alerta quando
alguma métrica estiver em 75% ou mais, sem criar um sexto bloco (teto de `site-minimalist-design`).

#### Scenario: Dashboard com consumo baixo
- **WHEN** todas as métricas estão abaixo de 75%
- **THEN** a visão geral não mostra nenhum elemento do medidor
