## Context

Hoje o frontend não envia nenhum evento de uso e o backend não recebe nenhum. Quem limita o consumo é o
`PlanAccessService` (gerações de IA por mês e por minuto, links, publicações e requisições de API). O cliente só deve
exibir esses números e nunca recalcular regra de plano.

## Decisions

### D1. Contrato de eventos (backend, dependência bloqueante)
`POST /api/v1/events`, `@Public` (para aceitar visitante anônimo com consentimento, se a Pergunta 2 for aprovada; senão,
autenticado), com throttling nos dois throttlers (`packages/backend/CLAUDE.md`) e resposta `202` sem corpo.

```json
{
  "sessionId": "uuid-v4",
  "events": [
    { "name": "page_view", "at": "2026-11-06T12:00:00.000Z", "props": { "route": "/products/[id]" } },
    { "name": "feature_used", "at": "...", "props": { "feature": "ai_generate_copy" } },
    { "name": "button_clicked", "at": "...", "props": { "buttonId": "hero_cta_register" } },
    { "name": "form_completed", "at": "...", "props": { "formId": "product_create", "success": true } }
  ]
}
```

Regras do servidor (que o cliente não substitui):
- No máximo 20 eventos e 8 KB por lote. `name` e cada chave de `props` vêm de uma lista fechada no servidor. Valores são
  só enum, booleano ou inteiro pequeno. Qualquer outro campo é descartado. `route` precisa casar com um padrão conhecido.
- `userId` vem **só** do cookie de sessão, se houver. Nunca do corpo. O IP não é gravado. O `User-Agent` vira só a família
  do navegador.
- O servidor é quem conta e agrega. A contagem do cliente não é confiável e não é usada.
- Retenção e exclusão: os eventos com `userId` são apagados junto com a conta (cascata). O prazo depende da Pergunta 3.

### D2. Contrato de consumo (backend, dependência bloqueante)
`GET /api/v1/usage/me` (autenticado, escopo `userId` do token), calculado no `PlanAccessService`:

```json
{
  "period": { "start": "2026-11-01T00:00:00Z", "end": "2026-12-01T00:00:00Z" },
  "metrics": [
    { "key": "aiGenerations", "used": 7, "limit": 10 },
    { "key": "affiliateLinks", "used": 40, "limit": 100 },
    { "key": "publications", "used": 3, "limit": null },
    { "key": "apiRequests", "used": 0, "limit": 1000 }
  ],
  "aiTokens": { "input": 5120, "output": 2048 }
}
```

`limit: null` significa ilimitado. `aiTokens` é opcional e só existe se a Pergunta 4 aprovar gravar os tokens da resposta
do SDK. O cliente calcula só `used / limit` para desenhar a barra e escolher o limiar. Não deriva nem estima nenhum outro
valor.

### D3. Sessão anônima no cliente
`session_id` é `crypto.randomUUID()` em `sessionStorage` (`sil-analytics-session`, com `lastActivityAt`). É renovado
depois de 30 min sem atividade e não sobrevive ao fechar a aba. Não é cookie: não vai em toda requisição nem é lido pelo
servidor fora do corpo do evento. O cliente nunca o liga a e-mail ou id.

### D4. Consentimento
`sil-consent` em `localStorage`: `{ analytics: boolean, version: 1, at: ISO }`. Não é sensível e fica na lista permitida
de `harden-frontend-session-state` D6. Sem registro ou com `version` antiga, o banner aparece. Com GPC
(`navigator.globalPrivacyControl === true`), a recusa é presumida e o banner não pede aceite. Revogar apaga a fila e o
`session_id` e para o envio na hora. Prova de consentimento no servidor (registro auditável) é uma decisão em aberto, que
entra junto com a Pergunta 1.

### D5. Envio
`track()` só enfileira (fila máxima de 50, os mais antigos saem). A fila é enviada a cada 10 s, ao atingir 20 eventos e em
`visibilitychange` → `hidden`, via `lib/api.ts` com `keepalive`. Em falha, há uma única nova tentativa no próximo ciclo e
depois o lote é descartado. Nunca lança erro e nunca bloqueia a UI. O `page_view` é disparado pela mudança de
`usePathname()` com o caminho normalizado: segmentos dinâmicos viram `[id]`, e a query e o hash são removidos.

### D6. Limiares do medidor
| Faixa | Visual | Anúncio |
|---|---|---|
| < 50% | barra neutra | — |
| ≥ 50% | informativo | uma vez por período |
| ≥ 75% | `warning` | uma vez |
| ≥ 90% | `warning` + texto "quase no limite" | uma vez |
| ≥ 100% | `destructive` + link para `/settings/billing` | uma vez |

O anúncio usa a `LiveRegion` existente, só quando a faixa sobe. O polling não repete o anúncio. Cor sempre acompanhada de
texto e ícone.

## Risks / Trade-offs
- Sem o backend (D1, D2), a fase 2 do frontend fica bloqueada: o cliente pode ser entregue desligado (`ENABLE_ANALYTICS=false`)
  e o medidor oculto. Isso é aceitável para não segurar o resto.
- Bloqueadores de anúncio podem barrar `/events`. Os números do servidor ficam subcontados, nunca inflados.
- O banner novo afeta CLS da Landing: renderizá-lo em camada fixa no rodapé, fora do fluxo.

## Migration Plan
Backend primeiro (outra change: eventos, consumo e, se aprovado, a migration de tokens). Depois o frontend com a chave
desligada, então o banner, e só por fim a chave ligada em produção. Rollback: `NEXT_PUBLIC_ENABLE_ANALYTICS=false`
(rebuild) e o medidor oculto quando `/usage/me` responde 404.
