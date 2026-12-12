## Decisões

### Zod `.strict()` para contrato interno, class-validator só no corpo HTTP

Mensagem, evento e parâmetros de ferramenta são Zod 4 `.strict()`: os mesmos schemas alimentarão as declarações de
ferramenta do Gemini (JSON Schema) e validarão a saída do modelo. O corpo da requisição usa DTO class-validator porque
o `ValidationPipe` global (`main.ts`: `whitelist`, `transform`, `forbidNonWhitelisted` todos `true`) já recusa campo
extra com 400. Alternativa descartada: Zod também no corpo (fugiria do padrão dos outros controllers).

### Ferramenta = entrada de um registro, não um tipo novo por ferramenta

`chat-tools.ts` exporta um mapa `nome -> { effect, params }`. Acrescentar `status_funil` etc. é incluir uma entrada; a
forma do contrato (nome, efeito, schema estrito) não muda. Nenhum schema de parâmetro tem campo `userId`: o dono vem da
sessão (BR-CHAT-003). `agendar_post` tem efeito `act` mas só cria uma ação pendente; a confirmação é #886.

### Mapeamento do funil (verificado em `schema.prisma`)

`Product` é catálogo compartilhado, sem `userId`; o vínculo com o usuário é `AffiliateLink.userId` + `productId`.
Por isso a proposta "Product do usuário" foi corrigida.

| Etapa | Fonte |
|---|---|
| pesquisado | `AffiliateLink` do usuário com `productId` |
| anuncio_criado | `AiGeneration` do usuário com `productId` e `result = "success"`, ou `SalesPost` `DRAFT` do usuário cujo `affiliateLink.productId` é o produto |
| arte_criada | sem fonte até #849; nunca derivada de `SalesPost.imageUrl` |
| agendado | `SalesPost` do usuário com `scheduledAt` não nulo (status `SCHEDULED`) |
| publicado | `SalesPostTarget` com `status = SENT` (`sentAt`) de post do usuário |
| com_cliques | `AffiliateLinkClick` com `isBot = false` de link do usuário |

Sem tabela paralela. A etapa do produto é a mais avançada alcançada. Esta change só declara a fonte; a consulta é de #859.

### Risco

O frontend espelha os schemas à mão (sem pacote compartilhado). Para limitar deriva, a fixture é única e o schema do
backend vence em divergência.
