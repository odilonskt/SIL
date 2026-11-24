## Contexto

Esta change executa só o front-end. O back-end é pré-requisito, entregue pela issue `[backend]`, e o contrato abaixo
é o que o front consome. Enquanto o back-end não existir, o front não pode inventar dados: a página mostra estado
vazio ou de erro.

## Contrato de API (back-end, pré-requisito)

Todas as rotas exigem autenticação; o `userId` vem do token e toda consulta filtra por dono
(`affiliateLink: { userId }`). `period` aceita `weekly` ou `monthly` (monthly = últimos 30 dias); outro valor
responde 400. `MIN_SAMPLE = 30` (sugerido).

- `GET /analytics/channels?period=` ->
  `{ period, total: number, series: [{ bucket: ISO-8601, platform: SocialPlatform | null, clicks: number }] }`.
  `platform: null` = "sem origem". Sem cliques: `total: 0, series: []`.
- `GET /analytics/audience?period=` ->
  `{ n: number, devices: { mobile, desktop, tablet, other }, browsers: { [nome]: number } }`.
  Nunca devolve `ip`, `userAgent` cru, id de clique ou dado demográfico.
- `GET /analytics/correlations?period=` ->
  `{ hourOfDay: { sufficient: boolean, n: number, series?: [{ hour: 0-23, clicks }] },
     channel: { sufficient: boolean, n: number, series?: [{ platform, clicks }] } }`.
  Com `n < MIN_SAMPLE`: `sufficient: false` e sem `series`.
- Campos extras, aditivos, nas três rotas acima: `truncated: boolean` (a consulta lê no máximo 100 mil cliques do
  período; `true` = os números cobrem só os mais recentes) e, em `channels` e `correlations`, `timezone: "UTC"` (os
  dias e as horas são UTC; o usuário não tem fuso gravado). `bucket` é sempre um dia UTC, em `weekly` e em `monthly`.
  `period` ausente vale `weekly`.
- `GET /analytics/channel-performance?days=` (7 a 90, padrão 30; fora disso 400) lê a tabela de correlação
  `ChannelPerformanceDaily` em vez dos cliques crus ->
  `{ days, timezone: "UTC", source: "rollup", truncated, channels: [{ platform, activeDays, postsSent, clicks,
  uniqueClicks, postsVsClicks: { sufficient, n, coefficient? }, hourOfDay: { sufficient, n, series? } }] }`.
  `postsVsClicks` = Pearson entre posts enviados e cliques por dia, só com `n >= 14` dias de atividade no canal
  (`coefficient: null` se uma das séries não varia); `hourOfDay` só com `n >= 30` cliques. `uniqueClicks` é a soma dos
  IPs distintos de cada dia. O dia corrente pode estar incompleto até o próximo rollup (de hora em hora).
- `GET /payments/plans` (Fase 2): cada plano ganha `enabledPlatforms: SocialPlatform[]`.

Origem do clique: o redirect `GET /r/:id` aceita `?t=<salesPostTargetId>`; o servidor confere que o target pertence
ao link e grava `platform` e `salesPostTargetId` no clique (colunas nullable, `onDelete: SetNull`). Parâmetro
ausente, inválido ou de outro link: clique registrado sem origem, sem erro. Migration NOVA, expand-only, sem
backfill (cliques antigos ficam "sem origem"), revisada pelo agente `migrations`; nunca editar migration existente.
Plataforma por plano: `Plan.enabledPlatforms SocialPlatform[]` e `PlanAccessService.assertCanUsePlatform`, único
ponto da decisão; o backfill mantém as plataformas hoje permitidas.

### Cenários de contrato (back-end)

- Ownership: Dado o usuário A com 5 cliques DISCORD e o usuário B com 40 cliques TELEGRAM, quando A chama
  `GET /analytics/channels?period=weekly`, então a soma é 5, só há DISCORD e nada de B.
- Amostra insuficiente: Dado um usuário com 29 cliques, quando chama `GET /analytics/correlations`, então cada
  correlação traz `sufficient: false`, `n: 29` e nenhuma `series`.
- Plataforma desabilitada: Dado um usuário em plano cujo `enabledPlatforms` não contém DISCORD, quando tenta criar
  conexão ou publicar em DISCORD, então a API responde 403 e nada é criado ou enviado.
- Privacidade: a resposta de `/analytics/audience` não contém nenhum `ip` gravado.

## Decisões

1. Correlação é distribuição (cliques por hora e por canal) com `n`, não regressão. A UI deixa claro que
   correlação não é causalidade.
2. A UI decide "dados insuficientes" pelo campo `sufficient` da API, nunca por limite próprio, para não duplicar a regra.
3. Gráfico sempre com alternativa textual (tabela) para leitor de tela; cores só por tokens.
4. Ordem: Fase 1 (front) pode começar quando o back-end da Fase 1 existir; Fase 2 só depois de
   `plans-expose-feature-flags` arquivada (mesmos arquivos: `pricing-matrix.tsx`, `messages/*.json`) e do back-end de planos.

## Perguntas abertas

1. Cobrar por canal ou só mostrar desempenho? A change faz as duas em fases; a Fase 2 depende da resposta.
2. Quais plataformas cada plano habilita? Quem já usa uma plataforma que deixar de ser permitida tem corte imediato ou carência?
3. Preço, nome e copy comercial do que for cobrado (não decididos aqui).
4. Amostra mínima: n >= 30 está bom?
5. Retenção: por quanto tempo guardar cliques com `userAgent` (alinhar com `harden-api-keys-and-pii-retention`)?
6. "Mensal" = últimos 30 dias (premissa atual) ou mês-calendário?
