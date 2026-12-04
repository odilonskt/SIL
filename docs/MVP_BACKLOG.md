# Backlog por versão (SIL)

Gerado a partir das 263 issues abertas em 2026-11-06. Regra de corte em [BUSINESS_RULES.md](BUSINESS_RULES.md):
**v1** fecha as 3 dores do Canvas (trabalho manual, divulgação inconsistente, falta de controle) com segurança e
cobrança mínimas; o resto espera. Triagem feita pelo título; ao abrir uma issue, leia o corpo antes de especificar.

Labels no GitHub: versão (`v1`, `v1.1`, `v2`, `v3`) + `mvp` só em v1 + tipo (`bug`, `enhancement` = feature, `fix` =
segurança/hardening/dívida técnica). Labels `ai-task` e de área não foram alteradas.

| Versão | Issues | bug | feature | fix |
|---|---|---|---|---|
| v1 | 71 | 31 | 35 | 5 |
| v1.1 | 100 | 13 | 72 | 15 |
| v2 | 72 | 0 | 72 | 0 |
| v3 | 18 | 0 | 18 | 0 |
| tracker | 2 | 0 | 2 | 0 |

## v1 — Lançamento (MVP, label `mvp`)

- #13 `bug` [ai-task] add-specs-for-untested-modules
- #21 `bug` [security] rotate-leaked-env-secrets
- #22 `bug` [security] fix-dependency-vulnerabilities
- #25 `bug` [security] fix-client-ip-trust-proxy
- #26 `bug` [security] harden-compose-network-exposure
- #28 `bug` [security] block-ssrf-in-channel-integrations
- #29 `bug` [security] fix-telegram-link-binding
- #31 `fix` [security] harden-containers-and-nginx
- #33 `bug` [security] fix-payment-webhook-idempotency
- #34 `bug` [security] harden-credential-crypto-and-config
- #35 `bug` [security] fix-cross-user-data-exposure
- #37 `bug` [security] harden-public-endpoint-abuse
- #52 `bug` [devops] docker: imagem de producao do frontend ignora NEXT_PUBLIC_API_URL
- #53 `feature` [devops] prod-data: uploads sem volume e sem backup/restore do Postgres
- #54 `bug` [devops] deploy: prod.sh migra depois do up, com sleep fixo, e engole falha da migracao
- #55 `feature` [devops] ci: backend-deploy.yml so builda a imagem, sem deploy nem rollback
- #56 `bug` [devops] versoes: Postgres 15 em prod/CI, 16 em dev; CI valida schema com db push
- #58 `bug` [backend] automation: tornar o envio seguro para retry (publishers, dispatch, dedupe)
- #59 `feature` [backend] http: timeout em todas as chamadas externas
- #61 `bug` [backend] analytics: cliques contados em duplicidade e consulta sem limite
- #63 `bug` [backend] planos: quota de publicações atômica e sem contar rascunho
- #67 `bug` [backend] automation: aprovar, rejeitar e despachar sem claim atômico (duplo envio por concorrência)
- #68 `feature` [backend] automation: sem intervalo mínimo por canal em post manual e run-once (inundação de canal)
- #69 `bug` [backend] campaigns: scheduler não reconcilia ao subir e não pausa campanha que não pode mais rodar
- #70 `bug` [backend] automation: remover conexão apaga histórico e campanhas em cascata; post sem alvos vira SENT
- #72 `bug` [backend] automation: texto escapado como HTML em todos os canais; Discord sem allowed_mentions
- #74 `feature` [backend] automation: falha final de job silenciosa e sem auditoria de credencial e aprovação
- #75 `fix` [security] api-keys: chave de API continua válida depois que a assinatura vence
- #76 `fix` [security] auth: cadastro sem verificação de e-mail e e-mail sem normalizar a caixa
- #79 `fix` [security] marketplace: POST /marketplace/preview consome credenciais da plataforma sem plano nem cota
- #80 `fix` [security] webhook Telegram: segredo sem força mínima e tentativas inválidas sem limite
- #84 `feature` [devops] redis: política de memória e persistência explícitas para as filas BullMQ
- #86 `bug` [qa] api: erros previsíveis do Prisma (P2002/P2003/P2025) viram 500
- #89 `bug` [qa] analytics: top-products ranqueia por link, não por produto
- #90 `bug` [qa] mail: falha de SMTP derruba a requisição depois de gravar e aborta envios em massa
- #91 `bug` [qa] api-keys: guard ignora o vencimento da assinatura (expiresAt)
- #92 `bug` [qa] payments: pagamento aprovado sem plano correspondente é descartado em silêncio
- #93 `bug` [qa] payments: assinatura vencida nunca volta ao plano FREE nem muda de status
- #97 `feature` [backend] automation: validar URL do webhook de Discord e exigir confirmação no corpo das respostas 2xx dos publishers
- #99 `feature` [backend] ia: assistente de copy com IA no fluxo de automação (por canal e idioma, com cota e validação)
- #100 `feature` [backend] payments: (decisão) provedores de pagamento para público global, preços e regras de cobrança
- #101 `feature` [backend] payments: modelo de assinatura recorrente e ciclo de cobrança
- #105 `feature` [backend] payments: webhooks com registro de eventos, proteção contra replay e reconciliação
- #106 `feature` [backend] analytics: atribuição de cliques por post, campanha e canal
- #121 `feature` [backend] workflow (decisão): evoluir Campaign para workflow ou criar modelo novo Workflow/WorkflowRun
- #125 `bug` [backend] workflow: seleção elegível, não repetir produto e não publicar sem link
- #130 `bug` [frontend] bug: Landing mostra números e depoimentos que não vêm de dados reais
- #135 `bug` [frontend] workflow: remover números e eventos fictícios das abas Dashboard e Timeline de /automations
- #147 `bug` [frontend] rodapé: links para páginas inexistentes e redes/e-mail de exemplo
- #149 `feature` [frontend] preços: página pública de planos com CTA do plano gratuito
- #159 `feature` [frontend] ui: Termos e Privacidade conforme o design
- #161 `feature` [backend] email: (decisão) provedor, domínio, remetentes, consentimento e planos com e-mail em massa
- #163 `feature` [devops] email: SPF, DKIM e DMARC, subdomínios de envio e captura de e-mail em dev/CI
- #164 `feature` [backend] email: camada única de envio (provedor com API, fila BullMQ, retry, idempotência e logs sem dado pessoal)
- #174 `feature` [backend] composer rápido: colar link, anúncio pronto e publicar ou agendar em listas de canais
- #175 `feature` [frontend] composer rápido: tela única para colar link, prévia por canal e publicar ou agendar
- #176 `feature` [backend] whatsapp: limite da API oficial para grupos e modo assistido (mensagem pronta e wa.me)
- #194 `feature` [backend] templates: variáveis validadas, assinatura por canal e prévia antes de salvar
- #196 `feature` [backend] afiliações: campos por marketplace, estado da conexão e teste de conexão
- #197 `feature` [frontend] afiliações: hub Minhas afiliações com cartões por loja, status e passo a passo
- #206 `feature` [backend] composer: listas de canais (modelo, CRUD, escopo e teto por plano)
- #207 `feature` [backend] composer: compose em rascunho (detectar loja, gerar link e montar texto com dado oficial)
- #208 `feature` [backend] composer: publicar e agendar com dedupe, cadência, quota e idempotência
- #209 `feature` [backend] marketplace/preview: exigir plano e cota, com cache e timeout
- #224 `feature` [backend] erros: filtro global de exceções (Prisma e erros de domínio hoje viram 500)
- #226 `feature` [frontend] erros: fronteiras de rota error, global-error, not-found e loading (nenhuma existe)
- #275 `feature` [ai-task] limitar-ia-conteudo
- #284 `feature` [backend] payments: webhook grava WebhookEvent para status não approved e a notificação approved seguinte cai em duplicado
- #306 `feature` [ai-task] plans-expose-feature-flags
- #346 `feature` [ai-task] validar-templates-de-conteudo
- #362 `feature` [devops] criar ambiente de homologação (staging) a partir de develop

