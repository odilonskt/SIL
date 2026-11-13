## Context

`dispatch(salesPostId)` (`automation/sales-posts.service.ts`) lê os destinos `SCHEDULED`, resolve o publisher pela
plataforma da conexão (`PublisherRegistryService.resolve`, um `Record<SocialPlatform, SocialPublisher>` exaustivo),
publica e grava cada destino como `SENT` ou `FAILED` (ou mantém `SCHEDULED` para retry). Sem destino pendente, o post
fecha `SENT` se todos os destinos estão `SENT`, senão `FAILED`. Destino e post usam o mesmo enum `SalesPostStatus`,
com transições em `sales-post-transitions.ts`.

## Decisions

### D1. O que a API oficial permite (verificado em 2026-11-09)

| Caso | Situação | Fonte |
|---|---|---|
| Mensagem para **um número** que optou por receber (Cloud API) | Pode. É o `WhatsAppPublisher` de hoje | Cloud API, `POST /<PHONE_NUMBER_ID>/messages` |
| Postar nos **grupos que o afiliado já tem** | Não pode. A Groups API não entra em grupo existente | Groups API (abaixo) |
| Grupos **criados pela empresa** via Groups API | Depende: exige Official Business Account (OBA); até **8 participantes** por grupo; entrada só por link de convite; 10.000 grupos por número; sem mensagens interativas nem de comércio; indisponível para números do app WhatsApp Business | [Groups API](https://developers.facebook.com/documentation/business-messaging/whatsapp/groups/) |
| Postar em **canais** do WhatsApp | Não pode. Não há API oficial; os serviços que oferecem (Whapi, WAHA) automatizam o WhatsApp Web | Busca em 2026-11-09: nenhuma página da Meta; só provedores não oficiais |
| Mensagem pronta pelo **link "clique para conversa"** | Pode. `https://wa.me/?text=<texto codificado em URL>` abre o WhatsApp do usuário com a lista de conversas para ele escolher e enviar | [Central de Ajuda do WhatsApp](https://faq.whatsapp.com/5913398998672934) |

Conclusão: grupos de divulgação têm centenas de membros e já existem, então a Groups API não serve. Fica fora o
publisher `whatsapp-groups` (item 3 da issue), e o caminho permitido é o modo assistido.

### D2. Plataforma nova `WHATSAPP_ASSISTED`, não um flag na conexão

O registry e `CHANNEL_CHAR_LIMITS` são `Record<SocialPlatform, …>`: um valor novo faz o `tsc` apontar cada lugar que
precisa decidir o comportamento. O publisher assistido não faz chamada de rede e devolve
`{ success: true, assisted: true }`. O `dispatch` continua sem `if (platform === …)`: ele traduz o resultado.
`credential` continua obrigatório no modelo; para esta plataforma a conexão grava `{}` criptografado, e o DTO aceita
credencial vazia só para ela. O limite de texto é o do WhatsApp (4096).

Alternativa descartada: `SocialConnection.deliveryMode`. É mais genérico, mas espalha um `if` no `dispatch` e
nenhum outro canal pede isso hoje.

### D3. Estados e transições

```
destino:  SCHEDULED --dispatch (assisted)--> ASSISTED --confirm-sent--> SENT
post:     SCHEDULED --dispatch--> ASSISTED (algum destino ASSISTED, nenhum SCHEDULED)
          ASSISTED  --último confirm-sent--> SENT   (todos SENT)
          ASSISTED  --último confirm-sent--> FAILED (algum destino FAILED)
```

- `SCHEDULED` ganha `ASSISTED`; `ASSISTED` vai só para `SENT` (destino) ou `SENT`/`FAILED` (post, agregado).
- Na agregação do `dispatch`, sem `SCHEDULED` pendente: se há destino `ASSISTED`, o post fica `ASSISTED`; senão, a
  regra de hoje (todos `SENT` → `SENT`, senão `FAILED`).
- `confirm-sent` é compare-and-set: `updateMany({ where: { id: targetId, salesPostId, status: 'ASSISTED',
  salesPost: { userId } }, data: { status: 'SENT', sentAt } })`. Zero linhas → 404 (não é do usuário ou não existe)
  ou 409 (não está `ASSISTED`), sem revelar posts de outros usuários. Depois, a mesma agregação fecha o post.
- Não há "descartar" nesta change: o destino assistido sem confirmação fica `ASSISTED`.

### D4. Deep link

`waMeUrl = 'https://wa.me/?text=' + encodeURIComponent(texto)`. `encodeURIComponent` codifica em UTF-8 (emoji),
`\n` vira `%0A` e `&` vira `%26`. O texto é `target.message ?? salesPost.message`, o mesmo que um publisher
receberia, já com o `?t=<targetId>` do destino, então os cliques são atribuídos como nos outros canais. O texto vai
puro, sem HTML nem Markdown de outro canal.

## Risks / Trade-offs

- **"Enviei" é declaração do usuário.** O sistema não sabe se a mensagem chegou ao grupo; `SENT` em destino
  assistido significa "o dono confirmou". A página de docs e a UI dizem isso.
- **Campanha automática com destino assistido** gera um destino pendente a cada execução. Com a janela de repetição
  da #125 isso fica limitado, mas pode acumular se o dono não enviar. Lembrete ou notificação fica para depois.
- **Links longos:** textos perto de 4096 caracteres geram URLs grandes. O WhatsApp aceita, mas alguns navegadores de
  desktop truncam. Por isso a UI também oferece "Copiar".
- **Valor novo em enum do Postgres:** `ALTER TYPE ... ADD VALUE` não pode ser usado na mesma transação que o cria.
  A migration só adiciona os valores, e nenhum dado os usa no mesmo arquivo.
