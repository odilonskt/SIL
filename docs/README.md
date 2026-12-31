# Documentação

Índice de uma linha por documento. Leia o índice antes de abrir qualquer arquivo daqui.
Para código, consulte o mapa do graphify (`graphify explain|query|path`) antes de abrir arquivos.

> Vários documentos ainda usam o nome antigo "Feedback Pro". O produto é uma plataforma de automação de
> marketing de afiliados (ver `../README.md`). Os links já quebrados que existiam (`AUTH.md`,
> `TROUBLESHOOTING.md`, `.github/BRANCH_PROTECTION.md`) não foram corrigidos nesta reorganização.

## Produto e backlog

| Doc | Para quê |
|---|---|
| [BUSINESS_RULES.md](BUSINESS_RULES.md) | SIL: público, dores, regras que nunca mudam, limites por canal, fora do v1 |
| [MVP_BACKLOG.md](MVP_BACKLOG.md) | Todas as issues abertas por versão (v1 = MVP, v1.1, v2, v3) e tipo |

## Começar e rodar

| Doc | Para quê |
|---|---|
| [DEVELOPMENT.md](DEVELOPMENT.md) | Rodar em desenvolvimento: host vs Docker, comandos, Nx, troubleshooting |
| [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) | Todas as variáveis de ambiente |
| [PAYMENTS.md](PAYMENTS.md) | Pagamentos: Mercado Pago (estados, webhook, alertas, funil, como ligar) |
| [MARKETPLACE_CREDENTIALS.md](MARKETPLACE_CREDENTIALS.md) | Credenciais de afiliação: da plataforma x do usuário |

## Deploy e infraestrutura

