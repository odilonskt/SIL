# Design

## Context

Os cinco itens têm em comum o fato de serem alcançáveis sem custo por quem não deveria usá-los em volume. As decisões
abaixo são as que tinham alternativa real; o resto está nos requisitos.

## Decisions

### a) 400 em vez de clamp, e o frontend primeiro
O pedido fixou DTO com `@Max(50)` (como `FindFeedbackQueryDto`). O clamp silencioso (`toBoundedInt`) já existe na rota
por chave, mas esconde erro de cliente. Consequência verificada no código: o frontend chama `/products` com
`limit: 100` em `affiliate-links-list.tsx` (linha 76), `automation-wizard.tsx` (134) e `feedback-list.tsx` (48);
com `forbidNonWhitelisted` + `@Max(50)` esses três passam a receber 400. Ordem: o grupo `frontend` (trocar para
`limit: 50`) entra **antes** do backend; `limit: 50` funciona nos dois backends. Efeito colateral aceito: esses três
seletores deixam de listar produtos além dos 50 primeiros até existir busca no seletor (fora de escopo, registrar issue).
A rota por chave (`/public-api/products`) fica como está.

### b) Dedupe no Redis, falha aberta, chave sem IP em texto
Alternativa rejeitada: consultar o Postgres ("existe clique deste IP para este link nos últimos 10 min?") a cada
requisição pública. Funciona, mas põe uma leitura a mais no caminho que o atacante controla. `SET key 1 EX ttl NX` é uma
operação atômica e barata, e o Redis já é dependência obrigatória (rate limit, filas). O backend não tem cliente Redis
compartilhado (`HealthService` abre um por chamada; o throttler e o BullMQ têm os seus), então entra um `RedisService`
mínimo em `shared/redis` com um único método `claimOnce`. **Falha aberta**: se o Redis cair, o redirecionamento e a
página de produto continuam funcionando e o registro é gravado (melhor um clique a mais do que quebrar o redirect de
afiliado). Chave: `dedupe:product-view:<productId>:<sha256(ip)>` e `dedupe:affiliate-click:<linkId>:<sha256(ip)>`, para
não deixar IP em texto no Redis. Janelas: 30 min (view) e 10 min (clique), constantes no código.
Limite honesto: isto barra repetição de **um** IP. Fraude distribuída (muitos IPs, botnet) não é resolvida aqui e
depende de `fix-client-ip-trust-proxy` para o IP ser o do cliente.

### b) Retenção: anonimizar, não apagar
`AnalyticsService` usa `count()` e `groupBy` sobre `ProductViewLog` e `AffiliateLinkClick` (totais, cliques por link).
Apagar linhas antigas mudaria esses números; nenhuma consulta de analytics lê `ip` ou `userAgent`
(conferido em `analytics.service.ts`). Por isso o job faz `updateMany` anulando só esses dois campos. Padrão 90 dias
(`ANALYTICS_LOG_RETENTION_DAYS`) é suposição a confirmar com o dono do produto (LGPD). Agendamento: não há
`@nestjs/schedule` nem cron no repo; `bullmq` já é dependência. Usar uma fila `data-retention` com um agendador
repetitivo diário (`upsertJobScheduler`), idempotente por natureza (`updateMany` sobre `createdAt < corte`).

### c) Double opt-in no banco, não no Redis
O limite de "1 e-mail por endereço por hora" fica em `confirmationSentAt` (coluna), não no Redis: um controle de
mail bomb não deve falhar aberto quando o Redis cai. O token de confirmação é guardado **só como hash** (sha256 do
token aleatório de 24 bytes), regra do repo para segredos em repouso; o token em texto só vai no e-mail. Resposta
idêntica para endereço novo, pendente ou confirmado (sem enumeração). E-mail normalizado em minúsculas antes de
buscar, senão `A@x.com` e `a@x.com` driblam o limite.
Cancelamento e confirmação por POST atrás de página do frontend: link de e-mail é GET por natureza e scanners
clicam em tudo; o clique do humano na página é o que dispara o POST. O `GET /status/unsubscribe` antigo vira
redirecionamento 302 (sem leitura nem escrita no banco) para a página nova, porque e-mails de aviso já enviados
contêm esse link e precisam continuar funcionando. O destino do redirect vem de `FRONTEND_URL` (config), o token vai
codificado na query: não há redirect aberto.
Inscritos existentes viram confirmados na migration (`confirmedAt = createdAt`). Alternativa rejeitada: exigir
reconfirmação de todos, que derrubaria a lista inteira por causa de um risco que não é provável para a maioria; todo
aviso já carrega link de cancelamento. Decisão reversível: se o dono preferir limpar a lista, basta não marcar.
Limite residual: um atacante com muitos IPs ainda consegue 1 e-mail por hora por vítima; é o piso aceitável de um
fluxo de confirmação.
O `unsubscribeToken` continua em texto no banco (fora de escopo; é identificador de cancelamento, não credencial de
sessão, mas vira item de backlog).

