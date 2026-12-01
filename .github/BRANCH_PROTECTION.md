# 🔒 Configuração de Branch Protection para Main

## Git Flow: `main` e `develop`

Duas branches protegidas, as mesmas regras de PR e checks nas duas:

- `main`: só aceita PR de `release/*` e `hotfix/*` (produção).
- `develop`: integração; aceita `feat/*`, `feature/*`, `fix/*`, `bugfix/*`, `chore/*`, `docs/*`, `ci/*`, `refactor/*`,
  `test/*`, `perf/*`, `build/*`, `style/*`, `ai/*` e o back-merge de `release/*` e `hotfix/*`.
- Check obrigatório em ambas, além da lista abaixo: **Fluxo de branches** (job `branch-flow` em `pr-validation.yml`).
- Ative a proteção só depois de criar `develop`; antes disso o check bloqueia PRs de feature para `main`.

Para configurar a proteção da branch `main`, execute os seguintes comandos:

## Via GitHub CLI

```bash
# Exigir reviews antes de merge
gh repo rule create \
  --branch main \
  --require-review-count 1 \
  --require-code-owner-review

# Exigir que todos os testes passem
gh repo rule create \
  --branch main \
  --require-status-checks "Validação de PR" "Lint" "Type Check" "Testes" "Evals (IA)" "Build" "Análise CodeQL"

# Desabilitar force push
gh repo rule create \
  --branch main \
  --no-force-push
```

## Via Web (GitHub)

1. Acesse: **Settings** → **Branches**
2. Clique em **Add rule** e configure para a branch `main`:
   - ✅ Require a pull request before merging
     - ☑️ Require approvals (mínimo 1)
     - ☑️ Require review from Code Owners
     - ☑️ Dismiss stale pull request approvals
   - ✅ Require status checks to pass
     - Fluxo de branches
     - Validação de PR
     - Lint
     - Type Check
     - Testes
     - Build
     - Análise CodeQL
   - ✅ Require branches to be up to date
   - ✅ Require conversation resolution
   - ✅ Require code owner reviews
   - ✅ Require deployment to succeed on the following environments
   - ✅ Restrict who can push to matching branches

3. Clique em **Create**

## Configuração Alternativa via Terraform

```hcl
resource "github_branch_protection" "main" {
  repository_id = github_repository.projeto.id

  pattern          = "main"
  enforce_admins   = true
  require_signed_commits = true

  required_status_checks {
    strict   = true
    contexts = [
      "Validação de PR",
      "Lint",
      "Type Check",
      "Testes",
      "Build",
     ,
      "Análise CodeQL",
    ]
  }

  required_pull_request_reviews {
    required_approving_review_count = 1
    require_code_owner_reviews      = true
    dismiss_stale_reviews           = true
  }

  restrictions {
    users      = ["admin-user"]
    teams      = ["admins"]
  }
}
```

## Configuração em Arquivo de Código (GitHub Enhanced Security)

Se o repositório usar GitHub Advanced Security, você pode usar o arquivo `.github/branch-protection.yml`:

```yaml
branches:
  - name: main
    protection:
      required_pull_request_reviews:
        required_approving_review_count: 1
        require_code_owner_reviews: true
        dismiss_stale_reviews: true

      required_status_checks:
        strict: true
        contexts:
          - 'Validação de PR'
          - 'Lint'
          - 'Type Check'
          - 'Testes'
          - 'Build'
          - 'Análise CodeQL'

      enforce_admins: true
      required_signed_commits: true
      required_linear_history: false
      restrict_who_can_push:
        teams:
          - 'admins'
```

## Verificar Status da Proteção

```bash
# Listar regras de proteção
gh api repos/{owner}/{repo}/rules

# Exemplo:
gh api repos/seu-usuario/projeto-feedback-prod/rules --jq '.[] | select(.target=="branch")'
```

## Fluxo de Trabalho Esperado

1. **Criar Feature Branch**:

   ```bash
   git checkout -b feature/nova-funcionalidade
   ```

2. **Fazer Commits**:

   ```bash
   git commit -m "feat: nova funcionalidade"
   ```

3. **Push para Remote**:

   ```bash
   git push origin feature/nova-funcionalidade
   ```

4. **Abrir Pull Request**:
   - Ir para GitHub
   - Clicar em "New Pull Request"
   - Selecionar `feature/nova-funcionalidade` → `develop` (só `release/*` e `hotfix/*` vão para `main`)

5. **Testes Automáticos Executam**:
   - Backend tests
   - Frontend build
   - Lint
   - Type checking

6. **Revisar e Aprovar**:
   - Um reviewer aprova a PR
   - Todos os status checks passam

7. **Fazer Merge**:
   - Clicar em "Squash and merge" ou "Create a merge commit"
   - A branch será deletada automaticamente

## Políticas Importantes

- ❌ **NENHUM push direto para `main`** é permitido
- ❌ **NENHUM force push** é permitido para `main`
- ✅ **TODO merge para `main` deve vir de um Pull Request**
- ✅ **TODOS os testes devem passar antes do merge**
- ✅ **UM aprobador mínimo é necessário**
- ✅ **Commits devem ser assinados digitalmente** (recomendado)

> `Testar Backend` (e2e) e `Lighthouse` só rodam quando o pacote muda (check obrigatório ficaria pendente em
> outros PRs): fora da lista. `Auditoria de dependências` e `Revisão de dependências` são consultivas.

---

**Nota**: As configurações específicas podem variar dependendo do plano do GitHub (Free, Pro, Enterprise).
