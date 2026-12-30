# AGENTS.md

Ponto de entrada para qualquer ferramenta de IA (Codex, Cursor, Copilot, Gemini, Claude Code...). O Claude Code lê o
`CLAUDE.md`, que importa este arquivo; as outras ferramentas leem este arquivo. A fonte das regras é uma só: **`CLAUDE.md`** (seções
"What this is" e "Rules that always apply") e `packages/backend/CLAUDE.md`, `packages/frontend/CLAUDE.md`. Leia como
Markdown comum; ignore o que for específico do Claude Code (subagentes, hooks, `.claude/settings.json`).

## Comandos e mapa

- Comandos: `CLAUDE.md` seção "Commands"; ambiente: `docs/DEVELOPMENT.md`. `yarn lint` reescreve arquivos: para só
  checar use `yarn --cwd packages/backend lint:check`.
- Índice dos docs: `docs/README.md` (ignore `docs/archive/`). Specs: `openspec/`.
- Nunca leia nem edite `.env*` reais, `yarn.lock`, migrations já criadas; nunca commite em `main`/`develop`.
- Revisão de PR: `.claude/skills/revisao-regras-backend/SKILL.md` é um checklist em Markdown, usável por qualquer ferramenta.

## Modos de economia de tokens

Escolha o modo pelo risco da tarefa; o usuário pode pedir um explicitamente ("modo econômico").

| Modo | Quando | Como |
| --- | --- | --- |
| **econômico** | Ajuste pequeno, texto, doc, 1-2 arquivos | Mapa antes de ler (`graphify explain/query` se existir; senão `grep`); leia só o trecho necessário; não releia o que acabou de editar; não abra `dist/`, `generated/`, `docs/archive/`, lockfiles; resposta em até ~10 linhas; revisão com o agente `revisor` (modelo barato). |
| **padrão** | Feature ou bug em um pacote | Leia o `CLAUDE.md` do pacote, rode type-check e o spec mais próximo, delegue trabalho grande de um pacote ao agente do pacote. |
| **profundo** | Auth, pagamentos, chaves/segredos, canais, migrations, multi-pacote | Leitura completa dos arquivos ligados, `reviewer` + `security` (e `migrations` se tocar `schema.prisma`), testes de caminho de erro. |

Regras de qualquer modo: peça só a decisão que muda o resultado, não repita contexto já estabelecido, e diga o que não
foi verificado.
