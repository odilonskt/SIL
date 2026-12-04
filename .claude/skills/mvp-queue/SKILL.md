---
name: mvp-queue
disable-model-invocation: true
description: Roda a fila do MVP por versão (v1, v1.1, v1.2, v1.3, v2...): pega a próxima issue acionável, passa pelo agent-flow (spec -> dev -> QA -> devops -> review) e, ao terminar cada tarefa, chama a próxima. Use quando o usuário pedir para construir o MVP, "pegar todas as issues", "rodar a fila" ou "continuar trabalhando nas versões".
---

Laço do roteador (você, a sessão principal) por cima do `agent-flow`. Subagentes não chamam uns aos outros: quem "chama o
próximo" é este laço. O que não precisa de modelo é script: a fila vem de `node .claude/hooks/triage-issues.js`.

## Laço (uma tarefa por vez; no máximo 3 em paralelo, só de áreas e arquivos sem sobreposição)

1. **Próxima.** `node .claude/hooks/triage-issues.js --next 3` (JSON: número, título, tipo, área, versão). Ordem: versão
   menor primeiro (v1 < v1.1 < v1.2 < v1.3 < v2); na mesma versão, defeito `[qa]`/`[devops]` antes de issue pronta. Já
   estão fora: issue com dono (comentário "Em andamento", PR aberto ou já mergeado que a cita), pergunta ao dono
   (`tipo:decisao`) e bloqueada. Fila vazia: pare e reporte (`--list` mostra o que sobrou e por quê).
2. **Está velha?** Antes de gastar um agente, confira no código se a issue já está resolvida (`grep`/`graphify`, 1 a 3
   leituras): várias foram resolvidas depois de abertas. Resolvida: `gh issue comment <n>` com a evidência
   (arquivo:linha) e volte ao passo 1. Nunca feche a issue (quem fecha é o PR que chega na `main`).
3. **Pegar.** `gh issue comment <n> --body "Em andamento, branch <tipo>/<slug>"`. Um worktree por item em
   `../wt-<slug>` (`git worktree add -b <branch> ../wt-<slug> origin/develop`; empilhe em outra branch só se a issue
   depender de PR ainda não mergeado). Nunca edite o checkout principal nem o worktree de outro agente.
4. **Executar.** Siga `agent-flow` (spec-writer, `backend`/`frontend`, `qa`, `devops`, `reviewer`; `security` e
   `migrations` quando tocar auth, pagamentos, chaves, segredos ou `schema.prisma`). Passe contexto, não conclusões.
   **Valide com `yarn ci:agent all`** (o GitHub Actions pode estar parado: `docs/CI_AGENTES.md`): conflito com a
   `develop`, migrations, tsc, ESLint e jest dos arquivos alterados, e2e do `AppModule`. As etapas pesadas esperam na
   fila e recusam rodar sem RAM; não rode jest por fora dela quando houver outro agente.
5. **Fechar a tarefa.** Com `REVIEW VERDICT: APPROVE` (e `SECURITY VERDICT: PASS` se rodou): abra o PR somente se o
   usuário já autorizou PRs nesta sessão (`Refs #n`, nunca `Closes`; corpo em pt-BR com o que foi e o que NÃO foi
   verificado; depois de abrir, `yarn ci:agent pr --pr <n>` confere o corpo). **Merge só com pedido explícito do usuário.** `BLOCKED`/teto de 2 rodadas dev-QA: comente a pergunta
   objetiva na issue, registre-a no relatório e siga para a próxima (não trave o laço).
6. **Chamar a próxima.** Volte ao passo 1. Pare quando: a fila esvaziar; dois bloqueios seguidos exigirem o dono; o
   usuário mandar parar; ou aparecer erro de limite de uso (429): não relance agentes em cascata, reporte o ponto e
   retome com `SendMessage` ao mesmo agente depois do reset.

## Economia de tokens (o laço roda por horas)
- Modo **econômico** por padrão (ver `AGENTS.md`): mapa antes de ler, só o trecho necessário, sem reler o que acabou de editar.
- Modelo barato onde basta: `verifier` e `revisor` (haiku) para rodar suíte/lint e revisão rápida; `spec-writer` e `qa`
  em sonnet; o modelo forte só em `reviewer`/`security` de auth, pagamentos e segredos.
- Delegue saída volumosa (suítes, lint, builds) ao `verifier`; só os blocos de veredito voltam ao contexto principal.
- Skills são lidas **sob demanda** pelo agente (arquivo ou seção), nunca pré-carregadas inteiras: veja a seção "Skills
  sob demanda" em cada agente. Skills de terceiros novas só entram pinadas em `skills-lock.json`.
- Um relatório final curto por tarefa (≤ 10 linhas); nada de colar diffs nem logs no contexto principal.

## Ritmo contínuo
Para deixar rodando sozinho, combine com `/loop` (sem intervalo = auto-ritmo) e o prompt "rode o skill mvp-queue: pegue
a próxima issue". Cada volta termina o que estiver em andamento antes de pegar outra.
