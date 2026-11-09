# Pipeline do frontend

Do commit à produção: o que roda, onde e quando. O backend tem pipeline à parte ([DEPLOY.md](DEPLOY.md),
[DEPLOY_AWS.md](DEPLOY_AWS.md), issue #55).

## Etapas

| #   | Etapa                                         | Onde roda                                                     | Quando                          | Bloqueia o merge?                            |
| --- | --------------------------------------------- | ------------------------------------------------------------- | ------------------------------- | -------------------------------------------- |
| 1   | Fluxo de branches e commits semânticos        | `pr-validation.yml`                                           | PR                              | só se virar check obrigatório                |
| 2   | Lint do frontend (ESLint)                     | `pr-validation.yml`, consultivo                               | PR                              | não: há erros antigos (ver "Lacunas")        |
| 3   | Type-check e testes (`tsc`, `jest`)           | `pr-validation.yml`                                           | PR                              | só se virar check obrigatório                |
| 4   | Build (`next build`)                          | `pr-validation.yml`                                           | PR                              | só se virar check obrigatório                |
| 5   | Bundle da Cloudflare (OpenNext + `--dry-run`) | `frontend.yml`, job `cloudflare-bundle`                       | PR e push que mexem no frontend | só se virar check obrigatório                |
| 6   | Lighthouse                                    | `frontend.yml`, consultivo                                    | PR e push que mexem no frontend | não                                          |
| 7   | Prévia (versão da branch/PR)                  | Workers Builds ([DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md)) | push em qualquer branch/PR      | não                                          |
| 8   | Produção (build + deploy)                     | Workers Builds                                                | push na `main`                  | não: publica sem esperar os checks do GitHub |
| 9   | Fumaça pós-deploy                             | `yarn smoke:frontend <url>`                                   | depois de publicar              | não                                          |
| 10  | Rollback                                      | painel da Cloudflare ou `wrangler rollback`                   | quando algo quebra              | não                                          |

A etapa 5 existe porque o `next build` (etapa 4) não valida o que a Cloudflare exige: um erro no bundle do Worker só
apareceria na hora de publicar. Ela gera o bundle com `opennextjs-cloudflare build` e roda `wrangler deploy --dry-run`
(sem credencial e sem publicar), e imprime o tamanho do bundle.

A etapa 8 não passa pelo GitHub Actions: o Workers Builds publica a cada push na `main`. Quem impede que código
quebrado chegue lá é o fluxo (`main` só recebe `release/*`) e, quando for configurada, a proteção de branch exigindo os
checks acima ([GO_LIVE.md](GO_LIVE.md) §2).

## Na sua máquina: `yarn ci:frontend`

O mesmo script que o CI usa (`scripts/ci-frontend.sh`). Com o GitHub Actions parado, é a validação que vale.

```bash
yarn ci:frontend                  # verify: lint dos arquivos que mudaram, type-check e testes
yarn ci:frontend lint             # só o lint
yarn ci:frontend build            # next build
yarn ci:frontend cloudflare       # bundle da Cloudflare (OpenNext + wrangler --dry-run)
yarn ci:frontend all              # verify + cloudflare
yarn ci:frontend all --dry-run    # mostra os comandos sem executar
yarn smoke:frontend https://sil-frontend.odilon123c.workers.dev
```

| Variável              | Padrão                                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `LINT_SCOPE`          | `changed` na sua máquina (arquivos do frontend alterados contra `BASE_REF`, mais o que está sem commit); `all` com `CI=true` |
| `LINT_STRICT`         | `0`: no modo `all` o lint só avisa. No modo `changed` os erros sempre reprovam                                               |
| `BASE_REF`            | `origin/develop`                                                                                                             |
| `JEST_WORKERS`        | `1` na sua máquina, `2` com `CI=true`                                                                                        |
| `NEXT_PUBLIC_API_URL` | `https://api.example.com`: aqui só se valida o build; quem publica usa a URL real                                            |

O lint do frontend inteiro leva cerca de 7 minutos e 2 GB de RAM; por isso o padrão local olha só o que mudou.

## Lacunas conhecidas

- **GitHub Actions parado por cobrança** ([GO_LIVE.md](GO_LIVE.md) §2): nenhum job do GitHub roda até resolver. Hoje o
  gate é `yarn ci:frontend` local; a publicação é do Workers Builds, que não depende disso.
- **Lint antigo:** 113 erros de ESLint no frontend (medidos em 09/11/2026 sobre o código-fonte; o comentário antigo do
  `pr-validation.yml` dizia 55). Por isso o lint é consultivo. Zerar, tirar o `continue-on-error` e incluir "Lint" nos
  checks obrigatórios. O ESLint agora ignora `.open-next/` e `.wrangler/`: antes, depois de qualquer build da Cloudflare,
  `eslint .` lia o bundle e somava ~590 erros de parsing.
- **Lighthouse sem configuração:** o job aponta para `packages/frontend/lighthouserc.json`, que não existe no
  repositório, então hoje ele roda sem avaliar nada. Falta decidir os orçamentos (o alvo do
  [PERFORMANCE_CHECKLIST.md](PERFORMANCE_CHECKLIST.md) é LCP < 2,5 s, INP < 200 ms, CLS < 0,1).
- **`prettier --check`** reprova arquivos do frontend por causa das aspas (a raiz manda aspas simples e o código usa
  duplas): não é gate.
- **Proteção de branch** em `main` e `develop` não existe: nenhum check é obrigatório de fato.
- **A etapa `cloudflare` ainda não rodou:** nem aqui (a máquina de desenvolvimento não tem RAM livre para um build
  completo do Next) nem no CI (parado). A primeira execução real vai mostrar o tempo e o tamanho do bundle.
