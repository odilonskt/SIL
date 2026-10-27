## Why

O repositório não tem nenhuma rede de segurança para dependências, e o que o Dependabot mostra hoje é só a ponta do
problema. Quem sente: o dono (vulnerabilidades em produção que ninguém vê) e todo PR (nada falha quando uma dependência
vulnerável entra).

**O alerta aberto e a correção de fato.** O Dependabot tem 1 alerta aberto (`gh api repos/odilonskt/projeto-feedback-prod/dependabot/alerts`):
nº 1, severidade alta, pacote `zod`, "esgotamento de memória ao validar coleções grandes com restrição", faixa
vulnerável `< 4.6.6`, escopo `runtime`, apontando para `packages/mcp-server/package.json`. Dois fatos mudam a leitura do
briefing:
- Esse caminho é da `origin/main`, onde o pacote ainda se chama `packages/mcp-server` e declara `zod ^3.25.0`. Nesta
  branch ele virou `packages/mcp` (com `zod ^4.6.5`). A `origin/main` **não tem `yarn.lock`**, então o Dependabot só
  enxerga os intervalos do `package.json`; ao entrar o `yarn.lock` desta branch, ele passará a enxergar todas as
  versões resolvidas e a lista de alertas deve crescer.
- No backend, `zod` valida só `packages/backend/src/config/env.schema.ts` (variáveis de ambiente); os DTOs não usam
  `zod`. Os usos de entrada externa estão no frontend (15 formulários e `lib/source.ts`) e no MCP (`config.ts`,
  `server.ts`, `tools.ts`).

**O que a árvore de trabalho resolve de fato.** `node_modules/zod` está na `4.6.5` (< 4.6.6) nos três pacotes; os
intervalos são `^4.6.5` (backend, mcp) e `^4.2.1` (frontend: o piso permite versão vulnerável). O `yarn.lock` está
modificado e, por regra do repositório, não é lido por agente; o `yarn.lock` em `HEAD` resolve `zod` para `4.6.7`.
O executor confirma com `yarn why zod`.

**Auditoria mais ampla (medida em 2026-10-27, `yarn audit --groups dependencies --level high` no Windows).** 64
achados: 6 baixos, 27 moderados, 27 altos, 4 críticos (um achado por advisory e caminho, não por pacote). Pacotes com
severidade alta ou crítica: `next` (crítica e alta, frontend), `proxy-addr` (crítica, backend), `body-parser`,
`multer` (backend), `follow-redirects`, `sharp`, `source-map-js` (frontend), `brace-expansion` (cadeia do eslint) e
`zod` (backend e frontend). Os números dependem do `yarn.lock` da árvore de trabalho e devem ser remedidos pelo
executor antes de agir.

**Nenhum controle automático no CI.** Não há job de `yarn audit` nem CodeQL em `.github/workflows/`; o `yarn audit` é só
o script manual `audit` de `package.json:79`. Não existe `.github/dependabot.yml` para atualizações de versão. O
repositório é privado: CodeQL em repositório privado exige o recurso de code scanning (GitHub Code Security) ligado,
o que é decisão e configuração do dono.

**Pacotes velhos ou redundantes (verificados no registro e no código):**
- `eslint ^8.47.0` no backend (`packages/backend/package.json:93`): a versão 8 está marcada "no longer supported" no
  registro; a raiz e o frontend usam `^9.39.2`. O backend usa `@typescript-eslint ^6.0.0`, enquanto a raiz usa
  `^8.50.0`. O backend tem dois arquivos de configuração legados, `.eslintrc.js` e `.eslintrc.json`; o ESLint 8
  prefere o `.js`, e o `.json` referencia plugins que não estão instalados (`import`, `unused-imports`, `security`),
  então é configuração morta.
- `shadcn-ui ^0.9.5` no frontend (`package.json:86`): o registro o marca "Package no longer supported"; o pacote atual
  é `shadcn` (4.23.0). Nada no código importa `shadcn-ui`, e `components.json` existe.
- `react-query ^3.39.3` no frontend (`package.json:84`): nenhum arquivo em `packages/frontend` o importa; o código usa
  `@tanstack/react-query ^5`. Não está marcado como descontinuado no registro, mas é redundante.
