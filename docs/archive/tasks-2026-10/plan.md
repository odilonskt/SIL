# Implementation Plan: Organizar o monorepo + MCP de divulgação (produtos e métricas)

> Status: **aguardando aprovação humana**. Nada foi alterado no código. Gerado com o mapa do graphify
> (`graphify-out/GRAPH_REPORT.md`, commit `af112a54`) + leitura direcionada dos arquivos citados.

## Overview

1. **Organizar**: limpar a raiz (28 `.md` soltos, 5 scripts soltos, 2 arquivos lixo versionados), consertar docs
   defasadas e deixar a estrutura com cara de monorepo, **sem renomear `packages/` → `apps/`** (quebraria Dockerfiles,
   CI, `vercel.json`, scripts e imports, com muito WIP não commitado).
2. **MCP**: novo workspace `packages/mcp-server` (stdio, somente leitura) que expõe produtos e métricas de
   divulgação **pela API do backend**, autenticado com a API key do usuário. Nunca acessa banco direto.
3. **Verificar**: abrir o resultado no navegador com `playwright-cli` e listar os erros encontrados.

## Fatos levantados (verificados, não suposição)

- O orquestrador real é **Nx** (`nx.json`, `nx run-many` em todos os scripts raiz, sem `turbo.json`). O `CLAUDE.md`
  e `TURBOREPO_DIAGRAM.md` falam em Turborepo, então estão errados.
- `package.json` raiz ainda descreve "Sistema de feedback"; o produto real é automação de afiliados.
- Lixo versionado: `160` (arquivo vazio) e `C…:Users…scratchpad…redis-skill.txt` (3.442 bytes, nome com caractere
  privado `U+F03A`). Existe também uma pasta vazia `packages/CUsers…design-systemproject` (não versionada).
- 12 referências a `dev.sh`/`prod.sh` em `package.json` e 10 no `Makefile`. Nenhum código/config referencia os `.md`
  da raiz (só o cache `.nx/`), então mover docs é de baixo risco.
- Já existe uma superfície por API key: `ApiKeyGuard` + `ApiKeyThrottlerGuard` + `ApiKeyAuditInterceptor`, com
  gate de plano (`apiEnabled`, limite mensal) e `request.apiKeyUserId`. Hoje ela só tem
  `GET public-api/products/random`. **Não há listagem nem métricas por API key** (os endpoints de `analytics`
  são só JWT).
- Já existem os serviços certos para reaproveitar: `ProductsService.findAll(page, limit, categoryId, search)` e
  `AnalyticsService.getUserStats / getUserTopProducts / getUserClicksByMarketplace(userId)`.

## Architecture Decisions

| Decisão | Motivo |
|---|---|
| MCP fica em `packages/mcp-server` (o glob `packages/*` do workspace já cobre) | Cara de monorepo sem mover nada existente |
| MCP é cliente HTTP fino do backend via header `X-API-Key` (fetch nativo do Node 22, sem axios) | Reusa auth, plano, throttling e auditoria que já existem. Ownership continua no servidor |
| Dois controllers públicos novos no backend, escopados por `request.apiKeyUserId` | O `userId` nunca vem do cliente. Mesmo stack de decorators de `public-products.controller.ts` |
| MCP **somente leitura**, 5 ferramentas | Menor solução que funciona. A parte de "publicar/agendar" fica para depois (ver Fora do escopo) |
| Jest no MCP (igual backend/frontend) | Mesma convenção do repo |
| `git mv` para docs e scripts, 1 commit por tarefa, com `git add` de caminhos explícitos | Preserva histórico e não arrasta o WIP existente para os commits |
| Chave só por env (`PROMO_API_URL`, `PROMO_API_KEY`), validada com zod no próprio pacote, nunca logada | Segue a convenção "env validada" sem tocar o `env.schema.ts` do backend |

## Dependency graph

