## Why

O vazamento de `packages/backend/.env.local` (change `rotate-leaked-env-secrets`) aconteceu porque nada impede um
segredo de entrar no Git. Estado verificado em 2026-10-27:

- **`.gitignore` raiz (linhas 4-8)** ignora `.env`, `.env.local`, `.env.*.local`, `.env.docker` e `.env.bak`, mas **não**
  `.env.production`, `.env.staging`, `.env.development`, `.env.test`, `*.pem`, `*.key` nem `ssl/`. As entradas
  `.env.docker` e `.env.bak` existem só na árvore de trabalho (alteração ainda não commitada; em HEAD o arquivo ignora só
  `.env`, `.env.local` e `.env.*.local`). `scripts/prod.sh:150-153` manda criar `.env.production` a partir do exemplo e
  `docker-compose.prod.yml:120` monta `./ssl` (certificado e chave privada no diretório do repo). O pacote do frontend
  ignora `.env*` (`packages/frontend/.gitignore:33`), o do backend não tem regra de `.env` própria.
- **Nenhum scan de segredo**: `.husky/` só tem `commit-msg` (commitlint); `.lintstagedrc.json` só roda eslint/prettier;
  nenhum workflow em `.github/workflows/` faz scan de segredos.
- **Agentes leem `.env*`**: `.claude/settings.json` nega `Read` de `graph.json`, `dist`, `.next`, `.nx`, `generated`,
  `yarn.lock` e `docs/archive`, mas **não** de `.env*`. Existem no disco, em `packages/backend/`: `.env`, `.env.bak`,
  `.env.docker` e `.env.local`. Um agente que os leia põe valores reais no contexto e em logs de sessão.
- **`SECURITY.md`**: o guia traz exemplos com aparência de credencial real (linhas 122-124: um `JWT_SECRET`
  de aparência aleatória, uma URL de banco com usuário e senha e uma chave com prefixo `sk-proj-`). Um scanner os
  acusaria e um leitor pode copiá-los. A seção "Reportar Vulnerabilidades" (linhas 439-451) existe, mas o contato é um
  e-mail de exemplo (`security@feedback.app`, marcado "(exemplo)") e só promete responder em 48 horas: não define canal
  real, prazo de correção nem escopo.

Quem sente: qualquer pessoa ou agente que commite; o dono, que descobre o vazamento depois do push.

## What Changes

- `.gitignore`: ignorar todo `.env.*` exceto exemplos (`!.env.example`, `!.env.*.example`), mais `*.pem`, `*.key` e
  `ssl/`.
- Scan de segredo com **gitleaks** em dois pontos: hook `pre-commit` (arquivos staged) e CI (job novo, em workflow
  separado para não colidir com `enforce-ci-quality-gates`). Configuração versionada em `.gitleaks.toml`.
- Negar `Read` de `.env*` (exceto exemplos) em `.claude/settings.json`. **Mudança de permissão de agente: o dono
  aplica**, o agente apenas entrega o texto do patch no PR.
- `SECURITY.md`: trocar os exemplos com cara de credencial por placeholders óbvios e completar a seção de reporte
  (canal, prazo de resposta, prazo de correção, escopo, o que não fazer).
- Fora de escopo: rotacionar o que vazou (`rotate-leaked-env-secrets`), proteção de branch e secret scanning do GitHub
  (`enable-github-repo-protections`), scan do histórico completo, cofre de segredos, e bloquear leitura por `Bash`
  (`cat .env`), que a regra de permissão `Read` não cobre.

## Capabilities

### New Capabilities
- `secret-leak-prevention`: segredos e arquivos de chave não entram no Git, são barrados no commit e no CI, não são
  lidos por agentes, e a documentação não ensina o padrão errado.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de segredos -->

## Impact

- Arquivos: `.gitignore`, `.husky/pre-commit` (novo), `.gitleaks.toml` (novo), `.github/workflows/secret-scan.yml`
  (novo), `.claude/settings.json` (aplicado pelo dono), `SECURITY.md`, `docs/DEVELOPMENT.md` (instalar o gitleaks).
- Sem migration e sem variável de ambiente. Nova ferramenta de desenvolvimento: binário `gitleaks` (Go), instalado
  fora do `node_modules` (Windows: `winget`/release; WSL/Linux: release; macOS: brew). O hook não bloqueia quando o
  binário não existe (mesma convenção do `commit-msg`); a garantia é o CI.
- Coordena com `enforce-ci-quality-gates` (mexe em outros workflows) e com `rotate-leaked-env-secrets` (o histórico
  antigo contém o segredo, então o scan do CI só olha commits novos; ver `design.md`).
- Correção de fato frente ao briefing: o `.gitignore` não cobria `.env.docker`/`.env.bak` em HEAD, só na árvore de
  trabalho; e `SECURITY.md` já tem uma seção de reporte, só que sem contato real.
