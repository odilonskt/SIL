## Why

O modo assistido (`WHATSAPP_ASSISTED`, `wa.me`) não publica sozinho, e a API oficial não alcança grupos que o afiliado
já tem (`docs/WHATSAPP_LIMITES.md`). O dono decidiu em 2026-11-18 abrir **uma exceção** à regra "só API oficial":
publicar em grupos de WhatsApp pela Z-API (não oficial), opt-in com termo de risco, para clientes divulgarem produtos
de afiliado em grupos onde o bot é administrador e só administradores falam.

## What Changes

- Plataforma `WHATSAPP_ZAPI` e módulo `modules/zapi/` em camadas (`domain`, `application`, `infrastructure`,
  `presentation`), com portas para gateway da Z-API, guarda de envio, conexões e aceite.
- **Rotas só da Z-API** em `/zapi`: aceite do termo, limites, descoberta de grupos, conectar/listar/verificar/remover.
  `POST /automation/connections` com `WHATSAPP_ZAPI` passa a responder 400.
- Regra de grupo: o número da instância é admin **e** `adminOnlyMessage` é verdadeiro, ao conectar e antes de cada envio.
- Limites anti-banimento em todo envio: silêncio 22h-7h (Brasília), teto diário por plano, aquecimento, teto por hora,
  intervalo mínimo com jitter, atrasos aleatórios; falha fechado.
- Schema: valor de enum, `Plan.maxZapiSendsPerDay` (default 0), tabela `ZapiConsent`. Variáveis `ZAPI_*`.
- `SocialPublisher.publish` ganha o terceiro argumento opcional `{ userId, connectionId }`.
- Termos (`/terms`, seção 13) e documentação (`docs/ZAPI_WHATSAPP_GRUPOS.md`); `CLAUDE.md` registra a exceção.

## Fora de escopo (não decidido aqui)

- Tela do cliente; catálogo Start/Plus/Pro/Master (novo tier + Stripe); distribuição automática de lote ao longo do dia;
  instância revendida; **monitor de grupos** (lê conversa de terceiros: continua proibido).
- Valores de `maxZapiSendsPerDay` por plano são provisórios: decisão do dono.

## Impact

Backend: `modules/zapi/**`, `automation` (registry, módulo, `dispatch`), `shared/plan-access`, `content/channel-char-limits`,
`config/env.schema.ts`, `prisma/schema.prisma` + migration + seed. Frontend: texto de `/terms`. Docs e regras BR-CHAN-016/017.