- **Correção de fato frente ao briefing:** `@types/geoip-country` **não** é descontinuado e **não** deve sair:
  `geoip-country` (usado em `src/proxy.ts`) não traz tipos próprios, então o `@types` ainda é necessário. Fica.

## What Changes

- `zod` com piso `^4.6.6` nos três pacotes e uma única versão resolvida no `yarn.lock`; a validação existente continua
  igual (testes do MCP, testes do frontend e `env.schema.ts` cobertos antes da troca).
- Atualização dos demais pacotes de severidade alta/crítica até `yarn audit --groups dependencies --level high` sair
  com 0, preferindo subir o pacote direto (`next`, `@nestjs/platform-express`/`multer`) a usar `resolutions`; o que não
  tiver correção publicada vai para uma lista de exceções decidida pelo dono (passo humano).
- Job `audit` no CI, bloqueante para alta/crítica em dependências de runtime: `scripts/audit-gate.mjs` envolve
  `yarn audit --json` (o `yarn audit` do Yarn 1 não tem lista de exceções) e lê `.github/audit-exceptions.json`
  (`id`, `package`, `reason`, `reviewBy`). Workflow CodeQL (`javascript-typescript`), condicionado à disponibilidade de
  code scanning no repositório privado.
- `.github/dependabot.yml`: entrada `npm` (semanal, agrupada) para o monorepo.
- Backend: `eslint ^9` + `@typescript-eslint ^8` + `eslint-config-prettier ^10`, com migração do `.eslintrc.js` para
  `eslint.config.mjs` (flat config) preservando as regras efetivas, e remoção de `.eslintrc.js` e `.eslintrc.json`.
- Frontend: remover `shadcn-ui` e `react-query`. A CLI do shadcn passa a ser chamada sem instalar (`npx shadcn@latest
  add ...`), documentado em `packages/frontend/CLAUDE.md`.
- Fora de escopo: trocar `jest 29` do backend; atualizar `typescript` (preso em 5.4.5 por `resolutions`); mover
  `eslint`/`prettier` da raiz de `dependencies` para `devDependencies` (candidato a change própria: hoje eles aparecem na
  auditoria de runtime); ignorar advisories sem correção disponível sem decisão do dono; remover `@types/geoip-country`.

## Capabilities

### New Capabilities
- `dependency-security`: dependências de runtime sem vulnerabilidade alta ou crítica conhecida, auditoria e análise
  estática no CI, atualizações propostas automaticamente e nenhum pacote descontinuado ou redundante no manifesto.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de dependências -->

## Impact

- Pacotes: `packages/backend/package.json`, `packages/frontend/package.json`, `packages/mcp/package.json`, `package.json`
  da raiz (só se `resolutions` for inevitável) e `yarn.lock` (versionado; sempre `yarn install --frozen-lockfile` no CI).
- Backend: `.eslintrc.js` e `.eslintrc.json` removidos; `eslint.config.mjs` novo. `yarn --cwd packages/backend lint:check`
  precisa continuar limpo (linha de base de `enforce-ci-quality-gates`).
- CI: novo job `audit` (workflow novo `security.yml`) com `scripts/audit-gate.mjs` e seu teste, novo `codeql.yml`, `.github/dependabot.yml`
  (se `harden-github-actions` já criou o arquivo, apenas acrescentar a entrada `npm`).
- Node: o CI (todos os workflows) e os `Dockerfile` do backend e do frontend usam Node 22 (verificado), então atualizações
  que exijam Node >= 22 são aceitas; o `engines` do MCP diz `>=18` e deve subir se alguma dependência exigir mais.
- Coordena com: `enforce-ci-quality-gates` (aplicar antes: lint e `--frozen-lockfile` viram portas; esta change mexe
  na configuração do eslint do backend e não pode quebrar a linha de base), `harden-github-actions` (SHA das actions
  novas e `dependabot.yml` compartilhado), `enforce-module-boundaries` (a regra `@nx/enforce-module-boundaries` do
  `.eslintrc.js` migra para o flat config sem mudar de comportamento).
- Sem migration e sem variável de ambiente.
