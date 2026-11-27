---
name: perf-qa
disable-model-invocation: true
description: "QA de rendimiento front-end y back-end: valida con evidencia las 31 mejoras de performance (skeletons, WebP/AVIF, N+1, Redis, índices, OpenTelemetry, CWV, etc.). Usar con /perf-qa, 'validar mejoras de performance', 'checklist de rendimiento', 'QA de performance'."
---

# /perf-qa

Valida las 31 mejoras de rendimiento. **Solo lee y reporta**; no edita código del proyecto.

## Uso
`/perf-qa [front|back|all] [ids]` — ej. `/perf-qa front 04,15`, `/perf-qa back 08`. Sin args = `all`.
Raíz del proyecto: la carpeta con `packages/backend` (NestJS+Prisma+BullMQ+ioredis) y `packages/frontend` (Next+React+TanStack Query). Si el stack difiere, adapta las rutas.

## Reglas de evidencia
- Cada ítem termina en **PASS / FAIL / N/A**. PASS exige evidencia citada: `archivo:línea`, salida de comando o métrica. Sin evidencia = FAIL.
- Herramienta o dependencia ausente = FAIL (reportar como hallazgo); no instalar nada en el proyecto.
- Comandos que mutan estado o requieren la app en marcha: pedir confirmación antes. Nunca contra producción.
- Delegar si ayuda: `agent-skills:web-performance-auditor` (FE/CWV), `API Tester` (BE), `Test Automation Engineer` (e2e). Lanzar en paralelo FE y BE.

## Economia de tokens (obrigatório)
- Use o mapa do código antes de abrir arquivos: `graphify query/explain` (ver CLAUDE.md). Nunca leia `graphify-out/graph.json`.
- Rode só os ids pedidos; sem args, delegue FE e BE a subagentes e receba só a tabela (≤5 linhas por ítem).
- Grep com `output_mode: count` ou `files_with_matches` e `head_limit` ≤20; leia só o trecho (`offset/limit`) que prova o ítem.
- Não cole saída de comando: cite `arquivo:linha` ou 1 linha da métrica. Ignore `docs/archive/`, `node_modules`, `.next`.
- Pare no primeiro contra-exemplo de um FAIL; um PASS precisa de 1 evidência, não de varredura completa.
- Ítens que exigem app rodando (06, 09, 27, 31): agrupar numa única execução e só se o usuário confirmar.

## Checklist

