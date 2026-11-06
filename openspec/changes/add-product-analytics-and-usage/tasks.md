# Tasks

Executor: `frontend` (grupos 2 a 5). O grupo 1 é pré-requisito de backend (change própria do agente `backend`, com
`security` e `migrations` se gravar tokens). Rode o Node a partir do Windows (`CLAUDE.md`).

## 0. Decisões (humano)
- [ ] 0.1 **[HUMANO]** Responder as Perguntas abertas 1 a 6 (base legal, eventos anônimos, retenção, tokens, lugar do medidor, GPC). Verificar com as respostas registradas em `design.md`
- [ ] 0.2 **[HUMANO/jurídico]** Aprovar o texto novo das seções 6 e 7 de `app/privacy/page.tsx` e do banner. Verificar com o texto aprovado anexado à issue

## 1. Pré-requisito de backend (outra change)
- [ ] 1.1 Abrir a change de backend com `POST /events` (`design.md` D1) e `GET /usage/me` (D2, no `PlanAccessService`). Verificar com `openspec validate <change-backend> --strict`
- [ ] 1.2 Com o backend no ar, conferir o contrato. Verificar com `curl -s -b cookie.txt http://127.0.0.1:3001/api/v1/usage/me` devolvendo `period` e `metrics`, e `POST /events` com `email` em `props` respondendo 202 sem gravar o campo

## 2. Testes primeiro (frontend)
- [ ] 2.1 `src/lib/analytics.test.ts` com os cenários de `frontend-product-analytics`. Verificar com `yarn --cwd packages/frontend test analytics` falhando
- [ ] 2.2 `src/components/usage/usage-meter.test.tsx` com os cenários de `frontend-usage-meter` (0/49/50/75/90/100/120%, `null`, ausente, 404, 500, anúncio único). Verificar com `yarn --cwd packages/frontend test usage-meter` falhando

## 3. Eventos e consentimento
- [ ] 3.1 `lib/analytics.ts` (fila, lote, sessão, normalização, lista fechada) e `sendEvents` em `lib/api.ts`. Verificar com `yarn --cwd packages/frontend test analytics`
- [ ] 3.2 `components/consent/consent-banner.tsx`, link no `site-footer.tsx`, `page_view` por `usePathname()` em `providers.tsx`, e texto nos 7 `messages/*.json`. Verificar com `yarn --cwd packages/frontend test analytics screens.a11y`
- [ ] 3.3 Instrumentar uma lista pequena e explícita de `feature_used`/`button_clicked`/`form_completed` (CTA do herói, cadastro concluído, produto criado, geração de IA). Verificar com `rg -n "track\(" packages/frontend/src` mostrando só ids da lista fechada

## 4. Medidor de consumo
- [ ] 4.1 `getMyUsage` em `lib/api.ts` e `components/usage/usage-meter.tsx` em `/settings/billing`. No dashboard, só o alerta a partir de 75%. Verificar com `yarn --cwd packages/frontend test usage-meter minimal-ui-source`

## 5. Verificação
- [ ] 5.1 Verificar com `yarn --cwd packages/frontend type-check`, `test` e `lint`
- [ ] 5.2 **[qa]** Na aba Rede: nenhum `POST /events` antes do aceite, depois de recusar ou com GPC. Corpo sem `userId` nem e-mail. Medidor nos limiares com dados de seed. Verificar com o `QA VERDICT: PASS`
- [ ] 5.3 **[HUMANO]** Ligar `NEXT_PUBLIC_ENABLE_ANALYTICS=true` em produção só depois de 0.2 e 1.x. Verificar com a variável documentada em `docs/ENVIRONMENT_VARIABLES.md` (agente `devops`)