| Doc | Para quê |
|---|---|
| [DEPLOY.md](DEPLOY.md) | Deploy do backend (Docker); frontend sem deploy automático até o Terraform |
| [GO_LIVE.md](GO_LIVE.md) | Checklist único, na ordem, para colocar o produto no ar (segredos, CI, staging, produção, deploy) |
| [TAREFAS_PENDENTES.md](TAREFAS_PENDENTES.md) | O que falta fazer em segurança, pipeline e preços, com o que depende do dono |
| [DEPLOY_AWS.md](DEPLOY_AWS.md) | Produção na AWS (ECS Fargate, ECR, Route 53): workflow de deploy, OIDC, ALB, RDS, ElastiCache `noeviction`, EFS, migração do DNS |
| [ARQUITETURA_MVP.md](ARQUITETURA_MVP.md) | Arquitetura do MVP (v1): componentes, fluxos, decisões, o que fica de fora e o que falta antes do lançamento |
| [ARQUITETURA_AWS.md](ARQUITETURA_AWS.md) | Diagrama da hospedagem na AWS (ALB, ECS, RDS, Redis, EFS, NAT), regras do desenho e ordem de montagem |
| [CI_AGENTES.md](CI_AGENTES.md) | Validação local para agentes (`yarn ci:agent`): conflitos, migrations, PR, tsc/ESLint/jest, e2e, fila e proteção de RAM |
| [COPY_DETERMINISTICA.md](COPY_DETERMINISTICA.md) | Texto do anúncio por regras (sem IA): `POST /content-templates/auto-copy`, layouts, garantias e limite do canal |
| [PIPELINE_FRONTEND.md](PIPELINE_FRONTEND.md) | Pipeline do frontend: etapas, onde rodam, `yarn ci:frontend` e lacunas |
| [STAGING.md](STAGING.md) | Ambiente de homologação: `develop` → build/validação automáticos, deploy condicional a secrets, sempre com merge manual |
| [EMAIL_DNS.md](EMAIL_DNS.md) | E-mail: captura em dev (Mailpit), variáveis `SMTP_*` e runbook de SPF, DKIM e DMARC |
| [PRODUCTION_SETUP.md](PRODUCTION_SETUP.md) | Resumo da configuração de produção (Docker, nginx, scripts) |
| [DEPENDENCIAS.md](DEPENDENCIAS.md) | Como as dependências npm são atualizadas (Dependabot), o relatório local de vulnerabilidades (`yarn deps:audit`) e como tratar versão major |
| [DOCKER.md](DOCKER.md) | Docker para desenvolvimento |
| [TELEGRAM_DISCORD_SETUP.md](TELEGRAM_DISCORD_SETUP.md) | Configurar os bots do Telegram e do Discord |
| [ZAPI_WHATSAPP_GRUPOS.md](ZAPI_WHATSAPP_GRUPOS.md) | WhatsApp em grupos por QR Code, Baileys, uma sessão por usuário (opt-in com termo de risco): rotas `/zapi`, regra de grupo (bot admin + só admin fala), limites anti-banimento, camadas DDD e como alterar |
| [BOT_TEMPLATES.md](BOT_TEMPLATES.md) | Bots prontos por plano (#578): modelo do admin, rotas `/bots/templates` e `/admin/bot-templates`, ativação, teto `maxActiveBots` |
| [MIGRACAO_MONITOR.md](MIGRACAO_MONITOR.md) | Monitor de ofertas (leitura de grupos e páginas): migration, ordem de deploy, verificação, rollback, tetos por plano, teste ao vivo, trocar de provedor, extração para microsserviço |
| [LGPD_MONITOR.md](LGPD_MONITOR.md) | LGPD do monitor: papéis, dados tratados e não tratados, base legal, teste de balanceamento, retenção (rascunho para advogado) |
| [LGPD_CHATBOT.md](LGPD_CHATBOT.md) | LGPD do chat: registro do tratamento, retenção, Gemini como operador, lacunas e perguntas ao dono (rascunho para advogado) |
| [ANALISE_FUNCIONAL_DIVULGANINJA.md](ANALISE_FUNCIONAL_DIVULGANINJA.md) | Análise funcional de um concorrente a partir de fontes públicas (COMPROVADO/INFERIDO/NÃO CONFIRMADO), comparação com o SIL e roadmap |
| [WHATSAPP_LIMITES.md](WHATSAPP_LIMITES.md) | WhatsApp: o que a API oficial permite (um número, grupos, canais), o modo assistido (`wa.me`) e a regra de nenhuma automação não oficial |

## Arquitetura, padrões e qualidade

| Doc | Para quê |
|---|---|
| [ARQUITETURA_MODELO_DE_VENDA.md](ARQUITETURA_MODELO_DE_VENDA.md) | Proposta: o cliente modela a venda uma vez e o SIL executa (assistente, arte, policy, vendas, comissão e lucro) em 3 fases |
| [CODE_STANDARDS.md](CODE_STANDARDS.md) | Padrão de código |
| [TESTING.md](TESTING.md) | Guia de testes (Jest) |
| [qa/postman/README.md](qa/postman/README.md) | Coleção Postman do back-end para o QA (ambiente local e gerador a partir dos controllers) |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Design system "Apple clean": cores, espaço, raios, movimento, estados e fluxo do WhatsApp (tokens em `packages/frontend/src/design-system/`) |
| [FRONTEND_UI.md](FRONTEND_UI.md) | Padrões de UI: respiro, responsividade, foco, contraste e auditoria em navegador |
| [PERFORMANCE.md](PERFORMANCE.md) | Guia de performance |
| [PERFORMANCE_CHECKLIST.md](PERFORMANCE_CHECKLIST.md) | 31 melhorias de performance, escopo MVP e validação `/perf-qa` |
| [REDIS_MODELING.md](REDIS_MODELING.md) | Modelagem de dados no Redis |
| [WORKFLOW.md](WORKFLOW.md) | Fluxo ponta a ponta: arquitetura, agentes backend/frontend/devops/verifier, CI e deploy |
| [WORKFLOW.md#mcp-de-desenvolvimento-toolsdev-mcp](WORKFLOW.md#mcp-de-desenvolvimento-toolsdev-mcp) | `tools/dev-mcp`: MCP local só leitura (`change_status`, `run_check`, `repo_outline`) dos subagentes |
| [WORKFLOW.md#coordenação-entre-sessões-simultâneas](WORKFLOW.md#coordenação-entre-sessões-simultâneas) | Mais de uma sessão/agente no mesmo repo ao mesmo tempo: como evitar duplicar trabalho |
| [GIT_FLOW.md](GIT_FLOW.md) | Fluxo de branches e commits |
| [ISSUES.md](ISSUES.md) | Labels, milestones e triagem das issues (e por que `ai-task` não é label de organização) |
| [TRABALHO_EM_EQUIPE.md](TRABALHO_EM_EQUIPE.md) | Como o time pega issue: MVP primeiro, duplas, labels, filtros prontos e fluxo até o merge |

## API pública e MCP

| Doc | Para quê |
|---|---|
| [PUBLIC_API.md](PUBLIC_API.md) | Rotas de leitura por chave de API (`public-api/`), limites e erros |
| [AFFILIATE_COUPONS.md](AFFILIATE_COUPONS.md) | Cupons de afiliado e indicação: modelo, endpoints, regras e limites do v1 |
| [business-rules/README.md](business-rules/README.md) | Regras de negócio por domínio (IDs BR-*), status no código, lacunas e candidatas a OpenSpec |
| [business-rules/CANVAS.md](business-rules/CANVAS.md) | Regras BR-CANV do canvas de arte com IA (épico #680; contrato implementado na #862, o resto planejado) |
| [CANVAS_CONTRATO.md](CANVAS_CONTRATO.md) | Contrato do documento do canvas: formatos, camadas, faixas, exemplos válidos e inválidos |
| [../packages/mcp/README.md](../packages/mcp/README.md) | Servidor MCP local (stdio) para o afiliado: ferramentas, chave, configuração do cliente |

## Segurança

| Doc | Para quê |
|---|---|
| [../SECURITY.md](../SECURITY.md) | Guia de segurança (fica na raiz) |
| [SECURITY_ISSUES.md](SECURITY_ISSUES.md) | Falhas de segurança levantadas |
| [IP_SECURITY_IMPLEMENTATION.md](IP_SECURITY_IMPLEMENTATION.md) | Registro de IP em login e pagamentos |

## Prompts de agente (`prompts/`)

| Documento | Conteúdo |
|---|---|
| [prompts/BACKEND_SECURITY_PROMPT.md](prompts/BACKEND_SECURITY_PROMPT.md) | Auditoria e remediação de segurança do backend, ancorada no catálogo `BR-*` |
| [prompts/INFRA_OBSERVABILITY_PROMPT.md](prompts/INFRA_OBSERVABILITY_PROMPT.md) | Correlation ID / IP tracking, Docker, Nginx e Nx |

## Arquivo morto (`archive/`)

Registros de tarefas já concluídas ou documentação sobre ferramenta que o projeto não usa mais. Não leia a menos
que precise do histórico.

| Doc | O que era |
|---|---|
| [archive/CHECKLIST.md](archive/CHECKLIST.md) | Checklist de implementação |
| [archive/P0_FIXES_IMPLEMENTATION.md](archive/P0_FIXES_IMPLEMENTATION.md) | Progresso das correções P0 |
| [archive/FRONTEND_IMPROVEMENTS.md](archive/FRONTEND_IMPROVEMENTS.md) | Melhorias de UI dinâmica |
| [archive/MARKETPLACE_CAROUSEL.md](archive/MARKETPLACE_CAROUSEL.md) | Componente de carrossel de marketplaces |
| [archive/DOCKER_VERIFICATION.md](archive/DOCKER_VERIFICATION.md) | Checklist de verificação do Docker |
| [archive/TURBOREPO_DIAGRAM.md](archive/TURBOREPO_DIAGRAM.md) | Diagrama de Turborepo. **Incorreto:** o monorepo usa Nx |
| [archive/SETUP.md](archive/SETUP.md), [GETTING_STARTED](archive/GETTING_STARTED.md), [RUN_PROJECT](archive/RUN_PROJECT.md), [QUICK_COMMANDS](archive/QUICK_COMMANDS.md) | Guias de onboarding sobrepostos, consolidados em `DEVELOPMENT.md` |
| [archive/NX_GUIDE.md](archive/NX_GUIDE.md) | Guia do monorepo. **Incorreto:** descrevia Turborepo |
| [archive/DOCUMENTATION.md](archive/DOCUMENTATION.md) | Visão geral antiga, substituída por este índice |
| [archive/tasks-2026-10/](archive/tasks-2026-10/) | Plano, todo e baselines de uma rodada anterior de agentes |
| [SEGURANCA_ANTES_DEPOIS.md](SEGURANCA_ANTES_DEPOIS.md) | Antes e depois do lote de segurança (#913 a #916), com testes e o que não foi verificado |
