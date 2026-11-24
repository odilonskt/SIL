# Tasks

## 1. Migration (agente `backend` escreve; agente `migrations` revisa)

- [x] 1.1 Adicionar `TEMU` ao enum `Marketplace` em `schema.prisma` e criar migration NOVA com `ALTER TYPE "Marketplace" ADD VALUE 'TEMU';` (modelo `20260918004000_awin_global_marketplaces`; não editar migration existente). Verificar com `yarn --cwd packages/backend prisma:generate` e `grep -rn "TEMU" packages/backend/prisma/migrations` — feito em `20261113180000_add_temu_marketplace/migration.sql`, `prisma:generate` ok.
- [ ] 1.2 Revisão do agente `migrations` antes de seguir. Verificar com o veredito `migrations` aprovado

## 2. Backend (agente `backend`; testes antes do código)

- [x] 2.1 Criar `temu.provider.spec.ts` no molde dos specs existentes: URL válida, host inválido, imitação de domínio, texto não URL, `validateProductUrl` lança `NotImplementedException`. Verificar com `yarn --cwd packages/backend test temu` — 7/7 passando.
- [x] 2.2 Criar `temu.provider.ts` (padrão `dyson.provider.ts`, `hostPattern` `/(^|\.)temu\.com$/`), registrar em `MARKETPLACE_PROVIDER_CLASSES` e atualizar o comentário do `marketplace-provider.registry.ts`. Verificar com `yarn --cwd packages/backend test marketplace` — 13/13 passando.
- [x] 2.3 Lint e build sem reescrever arquivos. Verificar com `yarn --cwd packages/backend lint:check && yarn --cwd packages/backend build` — ambos ok.
- [x] 2.4 Anotar em `add-marketplace-provider-contract-tests` (0/7, cobre 41) que a fixture deve cobrir 42 com `TEMU`; a fixture não entra nesta change. Verificar com `grep -n "42\|TEMU" openspec/changes/add-marketplace-provider-contract-tests/tasks.md` — feito no item 1.1 daquele arquivo.

## 3. QA do backend (agente `qa`)

- [ ] 3.1 Cobrir: enum com `TEMU`, isolamento de `MarketplaceTag` por usuário (A/B), host inválido recusado, URL de outro domínio recusada. Defeitos viram issue `[qa]`. Verificar com `yarn --cwd packages/backend test marketplace` e veredito `qa`

## 4. Portão Awin (humano com `qa`; bloqueia liberar geração em produção)

- [ ] 4.1 Confirmar em conta Awin real que o Temu BR está aberto/aprovado, que o Link Builder aceita o anunciante e se `temu.com.br` precisa entrar no `hostPattern`. Registrar a evidência aqui. Verificar com a evidência anotada neste arquivo
- [ ] 4.2 Ler os termos da Awin/Temu sobre postagem automática. Se qualquer item falhar, manter só a interface e a recusa com mensagem de limitação. Verificar com a decisão registrada neste arquivo

## 5. Frontend (agente `frontend`; só depois que outro trabalho em `messages/*.json` liberar)

Dependência: não editar `messages/*.json` enquanto o trabalho de dashboard em andamento os estiver usando.

- [x] 5.1 Teste primeiro: o teste de lojas exige `Integrations.stores.temu` nos 7 idiomas. Verificar com `yarn --cwd packages/frontend test integrations` — 40/40 passando.
- [x] 5.2 Adicionar `TEMU` às 4 listas e ao rótulo em `affiliate-links/types.ts`, entrada `temu` com `awin: true` e ícone `Store` em `integrations-section.tsx`, e `Integrations.stores.temu` nos 7 idiomas (sem comissão, "oficial" ou envio em massa); atualizar a varredura de alegações se houver namespace novo. Verificar com `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend test` — type-check ok, 772/772 testes ok. Nenhum namespace novo (chave adicionada dentro de `Integrations.stores`), então a varredura de alegações não precisou de ajuste.

## 6. QA final (agente `qa`)

- [ ] 6.1 Conferir idiomas, ausência de comissão/"oficial" e recusa de limitação se o portão falhou. Verificar com veredito `qa`

## Workflow follow-up

- `qa` valida cada etapa acima; `devops` analisa se algo de CI mudou (não deve); arquivar a change após a revisão.