| # | Capa | Verificar | PASS si | Cómo |
|---|------|-----------|---------|------|
| 01 | FE | Skeletons de carga | existe `loading.tsx`/componente Skeleton en rutas con fetch | Glob `**/loading.tsx`, Grep `Skeleton` |
| 02 | FE | WebP/AVIF | `images.formats` incluye avif/webp y se usa `next/image` | Grep `next.config.*`, `<img ` crudos |
| 03 | FE | Sin llamadas duplicadas | fetch vía `useQuery` con keys estables; sin `fetch` en `useEffect` | Grep `useEffect.*fetch`, `queryKey` |
| 04 | FE | Debounce búsqueda/autocomplete | input de búsqueda con debounce | Grep `debounce\|useDebounce`; jest con fake timers |
| 05 | BE+FE | Paginación | `take/skip` o cursor + límite máx en DTO; `useInfiniteQuery`/paginador | Grep `findMany` sin `take`, DTO `@Max` |
| 06 | Infra | CDN para estáticos | assets servidos desde host CDN (`assetPrefix`/URLs) | `next.config`, `curl -sI <asset>` (header `via`/`cf-`) |
| 07 | BE | Tareas lentas en cola | BullMQ para envíos/IA/dispatch, no inline en controllers | Grep `Queue\|@Processor`, `modules/automation` |
| 08 | BE | Sin N+1 | no hay `await` de query dentro de loops/`map`; usa `include`/`in` | Grep `for.*await.*prisma`; log `query` y contar por request |
| 09 | Infra | Brotli/Gzip | `Content-Encoding: br\|gzip` en HTML/JS/JSON | `curl -sIH 'Accept-Encoding: br,gzip' <url>`; Grep `compression` |
| 10 | BE | Redis cachea lo caliente | lecturas frecuentes con get/set + TTL e invalidación | Grep `redis.get\|cache` en services de listados/analytics |
| 11 | FE+BE | Sin deps sin uso | `depcheck` limpio o justificado | `npx depcheck` por paquete |
| 12 | BE | Timeout a APIs externas | cada llamada saliente con `AbortSignal.timeout`/`timeout` | Grep `fetch(\|axios` en `AiContentService`, social, webhooks |
| 13 | BE+FE | IA en streaming | SSE/`ReadableStream` en generación de contenido | Grep `text/event-stream\|stream:\s*true\|ReadableStream` |
| 14 | FE | Optimistic UI | mutaciones con `onMutate` + rollback | Grep `onMutate` |
| 15 | FE | Lazy en imágenes offscreen | `next/image` sin `priority` salvo LCP, o `loading="lazy"` | Grep `priority`, `<img` |
| 16 | BE+FE | Peticiones en paralelo | independientes con `Promise.all`/`allSettled` | Grep `await` consecutivos independientes |
| 17 | BE | Índices | cada `where`/`orderBy` frecuente tiene `@@index` | Leer `schema.prisma` vs services; `EXPLAIN ANALYZE` |
| 18 | BE | OpenTelemetry | `@opentelemetry/*` instalado e inicializado antes de Nest | package.json, `main.ts`/`instrumentation` |
| 19 | Infra | Servidor cerca de la DB | misma región/red en compose o config cloud | `docker-compose.prod.yml`, latencia `SELECT 1` |
| 20 | FE | SSR/SSG | páginas públicas son Server Components/ISR, `'use client'` mínimo | Grep `'use client'`, `revalidate`, `generateStaticParams` |
| 21 | FE | Terceros diferidos | `next/script strategy="afterInteractive\|lazyOnload"` | Grep `<script`, `next/script` |
| 22 | FE | Split por página | `next/dynamic` en componentes pesados; bundle por ruta razonable | Grep `dynamic(`; `next build` tabla de First Load JS |
| 23 | FE | Listas largas virtualizadas | `react-window`/`@tanstack/react-virtual` en listas >100 | Grep deps y uso |
| 24 | BE | Sin SELECT * | `findMany/findFirst` con `select` en tablas anchas | Grep `findMany(` sin `select` |
| 25 | BE | Pool de conexiones | límite de pool configurado (`connection_limit`/adapter pool) | `DATABASE_URL`, `PrismaService` |
| 26 | FE | Sin re-renders inútiles | `memo`/`useMemo`/`useCallback` donde hay listas/context pesado | React Profiler vía Chrome MCP; Grep |
| 27 | Infra | Cache de estáticos | `Cache-Control: public, max-age=31536000, immutable` en `/_next/static` | `curl -sI` |
| 28 | Infra | Balanceo | ≥2 réplicas + proxy/LB | `docker-compose.prod.yml` (`replicas`, nginx/traefik) |
| 29 | FE | Fuentes propias, pocos pesos | `next/font`; ≤3 pesos; sin `<link>` a Google Fonts | Grep `next/font`, `fonts.googleapis` |
| 30 | FE | RUM | `web-vitals`/`useReportWebVitals` enviando a un backend | Grep |
| 31 | FE | Móvil y red lenta | Lighthouse mobile en Slow 4G: LCP<2.5s, INP<200ms, CLS<0.1 | `npx lighthouse <url> --preset=perf --form-factor=mobile`, o Chrome MCP con throttling |

## Reporte final
1. Tabla de 31 filas (o las pedidas): `# · estado · evidencia`.
2. Resumen: totales PASS/FAIL/N/A, FAIL ordenados por impacto (backend N+1/índices/timeouts y CWV primero).
3. Top 3 acciones recomendadas y qué **no** se pudo verificar (app no levantada, sin red, etc.).
