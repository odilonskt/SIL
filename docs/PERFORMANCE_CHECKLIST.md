# ⚡ Checklist de Performance (31 melhorias) e Escopo MVP

Complementa [PERFORMANCE.md](./PERFORMANCE.md). Validação com evidência: skill `/perf-qa` (`~/.claude/skills/perf-qa/SKILL.md`).

Stack: backend NestJS + Prisma + BullMQ + ioredis; frontend Next 16 + React 19 + TanStack Query.

## Escopo MVP (14 itens, maior impacto / menor custo)

| Issue | # | Melhoria | Camada | Critério de aceite |
|---|---|---|---|---|
| M1 | 08 | Corrigir consultas N+1 | BE | Nenhum `await` de query em loop nos services; contagem de queries por request medida |
| M2 | 24 | Sem `SELECT *` (usar `select`) | BE | `findMany/findFirst` das listagens principais com `select` |
| M3 | 17 | Índices nas consultas comuns | BE | `@@index` para cada `where/orderBy` frequente; `EXPLAIN` sem seq scan |
| M4 | 05 | Paginar resultados da API | BE+FE | `take`+cursor/skip, limite máximo no DTO |
| M5 | 12 | Timeout em APIs externas | BE | Toda chamada saída (IA, social, webhooks) com timeout |
| M6 | 07 | Tarefas lentas em fila (BullMQ) | BE | Envio/IA/dispatch fora do ciclo da request |
| M7 | 10 | Cache Redis dos dados mais lidos | BE | TTL + invalidação em listagens/analytics |
| M8 | 25 | Pool de conexões | BE | Limite de pool configurado e documentado |
| M9 | 09 | Compressão Brotli/Gzip | Infra | `Content-Encoding` em HTML/JS/JSON |
| M10 | 27 | Cache de estáticos no navegador | Infra | `immutable` em `/_next/static` |
| M11 | 01 | Skeletons de carregamento | FE | `loading.tsx`/Skeleton nas rotas com fetch |
| M12 | 03+04 | Sem chamadas duplicadas + debounce na busca | FE | Fetch via `useQuery`; busca com debounce |
| M13 | 02+15 | Imagens WebP/AVIF + lazy loading | FE | `images.formats` + `next/image` |
| M14 | 31 | Teste em celular e rede lenta | FE | Lighthouse mobile: LCP<2.5s, INP<200ms, CLS<0.1 |

## Pós-MVP

06 CDN · 11 deps sem uso · 13 streaming de IA · 14 Optimistic UI · 16 paralelismo · 18 OpenTelemetry · 19 servidor próximo ao DB · 20 SSR/SSG · 21 scripts de terceiros · 22 split por página · 23 virtualização · 26 re-renders · 28 balanceamento · 29 fontes próprias · 30 RUM

## Validação

`/perf-qa all` gera a tabela PASS/FAIL/N/A com evidência (`arquivo:linha`, comando ou métrica). Rodar antes de cada release.
