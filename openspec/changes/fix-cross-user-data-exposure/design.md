# Design

## Context

O vazamento vem de um padrão repetido: `include: { x: true }` devolve a linha inteira, e uma relação sem filtro de dono
(`affiliateLinks`) traz registros de todos. A correção é `select` explícito, mas há decisões de comportamento.

## Decisions

- **A campanha deixa de carregar a credencial; `runOnce` busca a sua.** `getOwnedWithDetails` serve a duas coisas: a
  resposta da API (`findOne`, `update`) e a execução (`runOnce`, que usa `campaign.connection.credential`, `.platform` e
  `.isActive`, mais `product.affiliateLinks.find(userId)`). Manter um único objeto para os dois é a causa do vazamento.
  Escolha: o detalhe usa um `include` seguro (`connection` com `select`, `affiliateLinks` com `where: { userId }`),
  e `runOnce` lê a credencial com `socialConnection.findFirst({ where: { id: campaign.connectionId, userId }, select:
  { platform: true, credential: true } })` imediatamente antes de publicar. Rejeitado: manter dois `include` no mesmo
  helper com um parâmetro `withSecrets` (um flag que alguém vira para `true` por engano devolve o vazamento).
  `assertRunnable` e `selectBestOffer` só usam `connection.isActive` e campos do produto (`status`, `price`,
  `originalPrice`, `id`, `name`, `description`), que continuam no detalhe seguro.
- **`affiliateLinks` filtrado por dono, com campos mínimos.** O `runOnce` precisa só de "existe link meu para este
  produto?" e do `id` (para a URL curta `shortUrlFor(id)`); `generatedUrl` e `marketplace` ficam porque o frontend e o
  usuário podem querer ver o próprio link. `userId` e `input` saem (o primeiro é redundante, o segundo é o texto
  original digitado).
- **API por chave: link do dono da chave, não do "primeiro".** `findRandomApproved(categoryId, userId)`; o controller
  passa `request.apiKeyUserId` (já preenchido por `ApiKeyGuard`). Sem link do dono, devolve `affiliateLinks: []`, e o
  integrador decide o que fazer; não inventamos fallback para link de terceiro. Rejeitado: remover `affiliateLinks`
  da rota (quebra integrações que dependem do link próprio).
- **Produto público: lista explícita de campos.** Em vez de `omit` (que esquece campos novos adicionados ao modelo
  depois), um `select` com a lista de campos que o frontend usa (`Product` em `components/products/types.ts`):
  escalares sem `suggestedByUserId`, `category`, `_count`. `findOne` mantém `feedbacks` com o autor
  (`SAFE_USER_SELECT`) e troca `likes: true` por nada (o `_count.likes` já existe).
- **Feedback: produto mínimo e visibilidade por status.** `product: { select: { id: true, name: true } }` (o frontend
  usa `feedback.product.name`). Filtro `product: { status: 'APPROVED' }` no `where` das leituras: um id de feedback de
  produto pendente responde 404, igual a inexistente. O autor também deixa de ver a própria review de produto não
  aprovado por essas rotas (ele ainda consegue `DELETE`); regra simples, sem exceção por dono. Combinado com
  `fix-feedback-integrity`, que impede criar review de produto não aprovado, passa a não haver caminho novo para esse caso.
- **E-mail só para ADMIN.** O controller passa o `userId` de quem consulta e o serviço relê o papel no banco (o `role`
  do JWT vale 7 dias e pode estar velho; `RolesGuard` também o relê) e escolhe o `select` (`ADMIN_LOG_SELECT` com
  e-mail, `ANALYST_LOG_SELECT` sem). Sem `userId` (ex.: bot do Discord) vale o mínimo. Rejeitado: remover o e-mail
  para todos (o admin usa para suporte e o frontend de bots o mostra).
- **Feed público sem `user`.** Rota sem autenticação não deve identificar pessoas. Não há consumidor no frontend
  (busca por `feed/public` em `packages/frontend/src` não retorna nada), então o impacto é só para quem consome a
  API diretamente. Reversível: se o produto quiser exibir um apelido público, deve ser um campo opt-in do perfil, em
  outra change.

## Coordenação

- `add-specs-for-untested-modules` já corrige `credential` em `POST /social-connections` e cria testes para
  `social-connections`. Esta change **não** toca esse módulo; só campanhas.
- `fix-feedback-integrity` também edita `feedback.service.ts` (`create`, `update`). Os dois conjuntos de mudança são
  em trechos diferentes (validação vs. forma da resposta), mas o `include` de `create`/`update` aparece nos dois:
  aplicar uma change por vez e rebasear.

## Risks / Trade-offs

- [Integrador externo lia `suggestedByUserId`, `likes[]` ou `user` do feed] → mudança de contrato; listar em notas de release.
- [Teste de regressão por `JSON.stringify` é frágil a falso positivo] → limitar à busca por chaves exatas
  (`"credential":`, `"suggestedByUserId":`), em fixtures controladas.
- [Dois caminhos de consulta para campanha (detalhe seguro e credencial no ponto de uso)] → intencional; o segundo é
  pequeno, escopado por `userId` e coberto por teste.
