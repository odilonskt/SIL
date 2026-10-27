# Tasks

Legenda: **[HUMANO]** só o dono executa; **[AGENTE]** o agente `devops` executa. Nenhuma task imprime valor de
segredo: testes usam tokens falsos gerados na hora e nunca commitados. Rodar Node conforme `docs/DEVELOPMENT.md`.

## 1. Testes primeiro (devops)

- [ ] 1.1 [AGENTE] Escrever `scripts/check-secret-prevention.sh` (shell, sem dependência nova) que executa os cenários da spec: `git check-ignore` para as variantes de `.env.*`, `*.pem`, `*.key`, `ssl/`, a não-ignorância dos cinco exemplos, e as regras de deny em `.claude/settings.json`. O script falha enquanto o resto não estiver feito. Verificar com `bash scripts/check-secret-prevention.sh` saindo com código diferente de zero antes do grupo 2 e 0 depois do grupo 4

## 2. `.gitignore` (devops)

- [ ] 2.1 [AGENTE] Em `.gitignore` (raiz), manter as entradas atuais e acrescentar `.env.*`, `!.env.example`, `!.env.*.example`, `*.pem`, `*.key` e `ssl/`. Verificar com `git check-ignore -v .env.production .env.staging .env.development .env.test packages/backend/.env.docker ssl/cert.pem server.key` listando os sete e `git check-ignore .env.example .env.production.example packages/backend/.env.docker.example` saindo com código 1
- [ ] 2.2 [AGENTE] Conferir que nenhum arquivo rastreado passa a casar com as regras novas. Verificar com `git ls-files | grep -E "\.(key|pem)$|(^|/)ssl/"` vazio e `git ls-files '*.env*'` ainda listando os cinco exemplos

## 3. Scan de segredo (devops)

- [ ] 3.1 [AGENTE] Instalar o gitleaks (série 8.19 ou superior, binário) e registrar em `docs/DEVELOPMENT.md` como instalar no Windows, WSL/Linux e macOS. Verificar com `gitleaks version` imprimindo a versão fixada e `grep -n -i gitleaks docs/DEVELOPMENT.md`
- [ ] 3.2 [AGENTE] Criar `.gitleaks.toml` com `[extend] useDefault = true` e allowlist apenas por caminho para `.env.example`, `.env.production.example`, `packages/*/.env*.example`. Verificar com `gitleaks dir . --config .gitleaks.toml --redact --no-banner --exit-code 0` rodando sem erro de configuração (o relatório pode listar achados a investigar, nunca ignorá-los por regra)
- [ ] 3.3 [AGENTE] Criar `.husky/pre-commit` em shell POSIX, no padrão do `commit-msg`: se `gitleaks` não existir, avisa em stderr e `exit 0`; senão `gitleaks git --staged --redact --no-banner --config .gitleaks.toml`. Verificar com `sh .husky/pre-commit` (sem staged) saindo 0 e, em um clone de teste, um arquivo staged com token falso gerado na hora fazendo o `git commit` falhar
- [ ] 3.4 [AGENTE] Criar `.github/workflows/secret-scan.yml` (workflow próprio, `permissions: contents: read`, `actions/checkout@v4` com `fetch-depth: 0`, binário do gitleaks baixado da release fixada com checagem de checksum) que roda `gitleaks git --log-opts` só no intervalo do PR/push, com `--redact`. Verificar com `yamllint .github/workflows/secret-scan.yml` ou `node -e "require('js-yaml').load(require('fs').readFileSync('.github/workflows/secret-scan.yml','utf8'))"` sem erro, e um PR de teste com token falso falhando o job
- [ ] 3.5 [AGENTE] Coordenar com `enforce-ci-quality-gates`: não editar os workflows que ela altera. Verificar com `git diff --stat -- .github/workflows` mostrando só o arquivo novo

## 4. Permissões do agente (HUMANO aplica)

- [ ] 4.1 [AGENTE] Escrever no PR o patch exato para `permissions.deny` de `.claude/settings.json`: `Read(**/.env)`, `Read(**/.env.local)`, `Read(**/.env.bak)`, `Read(**/.env.docker)`, `Read(**/.env.production)`, `Read(**/.env.staging)`, `Read(**/.env.development)`, `Read(**/.env.test)`. Verificar com o patch presente na descrição do PR
- [ ] 4.2 [HUMANO] Aplicar o patch em `.claude/settings.json` (o agente não altera as próprias permissões). Verificar com `node -e "const d=require('./.claude/settings.json').permissions.deny; console.log(d.filter(x=>/\.env/.test(x)).length)"` imprimindo 8 ou mais, e `bash scripts/check-secret-prevention.sh` saindo 0

## 5. `SECURITY.md` (devops)

- [ ] 5.1 [HUMANO] Informar o canal real de contato de segurança (e-mail ou formulário), o prazo de resposta e o prazo de correção. Verificar com os três dados presentes no PR
- [ ] 5.2 [AGENTE] Em `SECURITY.md`, trocar os exemplos de credencial (linhas 122-124; as linhas 43, 138-144 e ~420 já são obviamente falsas e ficam) por placeholders como `<DEFINA_JWT_SECRET>`, `<USUARIO>:<SENHA>@<HOST>` e `<CHAVE_DO_PROVEDOR>`, e reescrever "Reportar Vulnerabilidades" (~linhas 439-451) com canal, prazos, escopo e "não abra issue pública", sem o domínio de exemplo. Verificar com `gitleaks dir SECURITY.md --redact --no-banner` saindo 0 e `grep -n -E "sk-|secure_pass|feedback\.app" SECURITY.md` vazio

## 6. Validação integrada (devops)

- [ ] 6.1 [AGENTE] Rodar o script da 1.1, o `pre-commit` com token falso e `git status --short` para conferir que nada sensível ficou. Verificar com `bash scripts/check-secret-prevention.sh` saindo 0 e `git status --short` sem arquivos `.env*` reais

## Workflow follow-up

`qa` repete 3.3, 3.4 e 5.2 de forma independente; `devops` registra o que ficou de fora (scan do histórico, bloqueio de
`cat .env` via Bash); arquivar a change só depois de o dono aplicar a 4.2 e revisar (`openspec archive`).