## v1.1 — Logo após o lançamento

- #8 `feature` [ai-task] enforce-ci-quality-gates
- #9 `feature` [ai-task] align-branching-with-main
- #10 `feature` [ai-task] consolidate-make-targets
- #11 `feature` [ai-task] remove-dead-auth-example
- #12 `feature` [ai-task] add-marketplace-provider-contract-tests
- #14 `feature` [ai-task] split-auth-service
- #15 `feature` [ai-task] rename-misplaced-frontend-components
- #17 `feature` [ai-task] clarify-design-system-boundary
- #18 `feature` [ai-task] trim-and-index-docs
- #19 `feature` [ai-task] enforce-module-boundaries
- #24 `bug` [security] harden-two-factor
- #27 `fix` [security] enable-github-repo-protections
- #30 `bug` [security] enforce-account-deactivation
- #32 `fix` [security] add-secret-leak-prevention
- #36 `bug` [security] fix-feedback-integrity
- #38 `fix` [security] harden-github-actions
- #39 `fix` [security] harden-frontend-headers-and-csp
- #40 `bug` [security] harden-auth-input-policy
- #41 `fix` [security] harden-api-keys-and-pii-retention
- #42 `fix` [security] lock-agent-supply-chain
- #43 `fix` [security] harden-mcp-server
- #47 `feature` [ai-task] redesign-site-shadcn-style: fase 2 - base visual (tokens e ui/)
- #48 `feature` [ai-task] redesign-site-shadcn-style: fase 3 - marca e logo (bloqueada pelo arquivo da logo)
- #49 `feature` [ai-task] redesign-site-shadcn-style: fase 4 - Landing, autenticação e shell
- #50 `feature` [ai-task] redesign-site-shadcn-style: fase 5 - dashboard e módulos autenticados
- #51 `feature` [ai-task] redesign-site-shadcn-style: fase 6 - conteúdo público, admin/staff e verificação
- #57 `feature` [devops] ci: workflows sem concurrency, sem timeout e sem cache de dependencias
- #60 `feature` [backend] automation: shutdown gracioso e recuperação de posts órfãos
- #62 `feature` [backend] listas: paginação, validação de status e índice em SalesPost
- #64 `feature` [devops] logs: serviços do compose sem rotação de logs do Docker
- #65 `feature` [backend] config: JWT_EXPIRATION, LOG_LEVEL e PORT documentadas mas ignoradas pelo código
- #71 `feature` [backend] automation: DTOs de post e conexão sem limites e fan-out sem teto
- #73 `bug` [backend] automation: TikTok Shop com callback frágil, token sem refresh e sem testes
- #77 `fix` [security] auditoria: trilha incompleta e sem IP em ações administrativas e de segurança
- #78 `fix` [security] privacidade: sem exclusão nem exportação de dados do titular (LGPD)
- #81 `fix` [security] dto: textos livres públicos sem MaxLength e sugestão de produto sem teto por usuário
- #82 `fix` [security] avatar: estáticos servidos antes do helmet, sem nosniff, e imagem não reprocessada
- #83 `fix` [security] sessão e config: Session nunca expira no banco, sem teto por usuário; NODE_ENV falha aberto
- #85 `bug` [qa] products: DELETE /products/:id responde 500 em produto com visualização, feedback ou campanha
- #87 `bug` [qa] feedback: rating fracionário passa no DTO e vira 500
- #88 `bug` [qa] activity: page/limit inválidos viram 500 (NaN no skip)
- #94 `feature` [qa] tests: affiliate-links, marketplace-tags, telegram-bot, discord-bot, ai-content e 2FA sem spec
- #95 `fix` [security] auth: forgot-password vaza se o e-mail existe pelo tempo de resposta
- #96 `fix` [security] status: checagem de saúde abre uma conexão Redis por chamada em rotas públicas sem throttle
- #98 `feature` [frontend] ui: adicionar componentes shadcn que faltam (alert-dialog, sonner, scroll-area, collapsible)
- #102 `feature` [backend] payments: troca de plano (upgrade/downgrade com pró-rata) e cancelamento
- #103 `feature` [backend] payments: inadimplência com período de carência, dunning e volta ao FREE
- #104 `feature` [backend] payments: recibos e histórico de cobrança do usuário
- #111 `feature` [backend] admin: visão do usuário, ajuste manual de assinatura e consulta da trilha de auditoria
- #112 `feature` [backend] plano: consumo e limites visíveis, alertas de limite e checklist de onboarding
- #116 `feature` [frontend] ui: tokens de design (cores, tipografia, raio, sombras) conforme o design
- #117 `feature` [frontend] ui: componentes compartilhados e mapa design para componente
- #119 `feature` [frontend] ui: checklist de entrega e revisão de UI (estados, i18n, a11y, RTL)
- #120 `feature` [frontend] ui: catálogo das telas do design (rota, status e variações)
- #122 `feature` [backend] workflow: registrar cada execução (CampaignRun) com resultado por etapa
- #123 `feature` [backend] workflow: API de histórico de execuções por workflow e por canal
- #124 `feature` [backend] workflow: ciclo de vida explícito (transições, motivo de pausa, último erro)
- #126 `feature` [backend] workflow: simulação (dry-run) antes de ativar, sem publicar
- #127 `feature` [backend] workflow: regras de agendamento (janela de horário, dias, término) e filtros por categoria/marketplace
- #128 `feature` [backend] workflow: fila de revisão do modo SEMI_AUTOMATIC (contexto, edição e expiração do rascunho)
- #129 `feature` [backend] workflow: alertas ao usuário quando o workflow para, falha ou precisa de aprovação
- #131 `feature` [backend] workflow: limites de plano para workflows (ativos e cadência mínima)
- #132 `feature` [frontend] ui: Login conforme o design
- #134 `feature` [frontend] ui: Cadastro conforme o design (passos são decisão do dono)
- #136 `feature` [frontend] workflow: lista com estado e motivo, editor passo a passo e prévia antes de ativar
- #137 `feature` [frontend] workflow: linha do tempo de execuções e fila de revisão com edição
- #138 `feature` [frontend] analytics: painel do usuário com período, comparação, quebras e exportação
- #141 `feature` [frontend] desempenho: linha de base de Core Web Vitals e bundle, e correções da landing
- #142 `feature` [frontend] fluidez: camada de dados única, estados de carregamento, atualização otimista e prefetch
- #148 `feature` [frontend] landing: proposta de valor, demonstração interativa e experimento A/B
- #152 `feature` [frontend] ui: Landing conforme o design
- #153 `feature` [frontend] ui: Dashboard (visão geral e menu) conforme o design
- #154 `feature` [frontend] ui: Minha conta conforme o design
- #166 `feature` [backend] email: categorias, preferências e prova de consentimento (transacional x marketing)
- #167 `feature` [backend] email: webhooks do provedor, registro de entrega e supressão automática de bounce e reclamação
- #168 `feature` [backend] email: avisos de segurança (verificação de e-mail, 2FA, chave de API e canais de publicação)
- #169 `feature` [backend] email: suporte (confirmação com id e resumo, resposta e status legíveis, aviso à equipe e decisão sobre responder por e-mail)
- #170 `feature` [backend] email: ponte notificação para e-mail e avisos de limite do plano e de automação parada
- #171 `feature` [backend] email: boas-vindas e sequência curta de onboarding
- #199 `feature` [backend] teste gratuito por créditos de geração com consumo atômico e antiabuso (decisão do dono pendente)
- #221 `fix` [backend] segurança: hierarquia de papéis e isolamento entre tipos de usuário
- #225 `feature` [backend] dinheiro: valores monetários em Float (Payment.amount, Product.price) precisam de representação exata
- #236 `feature` [backend] fila de envios: cancelar, enviar agora e não sugerir de novo
- #237 `feature` [frontend] fila de envios: tela de próximos envios com cancelar e enviar agora
- #240 `feature` [backend] integrações: auditoria das APIs oficiais de marketplaces e canais (levantamento em docs/OFFICIAL_APIS.md)
- #244 `bug` [qa] erros: botao 'tentar novamente' usa reset, que nao busca os dados de novo (Next 16.3.5 oferece retry)
- #245 `feature` [frontend] lint: 80 erros de ESLint já existentes e o CI não barra
- #247 `feature` feat(frontend): endurecer erros e acessibilidade das telas (harden-screen-errors-and-a11y)
- #252 `bug` [qa] marca: apple-icon.png ainda e o tucano
- #265 `feature` [ai-task] landing-conversao-apple
- #272 `feature` [ai-task] dashboard-completo
- #278 `feature` [devops] env: AI_MAX_GENERATIONS_PER_MINUTE sem exemplo nem documentacao
- #279 `bug` [devops] tz: containers sem TZ fixo; startOfCurrentMonth() usa fuso local
- #289 `feature` [frontend] home: seção única de ofertas reais no lugar dos exemplos
- #298 `bug` [qa] home/integrações: card pisca (sobe e desce em loop) com o mouse parado na borda inferior
- #313 `feature` [backend] email: cobrança: pagamento aprovado, recibo, agradecimento, falha, renovação e cancelamento
- #334 `feature` [ai-task] unify-email-sending-layer
- #342 `bug` [qa] payments: currency do checkout Stripe aceita qualquer string de 3 letras, não um código ISO 4217 real
- #347 `feature` [ai-task] gerar-copy-ia-por-canal-e-idioma
- #349 `feature` [ai-task] add-billing-transactional-emails

