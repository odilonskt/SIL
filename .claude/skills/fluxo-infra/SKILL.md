---
name: fluxo-infra
disable-model-invocation: true
description: Fluxo de infraestrutura e CI/CD (GitHub Actions, Dockerfile, compose, nginx, AWS ECS, scripts, env). Chama devops, verifier, security, reviewer, pr-writer. Use com /fluxo-infra <tarefa ou issue>.
---

Roteador = sessão principal; regras de cap e veredito em `agent-flow`.

**Docs.** Antes de implementar, o agente da etapa lê a doc oficial na versão do projeto: skills a doc oficial da ferramenta (GitHub Actions, Docker, AWS) via pesquisa-web (ou `pesquisa-web` se não cobrirem). Lib nova ou atualizada: `dependencias` antes de instalar (veredito `BLOCKED` para tudo).

1. `tech-lead` se mexe em deploy, migração em produção ou segredo.
2. `devops` implementa (workflows, Docker, compose, nginx, scripts, `.env*.example`). Nunca faz push, deploy nem toca segredo real.
3. `verifier` (leitura): valida o YAML, `yarn ci:agent <etapa>` (docs/CI_AGENTES.md), build e health. Um passo pesado por vez (skill `teste-leve`).
4. `security` se mexe em permissão do workflow, secret, OIDC/AWS ou imagem base. Ações do GitHub ficam fixadas por SHA.
5. `reviewer`; depois `pr-writer`.

Deploy (`deploy.yml`) e promoção develop -> main são decisões do usuário. Cap: 2 rodadas. Nada de commit, push ou deploy.