### d) Cache em memória por instância
Rejeitado: `@Throttle` no `/status` (o healthcheck do Docker bate de dentro do container e não pode levar 429; é por
isso que a rota é isenta). Rejeitado: cache no Redis (a rota existe justamente para detectar Redis fora). Cache em
memória de 5 s com a promessa da sondagem em andamento (`private inflight?: Promise<HealthReport>`) basta: no máximo
1 query e 1 conexão por janela por instância. Consequência: um Redis que cai é detectado em até 5 s; a verificação 3.2
de `fix-prod-compose-runtime` e testes que derrubam dependência precisam esperar mais de 5 s. O cache deve poder ser
limpo ou usar relógio injetável nos testes (`jest.useFakeTimers`), e os testes de `health.service.spec.ts` da change
`add-specs-for-untested-modules` devem ser atualizados primeiro.

### e) IA: guard de plano, mas limite por minuto e cota no `PlanAccessService`
`PlanFeatureGuard` (hoje em `automation/guards/`, provido só por `AutomationModule`) cobre "tem plano com acesso"; o
`ContentModule` importa `PlanAccessModule` e declara o guard em `providers` (o guard só depende de `PlanAccessService`).
Ele checa `apiEnabled`; no seed isso é PRO e BUSINESS, então **IA passa a ser recurso de planos pagos altos**: é
uma decisão de produto implícita no pedido, a confirmar. O frontend não chama `ai-generate` hoje (busca em
`packages/frontend/src`), então nenhum fluxo da interface quebra.
O limite "por usuário" **não** usa `@Throttle`: o `ThrottlerGuard` global confere todos os throttlers nomeados em toda
rota e todo guard de throttle lê o mesmo `@SkipThrottle`/`@Throttle`, então um limite por usuário via decorator acaba
somado a um limite por IP (usuários atrás do mesmo NAT dividiriam o balde). Em vez disso, `assertCanGenerateAi`
conta as linhas de `AiGeneration` dos últimos 60 s (máx. 5, constante `AI_MAX_GENERATIONS_PER_MINUTE`) e dos mês
corrente (cota do plano) e lança 429/403. A mesma tabela serve aos dois limites. O uso é gravado **depois** do
sucesso (falha do provedor não gasta cota); chamadas concorrentes podem exceder o limite em poucas unidades antes de a
primeira gravar, aceitável porque o teto do minuto é pequeno e o limite global por IP continua valendo por cima.
`Plan.maxAiGenerationsPerMonth` é `Int` com padrão 30 (e não `Int?` como as colunas vizinhas, onde `null` = ilimitado):
com `null` a migration deixaria a chave da plataforma sem cota em todos os planos existentes. O valor 30 e os
valores iniciais do seed (sugestão: PRO 100, BUSINESS 500; FREE e STARTER ficam no padrão, inalcançável porque o guard os
bloqueia) são suposições a confirmar.

## Migration (ordem e segurança)

Uma migration nova (`prisma/migrations/<timestamp posterior a 20261008030000>_public_abuse_hardening`), só aditiva:
colunas novas anuláveis em `StatusSubscriber` (`confirmedAt`, `confirmTokenHash` único, `confirmExpiresAt`,
`confirmationSentAt`), seguida de `UPDATE "StatusSubscriber" SET "confirmedAt" = "createdAt"`; coluna `Plan.maxAiGenerationsPerMonth`
com `DEFAULT 30`; tabela `AiGeneration`. Aplicar com `prisma migrate deploy`; nunca `migrate reset`, nunca apagar
migrations. Tudo é compatível com a versão anterior do código (colunas extras são ignoradas), então o rollback de
código não exige rollback de banco.

## Risks / Trade-offs

- [Backend novo com frontend velho: `limit=100` passa a dar 400] → ordem de deploy (frontend primeiro) e tarefa 1.
- [Redis fora: dedupe desliga e cliques voltam a ser gravados] → falha aberta é escolha deliberada.
- [Cache de 5 s atrasa a detecção de queda] → aceito; o healthcheck do Docker roda a cada 30 s.
- [Limites por IP inúteis atrás do nginx] → dependem de `fix-client-ip-trust-proxy`; os demais itens não.
- [Link de e-mail do status depende de `FRONTEND_URL` correto] → já é env existente; sem ela cai em `http://localhost:3000`,
  como em `main.ts`, e o operador precisa configurá-la em produção (documentar).
