# Design

## Decisão 1: `P2003` (violação de FK) mapeia para 400, não 404

A issue #86 pede literalmente `P2003` → 400. A issue #224 não fala de `P2003` (só cita `P2002`/`P2025` nos critérios
de aceite). As duas rotas afetadas (`POST /products` / `PUT /products/:id` com `categoryId` inexistente,
`POST /affiliate-links` com `productId` inexistente) têm em comum: a FK violada é um **campo do corpo da requisição**
que referencia outro recurso, não o recurso principal da rota (a URL em si existe e é válida).

**Decisão: seguir a issue #86 literalmente — `P2003` → 400.**

Alternativas consideradas:
- **404** — argumento a favor: "a categoria/produto referenciado não existe" é, em certo sentido, um "not found". Foi
  descartado porque 404 nessas rotas tradicionalmente significa "o recurso da URL não existe" (ex.: `GET
  /products/:id`); usar 404 para "um campo do corpo aponta para algo que não existe" é menos convencional e pode
  confundir um cliente que faz `PUT /products/:id` — o `:id` do produto existe, o problema é o `categoryId` dentro do
  corpo. 400 comunica melhor "sua requisição está malformada/inconsistente", sem implicar que a rota em si não existe.
- **422** — mais preciso semanticamente ("entidade processável, mas semanticamente inválida"), mas o projeto não usa
  422 em nenhum lugar hoje (`grep -rn "UnprocessableEntity" packages/backend/src` não retorna nada) e introduzir um
  status novo quebraria a expectativa "resposta de erro = `{statusCode, message}` com os status já conhecidos pelo
  frontend" sem necessidade — doc de escopo da #224 pede justamente não introduzir mudança de contrato.
- Esta decisão também combina com um precedente já existente no próprio código: `affiliate-links.service.ts:46-50`
  já usa `BadRequestException` (400) para "o afiliado não configurou o marketplace antes de gerar o link" — um erro
  de pré-condição do lado do cliente, não um 404. `P2003` é o mesmo tipo de situação (cliente referenciou algo que
  seu próprio estado não suporta).

Trade-off aceito: um cliente que só olha o código HTTP (sem ler `message`) não distingue "UUID mal formado" (já
coberto por `ValidationPipe`/`class-validator`, 400 também) de "UUID bem formado mas inexistente" (também 400 agora).
Isso é aceitável porque os dois casos já compartilhavam 400 antes desta change (o primeiro vinha do
`ValidationPipe`); esta change só fecha o buraco do segundo caso, que hoje é 500.

## Decisão 2: o filtro global cobre as 6 rotas sozinho — sem pré-checagem de existência nova

A tarefa de implementação poderia, para cada uma das 6 rotas do #86, adicionar uma checagem explícita (`findFirst`
antes de `update`/`create`) para produzir uma mensagem de domínio mais específica, no padrão que
`categories.service.ts` já usa (`assertExists()` antes do `update()`, linhas 52-60).

**Decisão: não adicionar nenhuma pré-checagem nova. O filtro global sozinho resolve as 6 rotas.**

Motivos:
1. **Não elimina a corrida.** A própria issue #86 nota que `categories.create()` já tem uma checagem prévia
   (`findUnique` antes do `create`, linhas 17-24) e ainda assim tem uma janela de corrida entre o `findUnique` e o
   `create` — ou seja, mesmo com pré-checagem, o `P2002`/`P2003`/`P2025` ainda pode escapar e precisa do filtro como
   rede de segurança. Se o filtro já resolve o caso de corrida, ele também resolve o caso sem corrida (uma simples
   leitura seguida de escrita): adicionar o pré-check não muda o resultado para o cliente, só adiciona uma consulta
   extra ao banco.
2. **Consistente com o critério de aceite da #224**: "nenhum try/catch novo nos controllers para o mesmo mapeamento".
   Embora o critério fale de controllers e a pré-checagem seria em services, o espírito é o mesmo: não duplicar a
   tradução de erro que o filtro já faz centralizadamente.
3. **Sem mensagem de domínio para reescrever.** Nenhuma das 6 rotas tem hoje uma mensagem de domínio para o caso de
   erro em questão (eram todas um 500 cru do Nest) — então a mensagem genérica e fixa do filtro ("Registro não
   encontrado", "Registro duplicado", "Referência inválida") não está *reescrevendo* nada, está preenchendo um vazio.
   Isso é diferente de, por exemplo, `categories.service.ts` `findOne()`/`remove()`, que já lançam
   `NotFoundException('Categoria não encontrada')` explicitamente — essas chamadas continuam como estão (são
   `HttpException`, preservadas pelo filtro sem alteração).
4. **`categories.service.ts` `update()` já faz a checagem de existência** (`assertExists()`) — não precisa de nada
   novo para o `P2025` dessa rota; só precisa do filtro para o `P2002` do nome duplicado, que não tem pré-checagem
   hoje (igual ao `create()` da mesma classe) e não deve ganhar uma só para este change, pelo motivo 1 acima.

Se, depois de implementado, o time achar a mensagem genérica do filtro pouco amigável para alguma rota específica
(ex.: "Registro não encontrado" em vez de "Produto não encontrado"), isso é uma melhoria de UX separada — pode virar
uma issue `[frontend]`/`[backend]` nova, não bloqueia este change.

## Decisão 3: sem middleware de correlation id — o filtro gera/repassa o id sozinho

Não existe hoje nenhum middleware ou interceptor que gere um id de requisição global (`grep -rniE
"request-?id|correlation"` só encontra usos pontuais em `payments` e `automation`, nenhum deles um id de requisição
HTTP genérico). Criar um middleware novo de correlation id está fora do escopo mínimo desta change (issue #224 pede
"log inclui um id da requisição", não um middleware reaproveitável).

**Decisão:** o próprio `GlobalExceptionFilter` resolve um id por exceção capturada: usa o header `x-request-id` da
requisição se o cliente/proxy já mandou um, senão gera um com `randomUUID()`. Esse id vai **só para o log do
servidor**, nunca para o corpo da resposta (a #224 exige manter o corpo `{ statusCode, message }` como está).