```
T0 baseline+branch
 ├─ O1 lixo ─ O2 docs → docs/ ─ O4 docs verdadeiras (README, CLAUDE.md)
 ├─ O3 scripts → scripts/ (package.json + Makefile)
 │            └────────────── Checkpoint A
 └─ M1 GET public-api/products ┐
    M2 GET public-api/metrics/* ┴─ M3 mcp-server + tools de produtos ─ M4 tools de métricas ─ M5 README
                                                                                   └─ Checkpoint B ─ V1 Playwright
```
M1/M2 independem de O1–O4, então podem ir em paralelo depois do T0.

## Task List

### Phase 0: Segurança
- [ ] **T0** Baseline + branch
### Phase 1: Organização
- [ ] **O1** Remover lixo versionado
- [ ] **O2** Docs da raiz → `docs/`
- [ ] **O3** Scripts da raiz → `scripts/`
- [ ] **O4** Corrigir docs defasadas (README, CLAUDE.md, description)
### Checkpoint A: organização
### Phase 2: MCP
- [ ] **M1** `GET public-api/products` (listagem filtrada no servidor)
- [ ] **M2** `GET public-api/metrics/*` (escopo da API key)
- [ ] **M3** `packages/mcp-server` + ferramentas de produtos
- [ ] **M4** Ferramentas de métricas
- [ ] **M5** README do MCP + `.mcp.json` de exemplo
### Checkpoint B: MCP
### Phase 3: Verificação no navegador
- [ ] **V1** Playwright + relatório de erros

Detalhes de cada tarefa (critérios, verificação, arquivos) estão em `tasks/todo.md`.

## Risks and Mitigations

| Risco | Impacto | Mitigação |
|---|---|---|
| Muito WIP não commitado (dezenas de arquivos modificados) | Alto | Branch nova; nenhum `git add -A`; commits só com caminhos explícitos; T0 grava o `git status` antes |
| Mover `prod.sh`/`dev.sh` quebra Makefile, `package.json` e caminhos relativos dentro dos scripts | Médio | O3 ajusta os 22 usos e roda cada alvo com `--help`/`status`. Os scripts devem fazer `cd` para a raiz |
| `findAll` público pode listar produtos não aprovados | Alto | M1 confere o filtro de status antes de expor, com teste. Se não filtrar, aplica `APPROVED` só no endpoint público |
| `limit` sem teto na listagem pública | Médio | M1 limita `limit ≤ 50` no servidor |
| MCP vazar a API key (log/erro) | Alto | Chave só em env, só no header, nunca em mensagens de erro ou `console`. Teste cobre erro 401 sem ecoar a chave |
| Métricas de outro usuário via parâmetro | Alto | M2 não aceita `userId`; teste prova que usa `apiKeyUserId` |
| Verificação no navegador exige Postgres + Redis + backend rodando | Médio | V1 sobe via `docker-compose`. Se Docker/DB indisponível, relata exatamente até onde chegou |
| Plano/limite mensal da API consumido pelo MCP | Baixo | Já coberto pelo `ApiKeyGuard` e pelo throttle de 60/min |

## Fora do escopo (decisão sua pendente)

- **Ferramenta de divulgação com escrita** (criar/agendar post pelo `automation`). Exige gate de plano, ownership
  e confirmação, e só pode usar canais por API oficial. Recomendo uma 2ª etapa depois que a leitura estiver estável.
- Renomear para `apps/api` e `apps/web`.
- Instalar `graphifyy[sql]` (28 migrations `.sql` ficaram fora do mapa).

## Open Questions

1. Aprova deixar a escrita (agendar/publicar) para uma 2ª etapa?
2. `fix-git.sh` e `install-in-all.sh`: ler e decidir manter, mover ou apagar (o `install:all` do `package.json`
   parece redundante com workspaces). Na O3 eu leio e proponho.
3. Docs de "tarefa concluída" (`CHECKLIST`, `P0_FIXES_IMPLEMENTATION`, `FRONTEND_IMPROVEMENTS`,
   `MARKETPLACE_CAROUSEL`, `DOCKER_VERIFICATION`): arquivar em `docs/archive/` (proposta) ou apagar?
4. Docker Desktop está disponível para a V1 subir Postgres/Redis?
