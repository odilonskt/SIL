# Documentação

Índice de uma linha por documento. Leia o índice antes de abrir qualquer arquivo daqui.
Para código, consulte o mapa do graphify (`graphify explain|query|path`) antes de abrir arquivos.

> Vários documentos ainda usam o nome antigo "Feedback Pro". O produto é uma plataforma de automação de
> marketing de afiliados (ver `../README.md`). Os links já quebrados que existiam (`AUTH.md`,
> `TROUBLESHOOTING.md`, `.github/BRANCH_PROTECTION.md`) não foram corrigidos nesta reorganização.

## Começar e rodar

| Doc | Para quê |
|---|---|
| [SETUP.md](SETUP.md) | Setup completo do ambiente de desenvolvimento |
| [GETTING_STARTED.md](GETTING_STARTED.md) | Primeiros passos para novos contribuidores |
| [QUICKSTART.md](QUICKSTART.md) | Deploy rápido na Vercel |
| [RUN_PROJECT.md](RUN_PROJECT.md) | Tutorial passo a passo para rodar o projeto |
| [QUICK_COMMANDS.md](QUICK_COMMANDS.md) | Referência rápida de comandos |
| [NX_GUIDE.md](NX_GUIDE.md) | Como o Nx orquestra backend e frontend (guia vigente do monorepo) |
| [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) | Todas as variáveis de ambiente |

`SETUP`, `GETTING_STARTED`, `RUN_PROJECT` e `QUICK_COMMANDS` se sobrepõem. Candidatos a consolidar numa próxima
passada (não foram unificados aqui para não perder conteúdo sem revisão).

## Deploy e infraestrutura

| Doc | Para quê |
|---|---|
| [DEPLOY.md](DEPLOY.md) | Deploy: Vercel (frontend) + backend |
| [PRODUCTION_SETUP.md](PRODUCTION_SETUP.md) | Resumo da configuração de produção (Docker, nginx, scripts) |
| [DOCKER.md](DOCKER.md) | Docker para desenvolvimento |
| [TELEGRAM_DISCORD_SETUP.md](TELEGRAM_DISCORD_SETUP.md) | Configurar os bots do Telegram e do Discord |

## Arquitetura, padrões e qualidade

| Doc | Para quê |
|---|---|
| [DOCUMENTATION.md](DOCUMENTATION.md) | Visão geral da documentação do projeto |
| [CODE_STANDARDS.md](CODE_STANDARDS.md) | Padrão de código |
| [TESTING.md](TESTING.md) | Guia de testes (Jest) |
| [PERFORMANCE.md](PERFORMANCE.md) | Guia de performance |
| [REDIS_MODELING.md](REDIS_MODELING.md) | Modelagem de dados no Redis |
| [GIT_FLOW.md](GIT_FLOW.md) | Fluxo de branches e commits |

## Segurança

| Doc | Para quê |
|---|---|
| [../SECURITY.md](../SECURITY.md) | Guia de segurança (fica na raiz) |
| [SECURITY_ISSUES.md](SECURITY_ISSUES.md) | Falhas de segurança levantadas |
| [IP_SECURITY_IMPLEMENTATION.md](IP_SECURITY_IMPLEMENTATION.md) | Registro de IP em login e pagamentos |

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
