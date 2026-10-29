# Design

## Decisões do dono (com recomendação)

### D1. Quanto detalhar ao cliente em 500
Hoje o 500 do Nest devolve `message: "Internal server error"` (a confirmar), em inglês, e o `getApiErrorMessage` do
frontend mostra esse texto ao usuário.

- **A (recomendada): mensagem fixa em pt-BR, sem id no corpo; id só no cabeçalho `X-Request-Id`.** Ex.: `Erro interno do
  servidor. Tente novamente em instantes.` Corpo `{ statusCode: 500, message }`, as mesmas duas chaves de hoje. Zero vazamento,
  nenhum campo novo (a issue proíbe formato novo), texto coerente com as demais mensagens de domínio, que já são pt-BR.
  O id fica disponível para quem inspeciona a rede ou para suporte via log.
- B: manter o texto em inglês atual. Zero diferença de texto, mas o usuário continua vendo inglês.
- C: incluir `requestId` no corpo. Ajuda o usuário a reportar, mas é campo novo e o frontend teria que exibi-lo; fica para
  uma change de UI se o dono quiser. Não recomendado agora.

Efeito no frontend: nenhum em A ou B; o frontend só lê `message`. O CORS não expõe `X-Request-Id` ao JavaScript
(`exposedHeaders` não está configurado); expor é uma linha em `main.ts` e entra só se o dono pedir (fora de escopo aqui).

### D2. O filtro também registra o erro no módulo de auditoria?
- **A (recomendada): não, só log.** `AuditLog` é trilha de ação de pessoa autenticada (`prisma.auditLog.create` aparece em
  vários services, sempre no fluxo de uma ação de usuário); o filtro nem sempre tem usuário (guard falhou, rota pública), 5xx pode ser enxurrada (um banco fora do
  ar geraria uma linha por requisição) e escrever no mesmo banco que acabou de falhar piora o incidente. Log com id basta
  para investigar.
- B: gravar 5xx e `P2002`/`P2025` no `AuditLog`. Só valeria se a #77 definir "falha de sistema" como evento de auditoria;
  seria outra change e exigiria limitar a taxa.

## Decisões técnicas (do spec-writer, sem necessidade de resposta do dono)

- **`APP_FILTER` em `app.module.ts`, não `app.useGlobalFilters` em `main.ts`.** Mesmo padrão dos guards globais, injetável e
  coberto por qualquer módulo de teste que importe o `AppModule`. `useGlobalFilters` em `main.ts` não existe em testes que
  usam `Test.createTestingModule` e o teste passaria sem provar nada.
- **Um filtro só, `@Catch()`, ramificando por tipo:** `HttpException` (devolve `getStatus()` + `getResponse()` como está)
  -> `PrismaClientKnownRequestError` por `code` -> resto. O Prisma traduzido é construído como `ConflictException`/
  `NotFoundException` com mensagem fixa e entra no mesmo caminho da `HttpException`, então o formato é o das exceções
  nativas. O 500 desconhecido é montado à mão com `{ statusCode, message }` (igual ao Nest hoje).
- **Detecção do Prisma:** `instanceof Prisma.PrismaClientKnownRequestError` do cliente gerado (o único cliente é o de
  `shared/prisma/prisma.service.ts`, importado de `generated/prisma/client`), olhando `code`. Se `fix-feedback-integrity`
  já tiver criado `shared/prisma/is-unique-violation.ts`, usar esse helper para `P2002`; não criar segundo detector.
  Há risco de `instanceof` falhar com duas cópias do cliente: o teste constrói o erro com o mesmo import do filtro, e o
  critério "a confirmar" cobre o caso real com `prisma:generate`.
- **Códigos do Prisma (só os que o código já enfrenta):**
  - `P2002` (unicidade): já tratado à mão em `campaigns.service.ts:21-28`; planejado em `fix-feedback-integrity` e
    `harden-auth-input-policy`; é o caso que a issue pede.
  - `P2025` (registro necessário não existe): `delete({ where: { id } })`/`update({ where: { id } })` após `findUnique`, em
    `categories.service.ts:55,75`, `feedback.service.ts:125,202`, `products.service.ts:226`,
    `social-connections.service.ts:141`: uma corrida entre a leitura e a escrita lança `P2025`.
  - `P2003` (chave estrangeira): proposto porque `categories.service.ts:62-76` conta produtos e depois apaga; um produto
    criado entre os dois passos viola a FK (relação obrigatória sem `onDelete` explícito é `Restrict`; **a confirmar** no
    `schema.prisma`). É a mesma classe de "conflito com estado atual" do 409 que o service já usa. Se o dono preferir
    escopo mínimo, remover `P2003` do filtro (requisito, cenário e tarefa 2.2) não afeta o resto.
  - `P2014` (violação de relação obrigatória) e demais: **não** incluídos; não há `disconnect`/`delete` encadeado no código
    que os provoque, e sem caso real a mensagem seria chute. Continuam 500, como hoje.
- **Id de requisição:** `randomUUID()` (Node) gerado no filtro, por erro, e devolvido em `X-Request-Id`. Não é middleware
  para todo o tráfego (seria outra change, junto com log estruturado). Nunca copia o `x-request-id` de entrada: o Mercado
  Pago usa esse cabeçalho no manifesto da assinatura (`payments.controller.ts:57`) e um id controlado por quem chama
  permitiria forjar linhas de log.
- **Redação (`redact-sensitive.ts`):** substitui por `[redacted]` `Bearer <token>`, três segmentos base64url iniciados por
  `eyJ` (JWT), pares `token|secret|password|authorization|api[_-]?key = valor` e e-mails. Limite conhecido
  (`shortcut: regex, não detecta segredo sem formato reconhecível`): se o erro de um fornecedor embute segredo em texto
  livre, a redação não pega; por isso o log nunca inclui objetos do erro (`config`, `request`, `response`), só `name`,
  `code`, `message` e `stack` redigidos.
- **Rota no log:** `request.route?.path` (template). `request.url` carrega query string e parâmetros (tokens de reset e de
  OAuth passam por ali). Sem rota resolvida (erro de guard/404 de rota inexistente) loga só o método.
- **Webhooks:** o filtro não muda nenhum status deles. Único efeito: um `P2002` que escapasse de um handler de webhook passa
  de 500 a 409; ambos são não-2xx e o provedor repete do mesmo jeito.

## Riscos

- Mapear `P2025` -> 404 esconde bug de lógica onde o código esperava o registro (vira 404 em vez de 500 chamativo). Mitigado
  pelo log com id e código; o 404 é o resultado correto na corrida legítima.
- `SQL`/mensagem do Prisma em log: a mensagem do Prisma pode trazer valores; passa pela redação e fica só no servidor.
- Ordem entre changes: sem dependência. Se `fix-feedback-integrity` aplicar primeiro, a tarefa 2.1 reutiliza o helper dela.