## v2 — Próximo ciclo de funcionalidades

- #107 `feature` [backend] analytics: conversões e receita estimada por relatórios oficiais das redes (investigar limites)
- #108 `feature` [backend] analytics: séries temporais, comparação de períodos, funil e exportação
- #109 `feature` [backend] analytics admin: MRR, churn, receita, uso por plano e saúde das integrações
- #110 `feature` [backend] suporte: conversa por chamado, atribuição, prioridade, SLA, notas internas e respostas prontas
- #113 `feature` [backend] escala: redirect /r/:id e tabela de cliques para alto volume (cache, escrita em lote, rollup)
- #114 `feature` [backend] escala: concorrência e prioridade de filas, rate limit por plano e pool de conexões
- #118 `feature` [frontend] ui: verificação visual e responsiva com screenshots (Playwright) no QA
- #133 `feature` [backend] workflow: reexecução segura de uma execução com falha (replay por canal)
- #139 `feature` [frontend] admin: painel de negócio (MRR, churn, uso por plano e saúde das integrações)
- #140 `feature` [frontend] suporte: fila de tickets, detalhe com conversa, status e notas internas
- #144 `feature` [frontend] seo: fundação técnica (metadata, sitemap, robots, canonical, Open Graph e Search Console)
- #145 `feature` [frontend] seo: dados estruturados JSON-LD (Organization, SoftwareApplication, FAQ, BlogPosting)
- #151 `feature` [frontend] global (decisão): idiomas do app logado e integrações em destaque por região
- #155 `feature` [frontend] ui: Central de ajuda conforme o design
- #156 `feature` [frontend] ui: Feed público de ofertas conforme o design (decisões do dono pendentes)
- #157 `feature` [frontend] ui: Documentação conforme o design
- #158 `feature` [frontend] ui: Blog conforme o design
- #172 `feature` [backend] email: marketing do próprio SaaS (descadastro de um clique, campanha com consentimento e teto de frequência)
- #173 `feature` [frontend] email: preferências de e-mail, página pública de descadastro e consentimento no cadastro
- #177 `feature` [backend] conteúdo: cartão de oferta (1:1 e 9:16) gerado dos dados oficiais do produto
- #182 `feature` [backend] cupons: ingestão só por APIs oficiais (Awin, Rakuten), validade e fonte; investigar limites por programa
- #183 `feature` [backend] marketplace: Hotmart e Shein (investigar API oficial e implementar só o que ela permitir)
- #184 `feature` [backend] ofertas: histórico de preço próprio, desconto verificado e seleção por desempenho no modo automático
- #186 `feature` [backend] oferta própria: produto, curso ou loja do usuário como fonte de anúncio, com desconto declarado validado
- #187 `feature` [backend] anúncio completo em um clique: pipeline de arte, texto, preço e desconto com revisão e publicação
- #188 `feature` [frontend] anúncio em um clique: rascunho com arte, descrição, preço e desconto, e cadastro de oferta própria
- #189 `feature` [backend] descoberta de ofertas: feed in-app por APIs oficiais dos programas (no lugar de monitor de grupos)
- #191 `feature` [backend] códigos de resgate: dias de teste e desconto, com uso atômico e sem enumeração (decisão do dono pendente)
- #193 `feature` [backend] kit de marca: fundos, logo e cores do afiliado para os cartões de oferta, com upload seguro
- #195 `feature` [backend] assistente de chat com IA: ferramentas de lista fechada, só rascunho e confirmação humana
- #198 `feature` [backend] horário ideal: sugerir e agendar nos horários com mais cliques do próprio canal
- #200 `feature` [backend] geração em lote: até 30 links por vez, com fila, espaçamento obrigatório e resultado por item
- #201 `feature` [backend] telegram: link enviado ao bot vira rascunho de anúncio (sem publicar)
- #202 `feature` [backend] anúncio completo: modelo AdDraft com estado por etapa e idempotência
- #203 `feature` [backend] anúncio completo: orquestração em fila de preço, texto e arte com falha parcial
- #204 `feature` [backend] anúncio completo: política de publicação (revisão por padrão) e consumo atômico de quota
- #205 `feature` [backend] anúncio completo: endpoints de gerar, ler, aprovar e refazer etapa
- #210 `feature` [backend] ofertas: investigação de APIs oficiais de listagem por programa (docs, fonte e data)
- #211 `feature` [backend] ofertas: modelo DiscoveredOffer e job de ingestão com limite de taxa e TTL de cache
- #212 `feature` [backend] ofertas: GET /offers com filtros, palavra-chave por plano e selo de desconto verificado
- #228 `feature` [frontend] vendas: banner de consentimento (padrão negado) e registro da escolha
- #229 `feature` [backend] vendas: guardar client_id do GA4 e consentimento no checkout
- #230 `feature` [backend] vendas: evento purchase no GA4 (Measurement Protocol) a partir do webhook de pagamento
- #231 `feature` [backend] vendas: levar o clickref do clique até a Awin
- #232 `feature` [backend] vendas: sincronizar transações da Awin e casar com o clique (primeira rede da #107)
- #234 `feature` [backend] bio: página pública do afiliado com links de oferta e de grupo com rotação
- #235 `feature` [frontend] bio: editor e página pública do afiliado
- #238 `feature` [frontend] composer rápido: atalho global em todas as páginas autenticadas
- #274 `feature` [ai-task] adicionar-temu-awin
- #276 `feature` [ai-task] mcp-dev-fluidez-economia
- #288 `feature` [backend] home: endpoint público de ofertas em destaque e token de app do Mercado Livre
- #290 `feature` [frontend] adopt-reference-product-structure: FAQ, planos, menu agrupado e histórico
- #291 `feature` [backend] adopt-reference-product-structure: modo automático por plano e histórico de gerações
- #292 `feature` [qa] adopt-reference-product-structure: aceite e guarda contra cópia de conteúdo
- #294 `feature` [frontend] home: coletar depoimentos reais e seção que os exibe
- #307 `feature` [backend] analytics por canal: público agregado, correlações com amostra e plataformas por plano
- #308 `feature` [frontend] analytics por canal: página de análises, público e correlações
- #312 `feature` [backend] email: alerta de login em dispositivo novo e sessões ativas
- #314 `feature` [backend] email: vendas e conversões (só com dado de API oficial) e indicação convertida
- #315 `feature` [backend] email: metas e marcos: meta batida e parabéns
- #316 `feature` [backend] email: erros por canal: publicação falhou, canal desconectado, token expirado, link quebrado
- #317 `feature` [backend] email: resumo semanal e mensal de métricas (opt-in)
- #318 `feature` [backend] email: pesquisa e feedback: NPS e CSAT
- #319 `feature` [backend] email: ajustes e dicas baseadas nos dados e avisos de mudança
- #320 `feature` [backend] email: conta e privacidade (LGPD): exclusão, exportação e convite de equipe
- #321 `feature` [backend] email: reengajamento por inatividade
- #322 `feature` [backend] auth: código por e-mail em todo login
- #324 `feature` [backend] admin: logs, extrato e reenvio de recibo
- #325 `feature` [frontend] admin: painel de operação (bots, logs, clientes, extrato)
- #327 `feature` [backend] suporte: contexto do cliente somente leitura com auditoria de leitura
- #328 `feature` [frontend] suporte: painel de contexto do cliente
- #331 `feature` [ai-task] add-stripe-payment-provider

