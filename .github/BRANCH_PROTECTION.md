# 🔒 Configuração de Branch Protection para Main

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
  --require-status-checks "Backend CI/CD - Testes e Build" "Frontend CI/CD - Build Produção" "Validação de PR"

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
     - Backend CI/CD - Testes e Build
     - Frontend CI/CD - Build Produção
     - Lint Backend
     - Type Check Backend
     - Lint Frontend
     - Type Check Frontend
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
      "Backend CI/CD - Testes e Build",
      "Frontend CI/CD - Build Produção",
      "Lint Backend",
      "Type Check Backend",
      "Lint Frontend",
      "Type Check Frontend",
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
          - 'Backend CI/CD - Testes e Build'
          - 'Frontend CI/CD - Build Produção'
          - 'Lint Backend'
          - 'Type Check Backend'
          - 'Lint Frontend'
          - 'Type Check Frontend'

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
   - Selecionar `feature/nova-funcionalidade` → `main`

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

---

**Nota**: As configurações específicas podem variar dependendo do plano do GitHub (Free, Pro, Enterprise).
