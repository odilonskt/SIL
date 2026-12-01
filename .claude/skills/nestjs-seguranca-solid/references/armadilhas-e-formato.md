# Armadilhas comuns e formato da resposta

## Armadilhas comuns (erros que aparecem até em documentação "de boas práticas")

- **`@nestjs/helmet` / `HelmetModule` não existem.** Use o pacote `helmet` direto: `app.use(helmet())`.
- **`@RateLimit(...)` não é do Nest.** O oficial é `@nestjs/throttler` com `@Throttle({ default: { limit, ttl } })` e `@SkipThrottle()`.
- **Rate limit por IP atrás de proxy/load balancer** vê o IP do proxy. Configure `app.set('trust proxy', N)` (Express) com o número correto de saltos — não `true` cegamente, senão o cliente forja `X-Forwarded-For`.
- **`findUnique({ where: { id, userId } })`** só funciona em Prisma ≥ 5 (extended where unique). Em qualquer versão, `findFirst({ where: { id, userId } })` funciona; para escrita use `updateMany`/`deleteMany` com escopo e cheque `count`.
- **Idempotência com "get, processa, set"** tem race condition: dois workers leem "não processado" ao mesmo tempo. Adquira o lock *antes* (`SET key NX EX`) ou use constraint única no banco.
- **`aes-256-cbc` sem MAC** permite adulteração do ciphertext. Use `aes-256-gcm` (autenticado), guarde IV + authTag, chave de 32 bytes vinda de KMS/env.
- **`X-XSS-Protection: 1; mode=block`** é obsoleto e pode introduzir vulnerabilidades; o helmet atual envia `0` de propósito. A proteção real é CSP.
- **Remover HTML com regex** (`/<[^>]*>/g`) não é sanitização confiável. Para texto puro, armazene como está e escape na saída (React já escapa). Se precisar aceitar HTML, use `sanitize-html` com allowlist. `class-sanitizer` está abandonado.
- **CSRF com JWT em header `Authorization`** não é necessário (o navegador não envia o header sozinho). CSRF importa quando a auth está em **cookie** — aí use `SameSite` + token CSRF (double-submit) para métodos mutáveis.
- **Logar e-mail em tentativa de login falha** é dado pessoal (LGPD). Logue hash ou versão mascarada.
- **`bcrypt` com 10 rounds** é o mínimo; prefira 12 ou `argon2id`. E lembre que bcrypt trunca em 72 bytes.

- **`{ ...clientWhere, userId }`** parece seguro mas pode ser ampliado por `OR` vindo do cliente. Use `where: { AND: [escopoDoServidor, ...filtrosDoCliente] }`.
- **`deleteMany({ where: { userId } })` com `userId` undefined** apaga a tabela inteira. O Prisma ignora campos `undefined`.
- **Enum no schema** para status/canal/plano obriga migration a cada valor novo e espalha `switch` pelo código. Use tabela de domínio.
- **`catch (e: any)`** e **`as any`** escondem bugs de segurança. Use `unknown` + `instanceof`/zod.
- **Mock `as any` em teste** continua passando quando a assinatura muda; o teste mente. Use `mock<T>()` do `jest-mock-extended`.
- **Testar ownership só com mock** prova que o repositório foi chamado com `userId`, não que a query filtra. Precisa de teste com banco real.
- **Agregado com setters públicos ou regra no caso de uso** = modelo anêmico: a invariante escapa por outro caminho (job, script). Regra mora no método do agregado.
- **Contexto lendo tabela de outro contexto** pelo Prisma acopla modelos e espalha regra. Use a API pública do contexto ou eventos.
- **"Salvar e depois `queue.add`"** perde ou inventa eventos. Use outbox na mesma transação.
- **"O banco tem ACL, então não precisa cifrar"**: backup, réplica, dump e SQL injection leem a coluna. Dado sensível é cifrado sempre.
- **Cifrar senha** em vez de hashear: quem tem a chave tem todas as senhas.
- **Swagger ligado em produção sem proteção** entrega o mapa da superfície de ataque.
- **Swagger sem os erros** (401/404/422) faz o front tratar erro por texto e esconde o comportamento de isolamento.
- **`status` no `UpdateDto`** deixa o cliente pular a máquina de estados. Mudança de estado é ação própria (`POST /:id/activate`).

## Formato da resposta

- **Escrevendo código:** entregue o código completo e funcional, com imports, sem `any`, **acompanhado dos testes Jest** (`*.spec.ts` e, quando envolver escopo/delete/auth, `*.e2e-spec.ts`), **dos decorators Swagger** e **da atualização da documentação do projeto** (doc do módulo, `data-classification.md` se houver dado sensível, ADR se houver decisão relevante), e explique em poucas linhas quais princípios de segurança ele aplica e por quê. Aponte qualquer peça reutilizável que o projeto precisaria ter (guard, decorator, filtro).
- **Revisando:** use o formato de registro de `analise-falhas.md` §7. Para cada achado, dê: onde está, qual o risco concreto (quem explora e como), severidade, correção recomendada (preferindo a estrutural) e como testar. Se discordar de um diagnóstico existente, diga claramente e explique.
- Escreva no idioma do usuário.
