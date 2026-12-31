# Segurança, privacidade e conformidade (BR-SEC)

Regras transversais: o que o produto nunca faz, retenção de dados pessoais (LGPD), termos, criptografia,
configuração e proteção HTTP. Regras de segurança de um domínio ficam no arquivo dele (ex.: 2FA em
[AUTHENTICATION.md](AUTHENTICATION.md), SSRF de canal em [SOCIAL_CHANNELS.md](SOCIAL_CHANNELS.md), webhook de pagamento
em [SUBSCRIPTIONS_AND_PAYMENTS.md](SUBSCRIPTIONS_AND_PAYMENTS.md)).

Docs relacionados: [../../SECURITY.md](../../SECURITY.md) (guia genérico, com trechos desatualizados),
[../SECURITY_ISSUES.md](../SECURITY_ISSUES.md) (levantamento antigo, status "aguardando" desatualizado),
[../IP_SECURITY_IMPLEMENTATION.md](../IP_SECURITY_IMPLEMENTATION.md) (roadmap; só o schema existe).

## Regras comerciais fixas (não mudam sem decisão do dono)

| ID | Regra | Status | Prior. | Evidência / observação |
|---|---|---|---|---|
| BR-SEC-001 | Só API oficial de loja e canal; se a API não permite, o produto declara o limite. **Exceções do dono (2026-11-18), todas com opt-in, risco declarado e limites anti-banimento:** WhatsApp em grupos pelo Omni Z-API ([ZAPI_WHATSAPP_GRUPOS.md](../ZAPI_WHATSAPP_GRUPOS.md)), leitura de grupos e scanner de páginas de listagem ([OFFER_MONITOR.md](OFFER_MONITOR.md)). O monitor nunca baixa página de produto de loja (só a pré-visualização do link colado lê a página, em domínio permitido, BR-MON-006) e nunca contorna CAPTCHA ou bloqueio | parcial | P0 | Providers e publishers chamam endpoints oficiais (ver [MARKETPLACES.md](MARKETPLACES.md) e [SOCIAL_CHANNELS.md](SOCIAL_CHANNELS.md)). Lacuna: canais não verificados são oferecidos sem aviso de limite |
| BR-SEC-002 | Sem spam nem fraude: nada de envio em massa não solicitado, contas falsas, contorno de CAPTCHA ou rate limit, fraude de clique, avaliação falsa | parcial | P0 | Não há código de contorno. Lacunas que geram spam involuntário: produto repetido (BR-CAMP-014), sem intervalo por canal (BR-PUB-009), post duplicado (BR-PUB-002), LINE em broadcast |
| BR-SEC-003 | Não prometer resultado: sem número, depoimento ou evento fictício em landing, painel ou e-mail; exemplo só com selo "Exemplo" | parcial | P0 | Abas fictícias de `/automations` removidas (change `remove-fictional-automation-tabs` implementada). Vitrine de ofertas com selo (BR-ANLT-001). Landing (#130) e rodapé (#147) **não verificados** nesta rodada. Presets com afirmação sem dado (BR-CONT-001) |
| BR-SEC-004 | Transparência: post com link de afiliado leva o aviso "link de afiliado" | parcial | P1 | Vale em campanha, composer, rascunho aprovado e post manual com `affiliateLinkId` (BR-PUB-010). Falta: post manual de texto livre sem `affiliateLinkId` que cole um link de afiliado por conta própria |
| BR-SEC-005 | Concorrente só como inspiração: nunca copiar texto, marca, imagem, preço, métricas ou depoimentos | ausente (só processo) | P1 | Regra de `CLAUDE.md`; nenhuma checagem automática; aceite contra cópia proposto em #292 |

## Regras técnicas

### BR-SEC-006 — Dados pessoais têm prazo de retenção

- **Domínio:** Segurança · **Tipo:** técnica + jurídica (LGPD) · **Status:** parcial · **Prioridade:** P1 ·
  **Candidata a OpenSpec**
- **Descrição:** IP e user-agent de cliques e visualizações são apagados (a linha fica) após
  `ANALYTICS_LOG_RETENTION_DAYS` (1-3650, padrão 90) por um job diário (3 tentativas); inscrições de status não
  confirmadas somem em 7 dias.
- **Lacunas:** `AuditLog` (IP e UA) e `ApiKeyRequestLog` (IP) ficam para sempre; IP do clique fica em claro durante os
  90 dias (BR-LINK-003).
- **Impacto no banco:** `AffiliateLinkClick`, `ProductViewLog`, `StatusSubscriber`; futuro: `AuditLog`, `ApiKeyRequestLog`.
- **Evidência:** `data-retention/data-retention.module.ts:20-23`; `data-retention.service.ts:6-30`;
  `config/env.schema.ts:104`.
- **Cenários de teste:** existentes `data-retention.service.spec.ts:32,49,56`. Faltam: retenção de `AuditLog` e
  `ApiKeyRequestLog` (após decidir o prazo).

### BR-SEC-007 — Titular pode exportar e excluir seus dados (LGPD)

- **Domínio:** Segurança · **Tipo:** jurídica · **Status:** ausente · **Prioridade:** P1 · **Candidata a OpenSpec** (#78)
- **Descrição:** o usuário pede cópia dos dados e exclusão da conta; pagamentos ficam retidos pelo prazo fiscal
  (`Payment.userId` já é `SetNull`).
- **Comportamento atual:** não há rota de exportação nem de exclusão. `Coupon.createdByAdminId` é `Restrict` e
  bloquearia excluir um ADMIN.
- **Impacto no banco:** cascatas do `User` já existem para quase tudo; revisar `Restrict`.
- **Impacto na API:** `GET /me/export`, `DELETE /me` (a definir).
- **Cenários de teste (faltam):** exportação contém só dados do titular; exclusão mantém `Payment` sem `userId`.

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-SEC-008 | Aceite de termos e privacidade | ausente | P1 | `GET /legal/terms` devolve versão e data; ADMIN publica nova versão e o aviso por e-mail vai **só às contas ativas**, em lotes de 200, com 1 job de fila por conta e versão (a chave do job leva a versão: a mesma versão não duplica e uma versão nova não é descartada pela anterior). Um envio que falha não interrompe os outros e a resposta traz `{ version, recipients, enqueued, failed }` (#90). Não há registro de aceite por usuário nem documento de privacidade em uso (`PRIVACY` no enum, sem uso) | `legal/legal.controller.ts:15-23`; `legal/legal.service.ts:41-100`; `shared/mail/mail.service.ts` (`sendTermsUpdatedEmail`); `prisma/schema.prisma:779-782` | `legal/legal.service.spec.ts` |
| BR-SEC-009 | Credenciais de terceiros cifradas | parcial | P0 | AES-256-GCM, IV de 12 bytes, formato versionado `v1:iv:tag:dados` (legado `iv:tag:dados` ainda abre); chave via scrypt com **sal fixo**, derivada uma vez e guardada em cache. `CREDENTIAL_ENCRYPTION_KEY` (32+ caracteres) é obrigatória em produção (o boot falha sem ela) e a `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` permite rotação ([DEPLOY_AWS.md](../DEPLOY_AWS.md)). Lacunas: sem job que regrave as credenciais legadas (`needsReencrypt` só indica), sal ainda fixo (#689) | `shared/crypto/credential-crypto.service.ts`; `config/env.schema.ts` | `shared/crypto/credential-crypto.service.spec.ts`; `config/env.schema.spec.ts` |
| BR-SEC-010 | Segredos comparados em tempo constante | implementada | P0 | `timing-safe-equal.ts` (tamanho diferente = falso); webhook Telegram usa; chave de API dispensa (busca por hash); Mercado Pago usa `crypto.timingSafeEqual` direto | `shared/crypto/timing-safe-equal.ts:16-20`; `telegram-bot/telegram-bot.controller.ts:43` | `timing-safe-equal.spec.ts:4-16` |
| BR-SEC-011 | Configuração validada no boot | parcial | P1 | Zod: `NODE_ENV` em {development, production, test}; `JWT_SECRET` ≥ 16 (`SECURITY.md` diz 32); segredos de OAuth, pagamento e cripto opcionais | `config/env.schema.ts:4-6,69` | `env.schema.spec.ts` (sem teste de `JWT_SECRET`) |
| BR-SEC-012 | Proteção HTTP | implementada | P1 | helmet (CSP estrita só em produção); `ValidationPipe` com `whitelist` + `forbidNonWhitelisted`; CORS só `FRONTEND_URL` com credenciais (sem `X-API-Key` nos cabeçalhos permitidos); Swagger desligado em produção | `main.ts:34-75` | sem teste |
| BR-SEC-013 | CSRF | contraditória (doc) | P2 | Só cookie SameSite strict; `SECURITY.md` descreve `CsrfGuard`/`x-csrf-token` que não existem | `auth/auth.controller.ts:277-284` | — |
| BR-SEC-014 | Inscrição na página de status | implementada | P3 | E-mail normalizado; resposta igual em todo caso; double opt-in com token SHA-256 de 48 h; até 1 e-mail/h por endereço; descadastro por POST com token | `health/status-subscription.service.ts:8-156` | `status-subscription.service.spec.ts:47-203` |
| BR-SEC-015 | Erro previsível não vira 500 | ausente | P1 | Sem filtro global de exceções do Prisma: `P2002`/`P2003`/`P2025` viram 500 (#86, #224) | — | — |
| BR-SEC-016 | Timeout em toda chamada externa | ausente | P1 | Marketplaces, Awin, publishers e teste de conexão sem timeout (#59) | `automation/publishers/publisher-errors.ts:40-46` | — |
| BR-SEC-017 | Monitoramento de IP e risco | ausente | P3 | `LoginAttempt`, `UserIpSession`, `RequestLog` sem uso; `IP_SECURITY_IMPLEMENTATION.md` é roadmap | `prisma/schema.prisma:836-907` | — |
| BR-SEC-018 | Análise de usabilidade só com consentimento | implementada (texto da política a revisar pelo dono e jurídico) | P1 | Microsoft Clarity (mapa de calor e gravação de sessão) só com `NEXT_PUBLIC_CLARITY_PROJECT_ID` válido **e** consentimento de análise gravado no navegador; sem decisão, nada carrega. Aviso com "Permitir" e "Só os essenciais" com o mesmo peso; "Privacidade e cookies" no menu da conta reabre a escolha. `consentv2` com `ad_Storage` sempre negado. Pixels de anúncio (Meta, Google Ads) têm consentimento de publicidade separado (o do Clarity não vale), só com os IDs configurados. `/admin` e `/staff` nunca são gravados. CSP libera `*.clarity.ms` e `c.bing.com` só com o ID configurado. Recomendado o modo de máscara **Strict** no projeto do Clarity | `lib/consent.ts`, `lib/clarity.ts`, `components/analytics/clarity-analytics.tsx`, `components/privacy/cookie-consent.tsx`, `lib/csp.ts` | `clarity-analytics.test.tsx`, `cookie-consent.test.tsx`, `csp.test.ts` |
| BR-SEC-019 | Google Analytics 4 só com consentimento, sem dado pessoal | implementada (texto da política a revisar pelo dono e jurídico) | P1 | GA4 só com `NEXT_PUBLIC_GA_ID` válido **e** consentimento de análise dado num aviso que já citava o GA (quem aceitou só o Clarity é perguntado de novo). `page_view` enviado pelo código, sem parâmetros (fora os de campanha) e com ids trocados por `:id`; sem `user_id`, sem Google Signals; `/admin` e `/staff` não são medidos; retirar a permissão desliga o envio e apaga os cookies do GA. Só saem os eventos e parâmetros de `GA_EVENTS`; ações do produto são medidas pela resposta da API, sem ler o conteúdo. Eventos e ajustes da propriedade: `docs/GOOGLE_ANALYTICS.md`; ROPA, RIPD e pedidos do titular: `docs/LGPD.md` | `lib/ga.ts`, `lib/gtag.ts`, `components/analytics/google-analytics.tsx`, `lib/csp.ts` | `ga.test.ts`, `cookie-consent.test.tsx`, `csp.test.ts` |

## Dúvidas para decisão humana

- Prazos de retenção de `AuditLog`, `ApiKeyRequestLog` e chamados de suporte.
- IP do clique: guardar em claro por 90 dias ou só o hash?
- Registrar aceite de termos e privacidade por versão? Termos precisam cobrir indicação e cupons.
- ~~E-mail de novos termos vai também para contas desativadas?~~ Não: só contas ativas (critério da #90). Reabrir se o jurídico exigir aviso a quem ainda tem dados retidos.
- Fluxo de exclusão de conta: o que fica retido além de pagamentos (prazo fiscal)?