## v3 — Depois (escala, i18n, conta compartilhada, extensão, fiscal)

- #115 `feature` [devops] escala: workers separados, réplicas, pooler de conexões, observabilidade/SLOs e teste de restore
- #143 `feature` [frontend] seo (decisão): URL por idioma e domínio canônico
- #146 `feature` [frontend] seo: páginas indexáveis de integrações, guias e comparativos
- #150 `feature` [frontend] i18n: paridade de chaves nos 7 idiomas, formatação por idioma e RTL
- #160 `feature` [frontend] ui: Apoie o projeto conforme o design (decisão do dono pendente)
- #165 `feature` [backend] email: templates em 7 idiomas (ar, en, es, ja, ko, pt, zh) e idioma do usuário
- #178 `feature` [backend] indicação: programa indique e ganhe com comissão recorrente e antifraude (decisão do dono pendente)
- #179 `feature` [frontend] ferramentas grátis: simulador de ganhos, calculadora de comissão recorrente e geradores de QR Code (inclui Pix)
- #180 `feature` [frontend] ferramentas grátis: comparador de programas, verificador de elegibilidade e links oficiais, com fonte e data
- #181 `feature` [backend] extensão do navegador: gerar link e criar rascunho a partir da página do produto (escopo de chave e pacote novo)
- #190 `feature` [backend] conta compartilhada: delegar acesso a assistente ou agência com papel limitado e auditoria (decisão do dono pendente)
- #192 `feature` [backend] notificações push web e app instalável (PWA) com consentimento e preferências por categoria
- #213 `feature` [backend] conta compartilhada: modelo de delegação e convite com token de uso único
- #214 `feature` [backend] conta compartilhada: guard X-Acting-As com allowlist de rotas por papel
- #215 `feature` [backend] conta compartilhada: auditoria de ações delegadas e revogação imediata
- #223 `feature` [backend] iam: permissões, papéis e escopo por conta
- #233 `feature` [backend] webhooks de saída: eventos assinados para o usuário integrar com as próprias ferramentas
- #326 `feature` [decisão] fiscal: notas fiscais (NF-e/NFS-e)

## Acompanhamento (sem versão)

- #20 `feature` [tracking] Fluxo de desenvolvimento: backlog dos agentes (spec -> dev -> qa -> devops)
- #185 `feature` [tracking] Concorrente DivulgaNinja: mapa de funcionalidades, o que melhoramos e o que não copiamos

## Ordem sugerida dentro da v1

1. Dados fictícios fora do painel e da landing (#130, #135, #147) — cumpre "não prometer resultado".
2. Envio seguro (#58, #67, #63, #68, #69, #70, #72, #74, #59) — dor 1 e 2.
3. Conexão de canais e limite do WhatsApp (#196, #197, #176, #97).
4. Composer rápido (#174, #175, #206, #207, #208), templates e IA com cota (#194, #99, #275, #346).
5. Cliques e atribuição (#61, #89, #106).
6. Cobrança e planos (#100, #101, #105, #284, #91–#93, #306, #149) e e-mail transacional (#161, #163, #164, #90, #76).
7. Segurança (#21, #22, #25, #26, #28, #29, #31, #33–#35, #37, #75, #79, #80, #86, #224) e infra (#13, #52–#56, #84, #362).
