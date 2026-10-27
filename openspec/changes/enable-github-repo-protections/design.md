## Limitação do plano (o fato que decide tudo)

O repositório é **privado** e pertence a uma **conta de usuário** no plano gratuito. Verificado em 2026-10-27:

| Recurso | Resultado |
| --- | --- |
| Proteção de branch clássica (`branches/main/protection`) | 403, "Upgrade to GitHub Pro or make this repository public" |
| Rulesets (`rulesets`, `rules/branches/main`) | 403, mesma mensagem |
| Secret scanning (`secret-scanning/alerts`) | 404, "Secret scanning is disabled on this repository" |
| Dependabot alerts (`vulnerability-alerts`) | 204, ativo; há alerta aberto |
| `dependabot.yml` (atualizações de versão) e `CODEOWNERS` como arquivo | funcionam sem pagar; só a **exigência** de review de code owner depende de proteção de branch |

Consequência: nada que o agente faça em arquivos fecha a lacuna principal (impedir push direto e force-push na `main`).
Só o dono decide e liga. O que o agente entrega reduz o dano (donos de código, atualizações automáticas, documentação
honesta) e prepara a ativação (nomes de checks corretos).

## Decisão do dono: caminho para ter proteção

Estado da decisão: **PENDENTE**. Preencher o registro no fim desta seção.

| Opção | Prós | Contras |
| --- | --- | --- |
| A. GitHub Pro na conta (ou mover para uma organização em plano pago) | habilita proteção de branch e rulesets em repositório privado; custo baixo | custo recorrente; secret scanning/push protection em repositório privado seguem dependendo do produto de segurança pago do GitHub (a confirmar em Settings > Code security) |
| B. Tornar o repositório público | proteção e secret scanning gratuitos para repositório público | **não fazer antes** de rotacionar os segredos e decidir a purga do histórico (`rotate-leaked-env-secrets`): o histórico com o segredo antigo ficaria visível ao mundo; expõe também todo o código e o `.claude/` |
| C. Ficar no plano atual e compensar | zero custo | não impede push direto nem force-push; compensações: `add-secret-leak-prevention` (hook e CI), `enforce-ci-quality-gates`, disciplina de PR, e o `ai-task.yml` abrindo PRs em vez de commitar na `main` |

Recomendação do spec-writer (não vinculante): **A**, depois de `enforce-ci-quality-gates` (para que os checks exigidos
sejam reais). Não escolher B enquanto a decisão sobre o histórico estiver pendente.

Conjunto mínimo de regras quando houver proteção (adaptado às restrições deste repositório):

- Exigir pull request para `main`. Aprovações: um mantenedor único não consegue aprovar o próprio PR; exigir 1 aprovação
  trava o fluxo. Usar 0 aprovações enquanto houver um só mantenedor, ou permitir bypass do administrador, e subir para 1 quando
  houver segunda pessoa (aí ligar também "Require review from Code Owners", que passa a ter efeito por causa do `CODEOWNERS`).
- Exigir checks **que rodam em todo PR para `main`**: hoje só `Validar Pull Request` (`pr-validation.yml`, sem filtro de
  `paths`). `Testar Backend`, `Lint Backend`, `Type Check Backend`, `Build Frontend (Produção)`, `Lint Frontend`,
  `Type Check Frontend` e `Testar e Compilar MCP` têm filtro de `paths` em `pull_request`; exigi-los travaria PRs que não
  tocam aquele pacote ("Expected" eterno). Para exigi-los, uma change futura precisa tirar o filtro de `paths` ou criar um
  job agregador sem filtro (`ci-ok`) que dependa deles. Nomes de check são nomes de **job**, não de workflow.
- Bloquear force-push e exclusão da `main`.
- Não exigir "deployment to succeed" (não há `environment:` nos workflows) nem commits assinados (ninguém assina hoje).

## `CODEOWNERS`

Dono único (o dono do repositório). Regra padrão `*` mais regras explícitas para os caminhos sensíveis, de modo que um
segundo mantenedor futuro possa ser adicionado só em alguns caminhos. Sem proteção de branch, o arquivo apenas documenta e,
conforme o plano, solicita review automaticamente (a confirmar); a exigência vem com a proteção.

## `dependabot.yml`: arquivo compartilhado entre três changes

`harden-github-actions` (ecossistema `github-actions`), `fix-dependency-vulnerabilities` (`npm`) e esta change (`docker`
e o estado final) editam o mesmo arquivo. Regra: quem chegar primeiro cria; os outros acrescentam a sua entrada e não
reescrevem o arquivo. O estado final é validado pelo `scripts/check-repo-protections.sh`. `docker` aponta para
`/packages/backend` e `/packages/frontend` (onde estão os Dockerfiles). Tags de imagem em `docker-compose*.yml` (por
exemplo o `nginx` fixado por `harden-containers-and-nginx`) são cobertas por um ecossistema separado do Dependabot
(`docker-compose`), deixado de fora para não aumentar o ruído de PRs; reavaliar depois.

## Registro das decisões do dono

- Caminho (A, B ou C): ____ , data: ____
- Secret scanning e push protection (ligar / não ligar / indisponível no plano): ____ , data: ____
- Proteção aplicada em (data) com os checks: ____
