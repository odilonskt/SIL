# Texto do anúncio por regras (sem IA)

`POST /api/v1/content-templates/auto-copy` monta o texto de um anúncio **por regras**, sem chamar modelo de IA: não gasta
cota do plano, não depende do provedor e a mesma entrada dá sempre o mesmo texto. É a alternativa gratuita e reprodutível
ao `POST /content-templates/ai-generate` (que reescreve o texto com o Claude e pode falhar ou esgotar a cota).

## Uso

```json
POST /api/v1/content-templates/auto-copy
{ "affiliateLinkId": "<uuid do link do usuário>", "platform": "TELEGRAM" }
```

Em vez de `platform`, pode vir `connectionId` (uma conexão do usuário): exatamente um dos dois. Resposta (valores de exemplo):

```json
{
  "text": "🔥 Fone Bluetooth XYZ em oferta!\n\nDe R$ 149,90 por apenas R$ 99,90\n\n👉 https://…",
  "layout": "oferta",
  "charCount": 96,
  "limit": 4096,
  "truncated": false,
  "warnings": []
}
```

Preço, cupom, marketplace e link vêm do banco, do link do próprio usuário (`where: { userId }`): o cliente nunca manda
dado do produto. A assinatura do canal (conexão, senão plataforma) vai ao fim do texto.

## Como o layout é escolhido

Em ordem; vale a primeira regra que casar:

| Layout    | Quando                                                           | Exemplo de conteúdo                 |
| --------- | ---------------------------------------------------------------- | ----------------------------------- |
| `cupom`   | o link tem cupom ativo e dentro do prazo                         | cupom, validade, marketplace e link |
| `oferta`  | preço atual e preço original informados e o original é **maior** | "De R$ 149,90 por R$ 99,90"         |
| `preco`   | só o preço atual (ou o original não é maior que ele)             | nome, preço e link                  |
| `simples` | sem preço válido (ausente, zero, negativo ou inválido)           | nome e link                         |

Cada layout tem 2 ou 3 variantes de redação equivalentes. A variante vem de um hash estável de
`link + layout + canal`: o mesmo link dá o mesmo texto, mas links e canais diferentes não ficam idênticos.

## O que o texto nunca faz

Cada item abaixo tem teste (`utils/deterministic-copy.spec.ts`):

- Só usa os fatos recebidos. Não calcula percentual de desconto (não há desconto verificado, issue #184).
- Não afirma depoimento ("recomendo", "usei"), urgência ou escassez ("corre", "últimas unidades", "tempo limitado") nem
  superlativos: nada disso é verificável aqui. Os presets de `content-template-presets.ts` seguem a mesma regra (teste
  em `content-template-presets.spec.ts`): urgência só pelo prazo real do cupom, nunca depoimento.
- O aviso "(link de afiliado)" vai só no layout de cupom, como já faz `campaigns.service.ts`; nos demais, quem quiser o
  aviso usa a assinatura do canal.

## Limite do canal

O limite vem de `channel-char-limits.ts`. Se o texto passar dele, **só o nome do produto** é encurtado (em fronteira de
palavra, terminando em `…`, sem partir emoji), e `truncated` vem `true` com um aviso. Link e assinatura nunca são
cortados. Se nem um nome de 12 caracteres couber (assinatura enorme, por exemplo), nada é encurtado e `warnings` diz
que o texto passou do limite: quem chama decide.

## Onde está o código

- Motor puro (sem banco nem relógio): `packages/backend/src/modules/content/utils/deterministic-copy.ts`.
- Orquestração: `deterministic-copy.service.ts`, que reaproveita `ContentPreviewService.resolveFacts/resolvePlatform`
  e `ChannelSignatureService.resolveForTarget`.
- Rota: `deterministic-copy.controller.ts`; DTO: `dto/auto-copy.dto.ts`.

## Ainda não usado por

- **Campanhas e composer:** hoje o texto de uma campanha vem do template do usuário. Ligar o motor como "sem template
  escolhido" (composer rápido, #174) e como plano B quando a IA falhar (rascunho #439) são passos seguintes, em PRs à
  parte.
