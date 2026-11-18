## Why

O modo assistido (`WHATSAPP_ASSISTED`, `wa.me`) não publica sozinho, e a API oficial não alcança grupos que o afiliado
já tem (`docs/WHATSAPP_LIMITES.md`). O dono decidiu em 2026-11-18 abrir **uma exceção** à regra "só API oficial":
publicar em grupos de WhatsApp pelo canal por QR Code do **Omni Z-API** (não oficial), opt-in com termo de risco, para
clientes divulgarem produtos de afiliado em grupos onde o número é administrador e só administradores falam.

## What Changes

- Plataforma `WHATSAPP_ZAPI` e módulo `modules/zapi/` em camadas (`domain`, `application`, `infrastructure`,
  `presentation`), com portas para gateway do Omni, guarda de envio, conexões e aceite.
- **Rotas só da Z-API** em `/zapi`: aceite do termo, limites, pareamento por QR Code, conectar/listar/verificar/remover.
  `POST /automation/connections` com `WHATSAPP_ZAPI` passa a responder 400.
- **Regra de grupo por declaração**: o Omni não expõe lista de grupos, admins nem configuração do grupo (docs:
  "não suportado"/"em desenvolvimento"), então o cliente declara que o número é admin e que só admins falam; a data fica
  na credencial e sem ela o publisher recusa. Decisão do dono (a versão anterior verificava pela Z-API clássica).
- Limites anti-banimento em todo envio: silêncio 22h-7h (Brasília), teto diário por plano, aquecimento, teto por hora,
  intervalo mínimo com jitter; falha fechado.
- Schema: `WHATSAPP_ZAPI`, `Plan.maxZapiSendsPerDay` (default 0), `ZapiConsent`, migration nova; variáveis `ZAPI_*`.
- `SocialPublisher.publish` ganha o terceiro argumento opcional `{ userId, connectionId }`.
- Tela `/bots/whatsapp` (QR Code), termos (`/terms`, seção 13) e `docs/ZAPI_WHATSAPP_GRUPOS.md`; `CLAUDE.md` registra a exceção.

## Fora de escopo (não decidido aqui)

- Catálogo Start/Plus/Pro/Master (novo tier + Stripe); distribuição automática de lote ao longo do dia; canal revendido;
  **monitor de grupos** (lê conversa de terceiros: continua proibido); verificação real do grupo (depende do Omni).
- Valores de `maxZapiSendsPerDay` por plano são provisórios: decisão do dono.

## Impact

Backend: `modules/zapi/**`, `automation` (registry, módulo, `dispatch`), `shared/plan-access`, `content/channel-char-limits`,
`config/env.schema.ts`, `prisma/schema.prisma` + migration + seed. Frontend: `components/zapi`, `app/bots/whatsapp`, texto
de `/terms`. Docs e regras BR-CHAN-016/017.
