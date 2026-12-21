# 🔒 Configuração de Branch Protection para Main

## Git Flow: `main` e `develop`

Duas branches protegidas, as mesmas regras de PR e checks nas duas:

- `main`: só aceita PR de `release/*` e `hotfix/*` (produção).
- `develop`: integração; aceita `feat/*`, `feature/*`, `fix/*`, `bugfix/*`, `chore/*`, `docs/*`, `ci/*`, `refactor/*`,
  `test/*`, `perf/*`, `build/*`, `style/*`, `ai/*` e o back-merge de `release/*` e `hotfix/*`.
- O job `branch-flow` (`pr-validation.yml`) faz parte do check **Validação de PR**, obrigatório nas duas.

## Ruleset ativo (fonte da verdade: `.github/rulesets/protect-main-develop.json`)

Vale para `main` e `develop`, sem bypass: exige PR, bloqueia force push e deleção, resolve conversas antes do merge e
exige os checks **Validação de PR** (agrega Fluxo de branches, Versão do Node, Lint, Type Check, Testes e Build) e
**Análise CodeQL**. Sem aprovação mínima de review (um mantenedor só): suba para 1 quando houver mais gente.
Os workflows de IA (Portão Gemini, Evals) continuam rodando e não são exigidos: ficam "skipped" em PR de fork ou
rascunho e travariam o merge.

Reaplicar ou alterar (precisa de admin; o `PUT` substitui o ruleset de mesmo nome):

```bash
id=$(gh api repos/:owner/:repo/rulesets --jq '.[] | select(.name=="protect-main-develop") | .id')
gh api -X PUT repos/:owner/:repo/rulesets/$id --input .github/rulesets/protect-main-develop.json
```

Por que importa: o `deploy.yml` publica o backend (ECS) e o front (Worker `sil` na Cloudflare) a cada push na `main`, com aprovação nos environments. Sem o ruleset, um push
sem CI iria direto para produção.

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
