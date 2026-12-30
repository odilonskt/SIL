---
name: conferir-docs
description: Confere se um documento (README, CLAUDE.md, AGENTS.md, SECURITY.md, docs/) ainda bate com o código. Use quando pedirem "conferir a doc", "o README está certo?", antes de abrir PR que troca ferramenta, comando, caminho ou regra, e depois de editar um desses arquivos. Não serve para revisar código.
allowed-tools: Read, Grep, Glob
---

# Conferir documentação contra o código

Alvo: o arquivo pedido; sem pedido, os documentos tocados ou afetados pela mudança atual.

Para cada afirmação verificável, procure a prova no repositório:

| Afirmação | Onde conferir |
|---|---|
| Comando (`yarn ...`) | `scripts` do `package.json` correspondente |
| Caminho ou arquivo citado | Glob |
| Ferramenta ou versão (Nx, Jest, Node) | `package.json`, `.nvmrc`, arquivo de config |
| Controle de segurança | o código que o aplica (guard, pipe, cipher); citar só o que existe |
| CI, branch protection | `.github/workflows/`, `.github/rulesets/` |
| Variável de ambiente | `packages/backend/src/config/env.schema.ts` |

## Saída

Uma linha por divergência: `arquivo:linha - o documento diz X - o código faz Y (prova: caminho)`.
Termine com o que não deu para conferir pelo repositório (ex.: configuração que só existe no GitHub ou na AWS).
Não edite: quem pediu decide se muda o documento ou o código.

## Teste de disparo

Numa sessão nova na raiz do projeto, digite: `o SECURITY.md está certo?`. A skill `conferir-docs` deve ser carregada.
Não deve disparar em: `revisa este diff do backend` (essa é a `revisao-regras-backend`).

Último resultado (30/12/2026, `claude -p "o SECURITY.md está certo?"`): disparou e leu o arquivo e o código. O caso
negativo não foi rodado.
