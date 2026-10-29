# Linha de base de desempenho (parcial)

> **Docs do Next NÃO foram lidas.** A leitura de `node_modules/next/dist/docs/` (e de `packages/frontend/node_modules/...`)
> foi negada por permissão ao agente executor (2026-10-29). As premissas sobre `next/dynamic`, `next/font` e
> `next analyze` na versão 16.3.5 estão **por confirmar** (tarefa 1.2 aberta).

## O que foi tentado (Next 16.3.5, Windows, worktree `wt-redesign`)

| Passo | Resultado |
|---|---|
| `yarn build` (Turbopack) | Falha: `Symlink [project]/packages/frontend/node_modules is invalid, it points out of the filesystem root`. Causa: `node_modules` do worktree são junctions para o repositório principal. |
| `yarn next build --webpack` | Compila (43 páginas, TypeScript ok). A tabela de rotas do Next 16 **não traz tamanhos**. |
| `yarn next start` sobre o build webpack | Todas as rotas respondem 500: `TypeError: Cannot read properties of undefined (reading 'includes')` em `middleware.js` (módulo `geoip-country` do `src/proxy.ts` empacotado pelo webpack). |
| Ler `.next/` para somar JS por rota | Negado pela regra do projeto (não ler `.next/`); não contornado. |
| Lighthouse | Não instalado (`Get-Command lighthouse` vazio). |
| `next analyze` | Não executado: sem leitura das docs não confirmei o comando; o build Turbopack, que ele exige, falha pelo motivo acima. |

## Valores (JavaScript da primeira carga, LCP, CLS, TBT, top 5)

**Não medidos.** Sem build servível não há bytes nem Lighthouse. Para medir: rodar no repositório principal (onde
`node_modules` é real) `yarn build && yarn start`, depois `next analyze --output --snapshot baseline-before` e
Lighthouse mobile 3x em `/`. A comparação −15% da 7.1 depende disso.

## Observação de código (não é medição)

`h1` do herói fica dentro de `BlurFade` (`initial="hidden"`: `opacity: 0` e `blur(6px)` no HTML do servidor), conforme
`hero-section.tsx`. Verificação por `curl` pendente (servidor não sobe).
