# Catálogo de regras de negócio

Uma linha por regra. Detalhe (fluxos, validações, impacto, testes) no arquivo do domínio. Status, prioridade e
convenção de caminhos: [README.md](README.md). Levantamento feito em 2026-11-06 sobre `origin/develop`; a
evidência aponta o trecho principal, o arquivo do domínio tem as demais.

Coluna **OS**: "sim" = a regra pede mudança de comportamento e está em [Candidatas a OpenSpec](#candidatas-a-openspec).

## Resumo

| Status | Quantidade |
|---|---|
| implementada | 85 |
| parcial | 49 |
| ausente | 29 |
| contraditória | 16 |
| **Total** | **179** |

Por prioridade: P0 51, P1 59, P2 42, P3 26. Candidatas a OpenSpec: 43 regras (ver o fim deste arquivo).

## Autenticação ([AUTHENTICATION.md](AUTHENTICATION.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-AUTH-001 | Toda rota exige login e tem limite de taxa, salvo exceção | implementada | `app.module.ts:43-125` | P0 | |
| BR-AUTH-002 | Sessão JWT + `Session` em cookie httpOnly | implementada | `auth/strategies/jwt.strategy.ts:31-44` | P0 | |
| BR-AUTH-003 | Cadastro (sem verificação de e-mail, 409) | parcial | `auth/auth.service.ts:159-193` | P1 | sim |
| BR-AUTH-004 | Política de senha | contraditória | `auth/dto/register.dto.ts:6,13` | P1 | sim |
| BR-AUTH-005 | Hash Argon2id com rehash do bcrypt | implementada | `auth/utils/password.util.ts:5-19` | P0 | |
| BR-AUTH-006 | Limite de tentativas de login | parcial | `auth/auth.controller.ts:59,80,103` | P1 | sim |
| BR-AUTH-007 | Recuperação de senha sem revelar conta | parcial | `auth/auth.service.ts:389-457` | P1 | |
| BR-AUTH-008 | Troca de senha | implementada | `auth/auth.service.ts:463-501` | P2 | |
| BR-AUTH-009 | 2FA não desligável nem contornável com sessão roubada | parcial | `auth/two-factor.service.ts:26-34` | P0 | sim |
| BR-AUTH-010 | Login social não assume conta sem e-mail verificado | contraditória | `auth/auth.service.ts:235-242` | P0 | sim |
| BR-AUTH-011 | Login igual para inexistente e senha errada | parcial | `auth/auth.service.ts:53-68` | P2 | |
| BR-AUTH-012 | E-mail normalizado | ausente | `auth/auth.service.ts:56,162` | P1 | sim |
| BR-AUTH-013 | Alerta de novo dispositivo | implementada | `auth/auth.service.ts:121-136` | P3 | |
| BR-AUTH-014 | Logout | implementada | `auth/auth.service.ts:285-299` | P2 | |
| BR-AUTH-015 | Avatar validado pelos bytes | implementada | `auth/auth.controller.ts:244-269` | P3 | |
| BR-AUTH-016 | IP real do cliente atrás de proxy | parcial | `main.ts:20`; `docker-compose.prod.yml:52-55` | P0 | |
| BR-AUTH-017 | Código por e-mail em todo login | ausente | — | P3 | |
| BR-AUTH-018 | Resposta sem senha nem segredo 2FA | implementada | `auth/auth.service.ts:530-533` | P0 | |

## Usuários e permissões ([USERS_AND_PERMISSIONS.md](USERS_AND_PERMISSIONS.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-USER-001 | Papel lido do banco no servidor | implementada | `auth/guards/roles.guard.ts:27-38` | P0 | |
| BR-USER-002 | Usuário só lê e altera os próprios recursos | parcial | `shared/prisma/owned-write.ts:26-44` | P0 | |
| BR-USER-003 | Resposta sem dado de outro usuário nem segredo | parcial | `campaigns/campaigns.service.ts` (`campaignInclude`) | P0 | |
| BR-USER-004 | Conta desativada perde todo acesso | implementada | `auth/auth.service.ts` (`assertAccountActive`, `isSessionActive`); `api-keys/guards/api-key.guard.ts`; `users/users.service.ts` | P0 | |
| BR-USER-005 | Chave de API mostrada uma vez, com limites | parcial | `api-keys/api-keys.service.ts:30-78` | P0 | sim |
| BR-USER-010 | Escrita pela chave de API (MCP): nível escolhido na criação (só leitura, rascunho ou publicar) | implementada | `composer/public-posts.service.ts`, `composer/public-posts.controller.ts` | P0 | sim |
| BR-USER-006 | Admin altera usuário | implementada | `users/users.service.ts:49-87` | P1 | |
| BR-USER-007 | Listar usuários | implementada | `users/users.controller.ts:18` | P2 | |
| BR-USER-008 | Notificações | implementada | `notifications/notifications.service.ts:36-60` | P3 | |
| BR-USER-009 | Chamados de suporte | implementada | `support/support.service.ts:65-73` | P2 | |
| BR-USER-010 | Feedback de produto (legado) | implementada | `feedback/feedback.service.ts:39,198` | P3 | |
| BR-USER-011 | Hierarquia de papéis e conta compartilhada | ausente | — | P3 | |

## Marketplaces e catálogo ([MARKETPLACES.md](MARKETPLACES.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-MKT-001 | Só integração oficial por loja | parcial | `marketplace/marketplace-provider.registry.ts:52-81` | P0 | |
| BR-MKT-002 | Comissão é do usuário que gerou o link | implementada | `marketplace/marketplace-credential-schema.ts`; `marketplace/providers/store-credential.ts` | P0 | |
| BR-MKT-003 | Registry válido no boot | implementada | `marketplace/marketplace-provider.registry.ts:52-74` | P2 | |
| BR-MKT-004 | Um ID de afiliado por usuário e loja, cifrado | implementada | `marketplace/marketplace-tags.service.ts:6-47` | P1 | |
| BR-MKT-005 | Validação do ID de afiliado | parcial | `marketplace/dto/set-marketplace-tag.dto.ts:5-10` | P2 | |
| BR-MKT-006 | Prévia de produto com plano, cota e timeout | parcial | `marketplace/marketplace-preview.controller.ts:11-14` | P1 | sim |
| BR-MKT-007 | Timeout em chamadas de loja | parcial | `marketplace/awin/awin-link-builder.service.ts`; `marketplace/providers/aliexpress.provider.ts`; `marketplace/providers/ebay.provider.ts` | P2 | sim |
| BR-MKT-008 | Catálogo compartilhado e curado pelo ADMIN | implementada | `products/products.service.ts:46,351-360` | P1 | |
| BR-MKT-009 | Sugestão de produto pelo usuário | implementada | `products/products.service.ts:79-99` | P2 | |
| BR-MKT-010 | Só produto aprovado é visível | implementada | `products/products.service.ts:104,175` | P1 | |
| BR-MKT-011 | Visualização contada uma vez por IP | implementada | `products/products.service.ts:180-191` | P3 | |
| BR-MKT-012 | Preço e preço original | parcial | `products/dto/create-product.dto.ts:16-22` | P2 | |
| BR-MKT-013 | Excluir produto | parcial | `prisma/schema.prisma:128,154,588` | P2 | |
| BR-MKT-014 | Categorias | implementada | `categories/categories.service.ts:17-73` | P3 | |
| BR-MKT-015 | Novas lojas só por API oficial (Temu, Hotmart, Shein) | ausente | — | P3 | |

## Links de afiliado ([AFFILIATE_LINKS.md](AFFILIATE_LINKS.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-LINK-001 | Gerar link exige plano, cota e ID de afiliado | parcial | `affiliate-links/affiliate-links.service.ts:40-90` | P0 | sim |
| BR-LINK-002 | Redirecionamento só para a URL gravada | implementada | `affiliate-links/redirect.controller.ts:8-47` | P0 | |
| BR-LINK-003 | Clique deduplicado e marcado como bot | parcial | `affiliate-links/affiliate-links.service.ts:152-177` | P1 | |
| BR-LINK-004 | Atribuição do clique ao post (`?t=`) | implementada | `affiliate-links/affiliate-links.service.ts:130-148` | P1 | |
| BR-LINK-005 | Link é do usuário que o gerou | implementada | `affiliate-links/public-affiliate-links.controller.ts:15-28` | P0 | |
| BR-LINK-006 | Link de outro usuário nunca é exposto | implementada | `products/products.service.ts` (`findRandomApproved`) | P0 | |
| BR-LINK-007 | Um link por usuário e cupom | implementada | `prisma/schema.prisma:284` | P1 | |
| BR-LINK-008 | Proteção do redirect contra abuso | parcial | `app.module.ts:56-72` | P2 | |

## Campanhas ([CAMPAIGNS.md](CAMPAIGNS.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-CAMP-001 | Template e conexão pertencem ao usuário | implementada | `campaigns/campaigns.service.ts:58-59,504-522` | P0 | |
| BR-CAMP-002 | Produtos da campanha existem | parcial | `campaigns/campaigns.service.ts:61-67` | P2 | |
| BR-CAMP-003 | Validação de entrada | implementada | `campaigns/dto/create-campaign.dto.ts:16-57` | P2 | |
| BR-CAMP-004 | Template, conexão e produtos imutáveis | implementada | `campaigns/dto/create-campaign.dto.ts:59-90` | P3 | |
| BR-CAMP-005 | Escopo por dono | implementada | `campaigns/campaigns.service.ts:89-113` | P0 | |
| BR-CAMP-006 | Agendamento por intervalo (≥ 5 min) | implementada | `campaigns/queue/campaign-queue.service.ts:9-35` | P1 | |
| BR-CAMP-007 | Ciclo de vida (ativar/pausar) | parcial | `campaigns/campaigns.service.ts:130-165` | P1 | |
| BR-CAMP-008 | Condições para rodar | implementada | `campaigns/campaigns.service.ts:388-413` | P0 | |
| BR-CAMP-009 | Gate de plano por modo de aprovação | contraditória | `campaigns/campaigns.service.ts:394-397` | P1 | sim |
| BR-CAMP-010 | Auto-pausa quando não pode rodar | ausente | `campaigns/campaigns.service.ts:388-413` | P1 | sim |
| BR-CAMP-011 | Reconciliar schedulers ao subir | ausente | `campaigns/queue/campaign-run.processor.ts:23-29` | P2 | |
| BR-CAMP-012 | Filtros de oferta | implementada | `campaigns/campaigns.service.ts:415-485` | P2 | |
| BR-CAMP-013 | Escolha por pontuação | implementada | `campaigns/utils/score-offer.ts:8-24` | P2 | |
| BR-CAMP-014 | Não repetir o mesmo produto | ausente | `campaigns/utils/score-offer.ts:18-24` | P1 | sim |
| BR-CAMP-015 | Não publicar oferta sem link | contraditória | `campaigns/campaigns.service.ts:240-242` | P0 | sim |
| BR-CAMP-016 | Cupom válido quando o template usa cupom | implementada | `campaigns/campaigns.service.ts:196-228` | P1 | |
| BR-CAMP-017 | Link rastreado por alvo | implementada | `campaigns/campaigns.service.ts:234-242` | P1 | |
| BR-CAMP-018 | Aviso "link de afiliado" | implementada | `campaigns/campaigns.service.ts`, `content/utils/publication-message.ts` | P1 | |
| BR-CAMP-019 | Modos de aprovação | implementada | `campaigns/campaigns.service.ts:259-386` | P0 | |
| BR-CAMP-020 | Uma execução gera no máximo um post | parcial | `campaigns/campaigns.service.ts:262-309` | P0 | sim |
| BR-CAMP-021 | Excluir template/conexão preserva campanhas | contraditória | `prisma/schema.prisma:571-573` | P1 | sim |
| BR-CAMP-022 | TikTok Shop não é alvo de campanha | ausente | `campaigns/campaigns.service.ts:57-87` | P2 | |
| BR-CAMP-023 | Limite de campanhas por plano | ausente | `campaigns/campaigns.service.ts:57-87` | P3 | |
| BR-CAMP-024 | Bot pronto visível conforme conta e plano (404 fora) | implementada | `modules/bot-templates/application/bot-templates.service.ts` | P1 | |
| BR-CAMP-025 | Teto de bots prontos ativos (`maxActiveBots`) | implementada | `shared/plan-access/plan-access.service.ts` | P1 | |
| BR-CAMP-026 | Ativar bot só aperta o modelo (400) | implementada | `bot-templates/domain/bot-template-policy.ts` | P1 | |
| BR-CAMP-027 | Ativar bot cria ContentTemplate + Campaign DRAFT | implementada | `modules/bot-templates/application/bot-templates.service.ts` | P1 | |
| BR-CAMP-028 | Campanha que não pode rodar é pausada pelo sistema (#69) | implementada | `campaigns/campaigns.service.ts` (`autoPause`) | P1 | sim |

## Conteúdo ([CONTENT.md](CONTENT.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-CONT-001 | Texto não afirma o que o dado não sustenta | parcial | `content/utils/template-facts.ts:43-47` | P0 | sim |
| BR-CONT-002 | IA limitada por usuário e plano | parcial | `content/ai-content.service.ts:15-133` | P1 | |
| BR-CONT-003 | Template é do usuário | implementada | `content/content-templates.service.ts:43-73` | P0 | |
| BR-CONT-004 | Variáveis fechadas | implementada | `content/utils/render-template.ts:13-46` | P1 | |
| BR-CONT-005 | Linha sem valor some | implementada | `content/utils/render-template.ts:93-109` | P2 | |
| BR-CONT-006 | Usar template exige `{link}` | contraditória | `content/content-templates.service.ts:81-92` | P2 | |
| BR-CONT-007 | Limite de caracteres por canal | implementada | `content/channel-char-limits.ts:18-58` | P2 | sim |
| BR-CONT-008 | Assinatura e marca por canal | parcial | `content/channel-signature.service.ts` | P2 | sim |
| BR-CONT-009 | Limite de templates e assinaturas por plano | parcial | `shared/plan-access/plan-access.service.ts:205-257` | P3 | |
| BR-CONT-010 | Prévia | implementada | `content/content-preview.service.ts:57-155` | P2 | |
| BR-CONT-011 | Presets e migração de sintaxe | implementada | `content/utils/template-syntax-migration.ts:11-39` | P3 | |
| BR-CONT-012 | Histórico de gerações de IA | ausente | — | P3 | |

## Canais e publicação ([SOCIAL_CHANNELS.md](SOCIAL_CHANNELS.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-CHAN-001 | Vínculo Telegram/Discord só pelo dono | parcial | `telegram-bot/telegram-bot.service.ts:290-326` | P0 | sim |
| BR-CHAN-002 | Um só módulo de conexões | contraditória | `social-connections/social-connections.controller.ts:28` | P1 | sim |
| BR-CHAN-003 | URL de canal não atinge rede interna (SSRF) | ausente | `automation/publishers/discord.publisher.ts:43` | P0 | sim |
| BR-CHAN-004 | Credencial cifrada e nunca devolvida | parcial | `automation/social-connections.service.ts:10-21` | P0 | |
| BR-CHAN-005 | Limite de conexões por plano | implementada (ver BR-CHAN-015) | `shared/plan-access/plan-access.service.ts` | P2 | |
| BR-CHAN-013 | Plataformas de divulgação liberadas por plano | parcial | `shared/plan-access/plan-access.service.ts` (`assertCanUsePlatform`), `automation/sales-posts.service.ts` (`dispatch`) | P2 | sim |
| BR-CHAN-014 | WhatsApp em envio assistido: nada vira `SENT` sem confirmação do dono | implementada | `automation/sales-posts.service.ts` (`dispatch`, `confirmAssistedSent`), `automation/publishers/whatsapp-assisted.publisher.ts` | P2 | |
| BR-CHAN-015 | Limite de grupos/canais conectados por plano | implementada | `shared/plan-access/plan-access.service.ts` (`assertCanCreateConnection`), `automation/social-connections.service.ts`, `social-connections/social-connections.service.ts`, `automation/tiktok-shop/tiktok-shop.service.ts` | P1 | |
| BR-CHAN-006 | Excluir conexão preserva histórico | contraditória | `automation/sales-posts.service.ts:342-350` | P1 | sim |
| BR-CHAN-007 | TikTok Shop não recebe post | ausente | `automation/publishers/tiktok-shop.publisher.ts:12-17` | P2 | |
| BR-CHAN-008 | Webhook do Telegram autenticado | implementada | `telegram-bot/telegram-bot.controller.ts:42-45` | P0 | |
| BR-CHAN-009 | `/logs` do Discord só para ADMIN/ANALYST | parcial | `discord-bot/application/discord-bot.service.ts:129-174` | P1 | |
| BR-CHAN-016 | WhatsApp em grupos pelo Omni Z-API: opt-in e declaração de bot admin + grupo só-admin-fala | implementada | `modules/zapi/` (`application/zapi-access.service.ts`, `application/zapi-connection.service.ts`, `domain/group-eligibility.ts`) | P1 | |
| BR-CHAN-017 | Limites anti-banimento do WhatsApp em grupos (Omni Z-API) | implementada | `modules/zapi/` (`domain/send-policy.ts`, `infrastructure/redis-send-throttle.ts`, `application/zapi-send.service.ts`) | P1 | sim |
| BR-CHAN-018 | WhatsApp em grupos: o mesmo texto não é repetido nem espalhado (anti-banimento) | implementada | `modules/zapi/` (`domain/content-policy.ts`, `infrastructure/redis-content-guard.ts`, `application/zapi-send.service.ts`) | P1 | |
| BR-CHAN-019 | Grupo ou canal do Telegram ou canal do Discord conecta pelo bot do SIL: código de uso único (15 min) e `/conectar` por administrador vinculado; a conexão guarda só o chat; no Telegram, o bot sair do chat pausa a conexão | implementada | `telegram-bot/telegram-bot.service.ts`, `discord-bot/application/discord-bot.service.ts`, `automation/social-connections.service.ts` (`connectViaPlatformBot`, `revokePlatformBotChat`), `automation/publishers/{telegram,discord}.publisher.ts` | P1 | sim |
| BR-CHAN-020 | Bot próprio (token do Telegram, webhook do Discord) só em plano com `allowOwnBot`; o padrão é o bot do SIL | implementada | `shared/plan-access/plan-access.service.ts` (`assertCanUseOwnBot`), `automation/social-connections.service.ts`, `social-connections/social-connections.service.ts` | P1 | sim |
| BR-CHAN-021 | API oficial do WhatsApp (Cloud API) fora por enquanto: conexão nova é recusada; o WhatsApp se usa dentro do SIL, com o número do usuário (grupos por QR Code) ou envio assistido | implementada | `automation/social-connections.service.ts`, `frontend/components/automations/connection-schema.ts` | P1 | sim |
| BR-CHAN-010 | Bot responde link de afiliado em grupo | implementada | `telegram-bot/telegram-bot.service.ts:175-206` | P2 | |
| BR-CHAN-011 | `/stats` e `/divulgar` do Telegram só no chat privado | implementada | `telegram-bot/telegram-bot.service.ts` | P2 | |
| BR-PUB-001 | Transições de estado do post (inclui `ASSISTED`, BR-CHAN-014; `SCHEDULED → CANCELED` por `cancelScheduled`, BR-CHAT-017) | implementada | `automation/sales-post-transitions.ts`, `automation/sales-posts.service.ts` | P0 | |
| BR-PUB-002 | Um envio por alvo (sem duplicar) | parcial | `automation/sales-posts.service.ts:159-168` | P0 | sim |
| BR-PUB-003 | Publicar exige automação, cota e conexão própria | parcial | `composer/composer.service.ts:100,129,204` | P0 | sim |
| BR-PUB-004 | Aprovar rascunho | parcial | `automation/sales-posts.service.ts:136-177` | P1 | |
| BR-PUB-005 | Rejeitar rascunho | implementada | `automation/sales-posts.service.ts:179-199` | P3 | |
| BR-PUB-006 | Falha isolada por alvo | implementada | `automation/sales-posts.service.ts:301-324` | P1 | |
| BR-PUB-007 | Retry só de falha transitória | implementada | `automation/publishers/publisher-errors.ts:4-27` | P1 | |
| BR-PUB-008 | Resultado agregado do post | implementada | `automation/sales-posts.service.ts:342-360` | P2 | |
| BR-PUB-009 | Ritmo por canal | parcial | `automation/publish-guard.service.ts` | P1 | sim (valores por plano) |
| BR-PUB-010 | Aviso "link de afiliado" em todo post | implementada | `content/publication-message.service.ts` | P1 | |
| BR-PUB-011 | Assinatura e limite de caracteres no envio | implementada | `content/publication-message.service.ts`, `automation/sales-posts.service.ts` | P2 | |
| BR-PUB-012 | Preço e estoque antes de publicar | implementada | `automation/product-check.service.ts` | P2 | |
| BR-PUB-012 | Feed público SAAS_FEED | implementada | `automation/sales-posts.service.ts:246-266` | P2 | |
| BR-PUB-013 | Logs de posts para admin | implementada | `automation/sales-posts.service.ts:111-121` | P3 | |
| BR-PUB-014 | "Gerar promoção": `POST /sales-posts/generate` devolve o anúncio para revisão, sem criar post. Texto por IA (cota do plano, 6 s) ou por regras; loja sem dados pede texto manual. No `compose`, `text` substitui o modelo (no máximo um dos dois); sem nenhum, o modelo é automático (cupom válido, depois preço anterior, senão destaque simples, BR-CONT-001), sempre com o link de afiliado, sem cupom automático | implementada | `composer/composer.service.ts` | P1 | |

## Cupons ([COUPONS.md](COUPONS.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-COUP-001 | Só cupom válido é listado, compartilhado ou publicado | implementada | `coupons/coupon-validity.ts:2-4` | P0 | |
| BR-COUP-002 | Cupom curado pelo ADMIN | implementada | `coupons/coupons.controller.ts:23-54` | P1 | |
| BR-COUP-003 | Validação do cupom | implementada | `coupons/coupons.service.ts:39-74` | P1 | |
| BR-COUP-004 | Compartilhar é idempotente | implementada | `coupons/coupons.service.ts:137-165` | P1 | |
| BR-COUP-005 | "Usos" = cliques | implementada | `analytics/analytics.service.ts:197-215` | P0 | |
| BR-COUP-006 | Excluir cupom preserva links | implementada | `coupons/coupons.service.ts:100-106` | P3 | |
| BR-COUP-007 | Aviso em post com cupom | implementada | `content/utils/publication-message.ts` | P1 | |
| BR-COUP-008 | Ingestão por API oficial | parcial | `coupons/coupon-aggregator.service.ts` | P3 | |

## Indicação ([REFERRALS.md](REFERRALS.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-REF-001 | Desconto só no servidor e só na primeira compra | implementada | `referrals/referrals.service.ts:69-99` | P0 | |
| BR-REF-002 | Conversão uma vez por indicado | parcial | `payments/application/payments.service.ts` (`conversionOf`) | P1 | sim |
| BR-REF-003 | Código de indicação | implementada | `referrals/referral-code.util.ts:4-14` | P2 | |
| BR-REF-004 | Validação pública sem enumeração | implementada | `referrals/referrals.controller.ts:21-26` | P1 | |
| BR-REF-005 | Captura no cadastro | parcial | `auth/auth.service.ts:197-215` | P2 | |
| BR-REF-006 | OAuth não captura `ref` | implementada | `auth/auth.service.ts:217-274` | P3 | |
| BR-REF-007 | Sem recompensa ao indicador | implementada | `referrals/referrals.service.ts:45-58` | P1 | |

## Planos e pagamentos ([SUBSCRIPTIONS_AND_PAYMENTS.md](SUBSCRIPTIONS_AND_PAYMENTS.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-PAY-001 | Assinatura válida | implementada | `shared/plan-access/plan-access.service.ts:10-20` | P0 | |
| BR-PAY-002 | Primeira assinatura no cadastro (FREE, ou o teste grátis da BR-PAY-022) | implementada | `shared/plan-access/plan-access.service.ts` (`assignFreePlan`) | P1 | |
| BR-PAY-003 | Checkout com usuário e preço do servidor | implementada | `payments/application/payments.service.ts` | P0 | |
| BR-PAY-004 | Webhook só com assinatura válida | implementada | `payments/infrastructure/mercadopago-signature.ts` | P0 | |
| BR-PAY-005 | Webhook idempotente sem perder aprovação | implementada | `payments/application/payments.service.ts` (`processEvent`) | P0 | |
| BR-PAY-006 | Cota de publicações | contraditória | `shared/plan-access/plan-access.service.ts:172-198` | P0 | sim |
| BR-PAY-007 | Período da assinatura | implementada | `payments/domain/payment-rules.ts` (`renewalPeriod`) | P1 | |
| BR-PAY-008 | Valor e moeda pagos conferem com o plano | implementada | `payments/application/payments.service.ts` (`applyConfirmed`) | P0 | |
| BR-PAY-009 | Webhook do Mercado Pago | implementada | `payments/application/payments.service.ts` | P1 | |
| BR-PAY-010 | Moeda (só BRL) | implementada | `payments/presentation/dto/create-checkout.dto.ts` | P0 | |
| BR-PAY-011 | Vencimento volta ao FREE | implementada | `shared/plan-access/plan-access.service.ts` (`expireOverdueSubscriptions`); job `expire-subscriptions` a cada 5 min, com ou sem Mercado Pago | P1 | |
| BR-PAY-012 | Estorno e chargeback | implementada | `payments/application/payments.service.ts` (`applyReversed`) | P1 | |
| BR-PAY-013 | Pagamento sem plano correspondente | implementada | `payments/application/payments.service.ts` (`applyEvent`) | P1 | |
| BR-PAY-014 | Gate de automação | implementada | `automation/guards/plan-feature.guard.ts:13-19` | P0 | |
| BR-PAY-015 | Acesso à API por plano | parcial | `api-keys/guards/api-key.guard.ts:75` | P1 | sim |
| BR-PAY-016 | Catálogo público de planos | implementada | `payments/presentation/payments.controller.ts` | P3 | |
| BR-PAY-017 | Membros de equipe | ausente | `prisma/schema.prisma:326-345` | P3 | |
| BR-PAY-018 | Valor monetário exato | parcial | `prisma/schema.prisma:351-366` | P2 | |
| BR-PAY-019 | Upgrade, downgrade e cancelamento | parcial | — | P2 | Cancelar e reativar implementados; troca de plano ainda não |
| BR-PAY-020 | Risco por IP no pagamento | ausente | `auth/examples/ip-validation-usage.example.ts` | P3 | |
| BR-PAY-021 | Compra do pacote de posts extras (Mercado Pago, pagamento único) | parcial (preço do pacote de 1 mês pendente do dono) | `payments/application/payments.service.ts` (`createPublicationPackCheckout`, `confirmPack`, `applyPackReversed`); `payments/domain/publication-pack-offer.ts` | P1 | sim |
| BR-PAY-022 | Teste grátis do Profissional no cadastro | implementada (prazo provisório: 7 dias, pedido do time em 2026-12-19; confirmar com o dono) | `shared/plan-access/plan-access.service.ts` (`assignFreePlan`, `signupTrial`); env `SIGNUP_TRIAL_DAYS` | P1 | |
| BR-PAY-023 | Funil de vendas (contadores anônimos) | implementada | `payments/application/sales-funnel.service.ts` | P3 | |

## Métricas ([ANALYTICS.md](ANALYTICS.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-ANLT-001 | Clique não é venda | implementada | `analytics/analytics.service.ts:456-461` | P0 | |
| BR-ANLT-002 | Métricas só do próprio usuário | implementada | `analytics/public-analytics.controller.ts:24-42` | P0 | |
| BR-ANLT-003 | Bot não conta | implementada | `analytics/analytics.service.ts:90-362` | P1 | |
| BR-ANLT-004 | Painel geral | implementada | `analytics/analytics.service.ts:90-115` | P2 | |
| BR-ANLT-005 | Cliques por loja | implementada | `analytics/analytics.service.ts:117-152` | P2 | |
| BR-ANLT-006 | Top produtos | implementada | `analytics/analytics.service.ts:154-192` | P2 | |
| BR-ANLT-007 | Cliques por cupom | implementada | `analytics/analytics.service.ts:195-218` | P2 | |
| BR-ANLT-008 | Métricas de campanha | contraditória | `analytics/analytics.service.ts:405-455` | P1 | sim |
| BR-ANLT-009 | Métricas por canal e período | ausente | `prisma/schema.prisma:290-309` | P2 | |
| BR-ANLT-010 | Conversões e vendas por API oficial | ausente | — | P2 | |
| BR-ANLT-011 | Painel admin | implementada | `analytics/analytics.controller.ts:14-19` | P3 | |
| BR-ANLT-012 | Linha do tempo de atividade | implementada | `activity/activity.service.ts:10-60` | P3 | |
| BR-ANLT-013 | Tabelas de análise derivadas (rollup e correlação) | implementada | `analytics/analytics-rollup.service.ts`, `analytics/channel-performance.service.ts` | P2 | |
| BR-ANLT-014 | Análise por bot pronto (envios, cliques, cliques por envio, top produtos) | implementada | `analytics/bot-analytics.service.ts` | P2 | |

## Segurança e conformidade ([SECURITY_AND_COMPLIANCE.md](SECURITY_AND_COMPLIANCE.md))

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-SEC-001 | Só API oficial, limite declarado | parcial | ver MARKETPLACES e SOCIAL_CHANNELS | P0 | |
| BR-SEC-002 | Sem spam nem fraude | parcial | ver BR-CAMP-014, BR-PUB-002, BR-PUB-009 | P0 | |
| BR-SEC-003 | Não prometer resultado | parcial | `content/content-template-presets.ts:34,39` | P0 | |
| BR-SEC-004 | Aviso "link de afiliado" | parcial | `campaigns/campaigns.service.ts:253-256` | P1 | |
| BR-SEC-005 | Concorrente só como inspiração | ausente | — (só processo) | P1 | |
| BR-SEC-006 | Retenção de dados pessoais | parcial | `data-retention/data-retention.service.ts:6-30` | P1 | sim |
| BR-SEC-007 | Exportação e exclusão (LGPD) | ausente | — | P1 | sim |
| BR-SEC-008 | Aceite de termos e privacidade | ausente | `legal/legal.service.ts:41-100` | P1 | |
| BR-SEC-009 | Credenciais de terceiros cifradas | parcial | `shared/crypto/credential-crypto.service.ts:5-49` | P0 | |
| BR-SEC-010 | Segredos comparados em tempo constante | implementada | `shared/crypto/timing-safe-equal.ts:16-20` | P0 | |
| BR-SEC-011 | Configuração validada no boot | parcial | `config/env.schema.ts:4-6,69` | P1 | |
| BR-SEC-012 | Proteção HTTP | implementada | `main.ts:34-75` | P1 | |
| BR-SEC-013 | CSRF | contraditória | `auth/auth.controller.ts:277-284` | P2 | |
| BR-SEC-014 | Inscrição na página de status | implementada | `health/status-subscription.service.ts:8-156` | P3 | |
| BR-SEC-015 | Erro previsível não vira 500 | ausente | — | P1 | |
| BR-SEC-016 | Timeout em toda chamada externa | ausente | `automation/publishers/publisher-errors.ts:40-46` | P1 | |
| BR-SEC-017 | Monitoramento de IP e risco | ausente | `prisma/schema.prisma:836-907` | P3 | |
| BR-SEC-018 | Análise de usabilidade (Clarity) só com consentimento | implementada | `components/analytics/clarity-analytics.tsx` | P1 | |
| BR-SEC-019 | Google Analytics só com consentimento, sem dado pessoal | implementada | `lib/ga.ts` | P1 | |

## Candidatas a OpenSpec

Regras cujo comportamento precisa mudar. Não há proposta criada aqui; quando já existe uma change em
`openspec/changes/`, ela é citada (todas conferidas: nenhuma implementada no código).

| Regra | Por quê | Change existente |
|---|---|---|
| BR-PAY-011 | Plano vencido não volta ao FREE e bloqueia tudo | — (#93) |
| BR-PAY-006 | Cota conta rascunho e não é atômica, ao contrário do doc | — (#63) |
| BR-PAY-015 | API continua liberada após vencimento da assinatura | `harden-api-keys-and-pii-retention` (#75) |
| BR-AUTH-010 | Login social entra em conta existente sem e-mail verificado | `fix-oauth-account-takeover` |
| BR-AUTH-009 | `setup` sem reautenticação com o 2FA desligado; replay de código TOTP | `harden-two-factor` |
| BR-AUTH-003, BR-AUTH-004, BR-AUTH-006, BR-AUTH-012 | Cadastro sem verificação, 409 enumerável, senha 6, e-mail sem normalizar, sem bloqueio por conta | `harden-auth-input-policy` (#76) |
| BR-USER-003 | Respostas expõem credencial cifrada e links de outros usuários | `fix-cross-user-data-exposure` |
| BR-USER-005 | Sem teto de chaves, `expiresAt` passado aceito | `harden-api-keys-and-pii-retention` |
| BR-LINK-006 | API pública devolve link monetizado de outro usuário | `fix-cross-user-data-exposure` (incluir) |
| BR-LINK-001 | Cota de links sem atomicidade, sem usuário ativo, `productId` não validado | — |
| BR-MKT-002 | Shopee e Rakuten creditam a conta da plataforma | — (decisão comercial antes) |
| BR-MKT-006, BR-MKT-007 | Prévia sem plano, cota e timeout gasta credenciais da plataforma | — (#79, #209, #59) |
| BR-CHAN-001 | Vínculo do Telegram sequestrável por força bruta do código | `fix-telegram-link-binding` |
| BR-CHAN-003 | SSRF por webhook do Discord, Postiz e imagem do Weibo | `block-ssrf-in-channel-integrations` |
| BR-CHAN-002 | Dois módulos de conexão com regras diferentes; um sem plano | `block-ssrf-in-channel-integrations` (parte) |
| BR-CHAN-006, BR-CAMP-021 | Excluir conexão ou template apaga histórico e campanhas; post sem alvo vira SENT | — (#70) |
| BR-PUB-002 | Aprovação dupla, job duplicado e `run-once` duplo publicam duas vezes | — (#58, #67) |
| BR-PUB-003 | ~~Composer publica sem plano com automação~~ RESOLVIDO em 2026-11-16 (decisão do dono: bot só com pagamento; `assertCanPublish` exige automação) | — |
| BR-PUB-009 | Limites de ritmo por plano ainda sem valor (nulos): intervalo cai no padrão do ambiente e não há teto diário | — (#478) |
| BR-CAMP-015 | Campanha publica oferta sem link de afiliado | — (#125) |
| BR-CAMP-014 | Mesmo produto publicado a cada tick | — (#125) |
| BR-CAMP-020 | `run-once` com `jobId` nulo escapa da unique | — (#67) |
| BR-CAMP-009 | Gate de modo contradiz a spec aprovada | `adopt-reference-product-structure` |
| BR-CAMP-010 | Campanha não pausa quando o plano vence ou a conexão cai | — (#69) |
| BR-CONT-001 | Saída da IA sem validação (o "de/por" invertido e os presets com afirmação sem dado já foram corrigidos) | — |
| BR-ANLT-008 | Cliques de campanha contados em dobro; `ctr` não é CTR | — (#106) |
| BR-SEC-006, BR-SEC-007 | Logs com IP sem prazo; sem exportação/exclusão LGPD | `harden-api-keys-and-pii-retention` (parte), #78 |

## Documentado, não implementado (resumo)

- `fix-oauth-account-takeover`, `harden-two-factor`, `harden-auth-input-policy`,
  `enforce-account-deactivation`, `harden-api-keys-and-pii-retention`, `fix-cross-user-data-exposure`,
  `fix-telegram-link-binding`, `add-email-login-otp`, `adicionar-temu-awin`, `add-home-featured-offers`,
  `add-marketplace-provider-contract-tests`, `polish-products-affiliate-links`: sem código.
- `block-ssrf-in-channel-integrations`, `limitar-ia-conteudo`, `add-channel-analytics-and-plan-channels`: parciais.
- `IP_SECURITY_IMPLEMENTATION.md` (fases 2+), trechos de `SECURITY.md` (CSRF, refresh token, senha 8) e de
  `TELEGRAM_DISCORD_SETUP.md` (testar conexão, campanha multicanal com horário).
- Doc anterior (`origin/docs/sil-business-rules:docs/BUSINESS_RULES.md`): "cota atômica sem rascunho", "aviso em
  todo post", "Discord valida URL", tabela de canais publicando.

## Implementado, não documentado (resumo)

Shopee/Rakuten com conta da plataforma; Awin (outras) aceita qualquer URL; cotas de links (10/100/ilimitado) e de IA;
IP do clique em claro por 90 dias; regex de bot inclui pré-visualização de WhatsApp/Telegram; pesos da pontuação de
oferta; feed público SAAS_FEED; resposta do bot do Telegram em grupos; rehash bcrypt → Argon2id; alerta de novo
dispositivo; papel lido do banco; sessões revogadas na troca de papel; checkout do Mercado Pago (BR-PAY).

## Changes implementadas com tarefas desmarcadas

`add-stripe-payment-provider` (0/18), `plans-expose-feature-flags` (4/10), `harden-public-endpoint-abuse` (3.1),
`make-sales-post-dispatch-retry-safe`, `fix-session-token-uniqueness`, `dashboard-completo`,
`remove-fictional-automation-tabs`. Vale marcar e arquivar.

## Monitor de ofertas ([OFFER_MONITOR.md](OFFER_MONITOR.md))

Regras da change `add-offer-monitor` (2026-11-18), **fora da contagem do resumo acima** (levantamento de 2026-11-06).

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-MON-001 | Intervalo nunca abaixo do piso anti-banimento | implementada | `offer-monitor/domain/monitor-policy.ts` | P0 | |
| BR-MON-002 | No máximo uma publicação por ciclo | implementada | `offer-monitor/application/monitor-tick.service.ts` | P0 | |
| BR-MON-003 | Janela do usuário cortada pelo silêncio noturno | implementada | `offer-monitor/domain/monitor-policy.ts` | P0 | |
| BR-MON-004 | Dedupe da oferta por URL normalizada | implementada | `offer-monitor/domain/offer-identity.ts` | P1 | |
| BR-MON-005 | Fila curta com validade | implementada | `offer-monitor/domain/offer-queue.ts` | P1 | |
| BR-MON-006 | Monitor só lê listagem; página de produto só na pré-visualização do link colado, em domínio permitido; para ao primeiro bloqueio | implementada | `shared/http/polite-fetch.ts`, `marketplace/product-page-scanner.service.ts` | P0 | |
| BR-MON-007 | Dados do produto só pela API oficial | implementada | `offer-monitor/infrastructure/provider-offer-facts.gateway.ts` | P0 | |
| BR-MON-008 | Nada de terceiros é guardado | implementada | `offer-monitor/infrastructure/baileys-group-message.source.ts` | P0 | |
| BR-MON-009 | Leitura de grupos por Baileys só com opt-in, só de grupo com monitor ativo, deduplicada | parcial | `offer-monitor/application/group-message-intake.service.ts`, `offer-monitor/application/group-listening.service.ts`, `offer-monitor/infrastructure/baileys-group-message.source.ts` | P0 | |
| BR-MON-010 | Disjuntor de falhas seguidas | implementada | `offer-monitor/domain/monitor-health.ts` | P1 | |
| BR-MON-011 | Bloqueio temporário por abuso dos limites | implementada | `offer-monitor/application/abuse-guard.service.ts` | P1 | |
| BR-MON-012 | Plano (0 = não inclui) e escopo do dono | implementada | `offer-monitor/application/monitor-management.service.ts` | P0 | |
| BR-MON-013 | Origem diferente do destino; aceite de risco por monitor e termo da Z-API para ler grupo | implementada | `offer-monitor/application/monitor-management.service.ts` | P0 | |
| BR-MON-014 | Comissão do link é do usuário (herda BR-MKT-002) | contraditória | `affiliate-links/affiliate-links.service.ts` | P0 | sim |

## Painel admin ([ADMIN_OPERATIONS.md](ADMIN_OPERATIONS.md))

Regras da change `add-admin-operations-panel` (2026-12-09), **fora da contagem do resumo acima**. Definições a confirmar pelo dono.

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-ADM-001 | Definição das métricas de clientes (cancelados e conversão indisponíveis) | contraditória | `admin-customers.service.ts:75-172` | P1 | sim |
| BR-ADM-002 | Métricas de clientes só ADMIN, auditadas, lista até 50 | contraditória | `admin-customers.controller.ts:18-43` | P0 | sim |
| BR-ADM-003 | Análise de um cliente (só contagens, ADMIN, auditada) | implementada | `admin-customers.service.ts` (`analyze`) | P1 | |

## Chatbot ([CHATBOT.md](CHATBOT.md))

Regras da change `add-chatbot-contract` (2026-12-11), **fora da contagem do resumo acima** (levantamento de 2026-11-06).

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-CHAT-001 | Forma da mensagem e limite técnico de tamanho | parcial | `packages/backend/src/modules/chatbot/contract/chat-message.schema.ts`, `chat-limits.ts` | P3 | sim |
| BR-CHAT-002 | Allowlist de ferramentas com schema estrito | implementada | `packages/backend/src/modules/chatbot/contract/chat-tools.ts`, `packages/backend/src/modules/chatbot/tools/tool-registry.ts`, `packages/backend/src/modules/chatbot/agent/chat-agent.ts` | P3 | sim |
| BR-CHAT-003 | `userId` só da sessão | implementada | `packages/backend/src/modules/chatbot/contract/chat-tools.ts`, `packages/backend/src/modules/chatbot/tools/tool-registry.ts`, `packages/backend/src/modules/chatbot/agent/chat-agent.ts` | P3 | sim |
| BR-CHAT-004 | Níveis de efeito; `act` só cria ação pendente | implementada (backend) | `packages/backend/src/modules/chatbot/contract/chat-tools.ts`, `packages/backend/src/modules/chatbot/agent/chat-agent.ts` (confirmação e persistência: #886) | P3 | sim |
| BR-CHAT-005 | Funil derivado de dado existente | parcial | `packages/backend/src/modules/chatbot/contract/funnel-stage.ts` | P3 | sim |
| BR-CHAT-006 | Eventos de stream fechados; erro sem stack | parcial | `packages/backend/src/modules/chatbot/contract/chat-stream-event.schema.ts`, `packages/backend/src/modules/chatbot/agent/chat-agent.ts` (transporte SSE: #855) | P3 | sim |
| BR-CHAT-007 | Sem promessa de venda ou comissão (herda BR-CONT-001) | parcial | `packages/backend/src/modules/chatbot/contract/chat-message.schema.ts`, `packages/backend/src/modules/chatbot/agent/chat-system-prompt.ts`, `packages/backend/src/modules/chatbot/agent/chat-text.ts` | P3 | sim |
| BR-CHAT-008 | Cota mensal de chat por plano, renova dia 1 (valores no seed) | implementada (ligada ao `ChatbotQuotaGuard.charge`) | `packages/backend/src/modules/shared/plan-access/plan-access.service.ts:828` (`assertCanChatThisMonth`), `:842` (`reserveChatMessage`); teste `plan-access.service.spec.ts` | P3 | sim |
| BR-CHAT-009 | Tetos técnicos do agente por execução; env só baixa; no máx. 3 chamadas a ferramentas externas por execução (constante, sem env) | implementada | `packages/backend/src/modules/chatbot/contract/chat-limits.ts`, `packages/backend/src/modules/chatbot/agent/chat-run-limits.ts`, `packages/backend/src/config/env.schema.ts` | P3 | sim |
| BR-CHAT-010 | Histórico no servidor, 404 em conversa alheia | implementada (backend; e2e pendente de execução real) | `openspec/changes/add-chatbot-conversation-streaming/` | P3 | |
| BR-CHAT-011 | Cota técnica por usuário que falha fechada; trava por conversa | implementada (backend; e2e pendente de execução real) | `openspec/changes/add-chatbot-conversation-streaming/` | P3 | |
| BR-CHAT-012 | Retenção de conversas e exclusão | implementada (backend; e2e pendente de execução real) | `openspec/changes/add-chatbot-conversation-streaming/` | P3 | |
| BR-CHAT-013 | Flag `CHATBOT_ENABLED` e logs sem conteúdo | implementada (backend; e2e pendente de execução real) | `openspec/changes/add-chatbot-conversation-streaming/` | P3 | |
| BR-CHAT-014 | Pesquisa de produto oficial e tendências só do usuário | implementada (backend; e2e e eval #904 pendentes) | `openspec/changes/add-chatbot-research-tools/` | P3 | |
| BR-CHAT-015 | Resultado externo é dado; resposta com fonte do servidor | implementada (backend; e2e e eval #904 pendentes) | `openspec/changes/add-chatbot-research-tools/` | P3 | |
| BR-CHAT-016 | Ação pendente, confirmação idempotente e TTL | implementada (backend) | `openspec/changes/add-chatbot-actions/` | P3 | |
| BR-CHAT-017 | Desfazer ação antes do despacho | implementada (backend) | `openspec/changes/add-chatbot-actions/` | P3 | |
| BR-CHAT-018 | Tetos técnicos de ações por usuário | implementada (backend) | `openspec/changes/add-chatbot-actions/` | P3 | |
| BR-CHAT-020 | Funis por nicho tipados, texto "Exemplo" sem número nem promessa | implementada (biblioteca) | `modules/chatbot/funnels/` | P3 | |
| BR-CHAT-021 | Teste único (removido): sem assinatura vale o plano FREE e a cota de BR-CHAT-008 | removida (substituída por BR-CHAT-008) | `modules/chatbot/quota/chatbot-quota.guard.ts` | P3 | |
| BR-CHAT-022 | Oferta pós-teste (removida): cota esgotada é 403 `CHAT_MONTHLY_QUOTA`; `GET /chatbot/state` traz cota e link de planos | removida (substituída por BR-CHAT-008) | `modules/chatbot/chatbot.controller.ts` | P3 | |

## Canvas ([CANVAS.md](CANVAS.md))

Regras da change `add-canvas-backend` (2026-12-11), **fora da contagem do resumo acima**. Todas planejadas (a issue que entrega vai no nome); 001-004, 006 e 007 viram implementadas ao fim da #862.

| ID | Nome | Status | Evidência | Prior. | OS |
|---|---|---|---|---|---|
| BR-CANV-001 | Formatos fechados; largura e altura vêm do formato (#862) | implementada | `canvas/dto/canvas-document.dto.ts` | P0 | sim |
| BR-CANV-002 | Tipos de camada e até 30 camadas (#862) | implementada | `canvas/canvas.constants.ts` | P0 | sim |
| BR-CANV-003 | Documento até 256 KB (#862) | implementada | `canvas/canvas.constants.ts` | P0 | sim |
| BR-CANV-004 | Imagem e logo só por `uploadId` do usuário (#862/#866) | implementada | `canvas/dto/canvas-layer.dto.ts`, `canvas/canvas-uploads.service.ts` | P0 | sim |
| BR-CANV-005 | Variáveis do modelo só com dado real do produto (#874) | implementada | `canvas/utils/resolve-template-variables.ts` | P0 | |
| BR-CANV-006 | `aiGenerated` obrigatório; servidor força true na IA (#862/#870) | implementada | `canvas/dto/canvas-layer.dto.ts` | P1 | sim |
| BR-CANV-007 | Propriedade desconhecida recusada (#862) | implementada | `canvas/dto/canvas-document.dto.ts` | P0 | sim |
| BR-CANV-008 | Saída da IA pelo mesmo DTO; sem image/logo (#870) | implementada | `canvas/canvas-ai.service.ts` | P0 | |
| BR-CANV-009 | Arte e modelo são do usuário (404) (#864) | implementada | `canvas/canvas-designs.service.ts` | P0 | |
| BR-CANV-010 | Upload: tipo real, 10 MB, 4096x4096, direitos, URL assinada, teto de 200 por usuário (#866) | implementada | `canvas/canvas-uploads.service.ts` | P0 | |
| BR-CANV-011 | Limite de artes por plano (#864); valores no seed confirmados pelo dono em 2026-12-14 | implementada | `packages/backend/src/modules/shared/plan-access/plan-access.service.ts:746` (`assertCanCreateCanvasDesign`) | P1 | |
| BR-CANV-012 | Sugestão de IA do canvas com cota própria (decisão do dono, 2026-12-14) (#870) | implementada | `packages/backend/src/modules/shared/plan-access/plan-access.service.ts:850` (`reserveCanvasAiSuggestion`) e `canvas/canvas-ai.service.ts` | P1 | |
| BR-CANV-013 | Exportação PNG em fila (#872) | implementada | `canvas/canvas-exports.service.ts`, `canvas/napi-canvas-renderer.ts` | P1 | PNG órfão e exclusão repetida no #1054 |
| BR-CANV-014 | Modelos são cópias do usuário (404), teto de 100 por usuário (#874) | implementada | `canvas/canvas-templates.service.ts` | P1 | |
| BR-CANV-020 | Cartão de oferta só com dados oficiais; URL assinada, sem arquivo guardado (#177) | implementada | `canvas/offer-card.service.ts` | P1 | Sem cota por plano: decisão do dono |
| BR-CHAT-016 | Ação pendente, confirmação idempotente e TTL | implementada (backend) | `openspec/changes/add-chatbot-actions/` | P3 | |
| BR-CHAT-017 | Desfazer ação antes do despacho | implementada (backend) | `openspec/changes/add-chatbot-actions/` | P3 | |
| BR-CHAT-018 | Tetos técnicos de ações por usuário | implementada (backend) | `openspec/changes/add-chatbot-actions/` | P3 | |
| BR-CHAT-020 | Funis por nicho tipados, texto "Exemplo" sem número nem promessa | implementada (biblioteca) | `modules/chatbot/funnels/` | P3 | |
| BR-CHAT-021 | Teste único (removido): sem assinatura vale o plano FREE e a cota de BR-CHAT-008 | removida (substituída por BR-CHAT-008) | `modules/chatbot/quota/chatbot-quota.guard.ts` | P3 | |
| BR-CHAT-022 | Oferta pós-teste (removida): cota esgotada é 403 `CHAT_MONTHLY_QUOTA`; `GET /chatbot/state` traz cota e link de planos | removida (substituída por BR-CHAT-008) | `modules/chatbot/chatbot.controller.ts` | P3 | |
