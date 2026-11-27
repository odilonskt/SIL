---
name: nestjs-seguranca-solid
disable-model-invocation: true
description: Segurança, SOLID, DDD e reaproveitamento em backends NestJS + Prisma — bounded contexts, agregados, value objects, auth/guards, ownership multi-tenant, IDs e filtros vindos do cliente, regras de negócio no back-end, tabelas de domínio no lugar de enum, delete/update com where seguro, criptografia de dados sensíveis, Swagger + documentação do projeto, TypeScript sem any, testes Jest, validação, erros, BullMQ, rate limit, logs e varredura para achar falhas. Use SEMPRE que a tarefa envolver código NestJS (controllers, casos de uso, agregados, repositórios, guards, pipes, processors), schema.prisma, migrations, endpoints, listagens, deletes, status, limites de plano, arquitetura/modelagem de domínio, testes, tipagem, documentação, LGPD, revisão/auditoria de segurança ou refatoração de backend TypeScript, mesmo sem citar 'segurança', 'SOLID' ou 'DDD'.
---

# NestJS: Segurança, SOLID, DDD e Reaproveitamento

Esta skill orienta a escrita e a revisão de código NestJS onde **segurança é uma propriedade da arquitetura**, não um `if` espalhado pelo código. A ideia central: se a regra de segurança depende de cada desenvolvedor lembrar de escrevê-la em cada método, ela vai falhar em algum método. Então empurre as regras para camadas reutilizáveis (guards, pipes, repositórios com escopo, filtros globais) e deixe os services cuidarem só de regra de negócio.

## Os 15 princípios que guiam tudo

0. **O cliente pede, o backend decide.** Tudo que chega na request pode ser forjado, inclusive pelo seu próprio frontend. Quem é o usuário vem do token; qual recurso vem de um ID validado e buscado com escopo do dono; filtros são opções oferecidas pelo servidor; preço, status, plano e limites são lidos ou calculados no banco. Esconder botão ou filtrar no front é UX, não segurança. Detalhes em `references/regras-negocio-backend.md`.
1. **Negar por padrão.** Rotas são protegidas globalmente; público é exceção explícita (`@Public()`). Campos desconhecidos no body são rejeitados (`forbidNonWhitelisted`). Um guard que não sabe decidir, nega.
2. **Ownership no dado, não no controller.** Toda query de recurso de usuário inclui o dono no `where`. Buscar por `id` e checar `userId` depois é frágil; filtrar por `{ id, userId }` é robusto.
3. **Validar na borda, confiar no núcleo.** DTO + `ValidationPipe` global na entrada. Dentro do domínio, os tipos já são confiáveis. Nunca `@Body() body: any`.
4. **Erros de domínio ≠ erros HTTP.** Services lançam erros de domínio; um filtro global traduz para HTTP. O cliente nunca vê stack trace, mensagem do Prisma ou SQL.
5. **Não vazar existência.** Recurso de outro usuário responde 404, igual a inexistente. 403 só quando o recurso é visível mas a ação é proibida.
6. **Trabalho assíncrono revalida tudo.** Um job roda minutos/horas depois de enfileirado: permissões, plano e estado do recurso podem ter mudado. E jobs podem rodar mais de uma vez, então precisam ser idempotentes.
7. **Configuração falha no boot.** Secrets e env vars validados na inicialização; app não sobe com config inválida ou fraca.
8. **Todo delete e update tem `where` com alvo + dono.** Nunca `deleteMany({})`. No Prisma, `undefined` no `where` é ignorado: `{ userId: undefined }` vira "todos". Proteja com assert no repositório + extensão Prisma que bloqueia. Ver `references/escrita-segura.md`.
9. **Dados de domínio são tabelas, não enums.** Status, canais, planos, limites e transições vivem em tabelas relacionais com `code` estável como PK e FK real. Valor novo vira linha, não deploy; regra vira dado auditável. Ver `references/modelagem-relacional.md`.
10. **Sem `any`.** Tudo que vem de fora é `unknown` até ser validado; depois tem tipo concreto. `any` desliga o compilador e é a origem de mass assignment, `userId` undefined e vazamento em `catch`. `strict` + `noUncheckedIndexedAccess` no tsconfig e `no-explicit-any`/`no-unsafe-*` no ESLint, quebrando o build. Ver `references/tipagem-estrita.md`.
11. **Regra de segurança sem teste não existe.** Todo código novo vem com testes Jest: unitários para policy/service, integração com banco real para escopo e delete, e2e para 401/404/400 e vazamento. Achado corrigido ganha teste de regressão. Ver `references/testes-jest.md`.
12. **Dado sensível é sempre cifrado.** Todo campo é classificado ao ser criado. Senha e tokens emitidos pelo sistema → hash. Tokens de terceiros, CPF, e-mail, telefone, dados bancários → AES-256-GCM com chave versionada e AAD, blind index (HMAC) para buscar, máscara na resposta, nunca em log, payload de job ou cache. Coluna sensível em texto puro não existe. Ver `references/criptografia-dados-sensiveis.md`.
13. **Sempre duas documentações.** Swagger para quem consome a API (toda rota com tag, resumo, auth e todos os erros, via decorators reutilizáveis) e `docs/` para quem mantém (regras numeradas, máquina de estados, permissões, dados sensíveis, jobs, ADRs). As duas são atualizadas no mesmo PR que muda o código. Ver `references/documentacao.md` e `assets/templates/`.
14. **Domínio no centro (DDD).** Bounded contexts = módulos de topo; linguagem ubíqua no código, banco, Swagger e docs. Em contextos com regras reais: agregados com invariantes (mudança de estado só por métodos com nome de negócio, sem setter), value objects validados (e mascarados em `toJSON`), repositório por agregado com escopo do dono e lock otimista, casos de uso que orquestram sem decidir, eventos via outbox, ACL para integrações. Domínio puro, sem Nest/Prisma, garantido por lint. Em CRUD simples, sem cerimônia tática. Ver `references/ddd.md`.

## Fluxo de trabalho

### Ao escrever código novo
0. Situe o código: qual bounded context? É contexto com regras (DDD tático: agregado, VO, caso de uso, repositório-interface) ou CRUD (controller → service → repositório com escopo)? Use os termos da linguagem ubíqua.
1. Para cada campo da request, pergunte: "e se um atacante mandar outro valor aqui?". Se ele puder ver/alterar dado alheio, ganhar algo ou pular etapa, o campo não pode vir do cliente ou precisa ser revalidado no servidor.
2. Identifique o tipo de recurso: **público**, **autenticado** ou **de um dono (tenant)**. Isso decide guard e forma da query.
3. Siga o pipeline de ID: formato (pipe) → identidade (token) → escopo do dono (404) → permissão/regra (policy) → caso de uso. IDs de relações no body passam pelo mesmo escopo.
4. Crie o DTO primeiro (entrada) e, se necessário, um DTO/serializer de saída — nunca devolva a entidade Prisma crua (vaza `passwordHash`, tokens, campos internos).
5. Use as peças reutilizáveis (guards globais, `@CurrentUser()`, repositório com escopo, erros de domínio). Se a peça não existe no projeto, proponha criá-la uma vez em vez de repetir lógica.
6. Aplique SOLID pensando em *o que muda junto*: veja `references/solid-reaproveitamento.md`.
7. Tipos concretos em tudo (entrada `unknown` → validada → tipada; retornos declarados; IDs com branded types quando houver risco de troca). Nenhum `any`, `as any`, `!` ou `@ts-ignore`.
8. Todo campo novo: classifique. Se sensível, `*Encrypted` + `*Hash` quando precisar buscar, cifrado no repositório, fora das views, mascarado na saída, registrado em `docs/data-classification.md`.
9. Documente nas duas camadas: decorators Swagger (`@ApiTags`, `@ApiOperation`, `@ApiOwnedResource`, `@ApiBusinessRule`, DTO de resposta) e o doc do módulo em `docs/modules/<módulo>.md` (use `assets/templates/modulo.md`), com regras numeradas que os testes citam.
10. Escreva os testes Jest junto com o código, cobrindo pelo menos: caminho feliz, recurso alheio → 404, entrada proibida → 400 e a regra de negócio principal. Use mocks tipados (`jest-mock-extended`) e, para escopo/delete, banco real.

### Ao revisar código ou procurar falhas
1. Siga o método de `references/analise-falhas.md`: mapear a superfície → seguir o dado (fonte → caminho → efeito) → perguntas do atacante → varredura → provar com teste → procurar variantes.
2. Se tiver acesso ao código, rode `bash scripts/varredura.sh <src> [schema.prisma]` (caminho relativo à pasta da skill) para listar candidatos. Cada linha é uma suspeita a verificar, não uma falha confirmada.
3. Percorra `references/checklist-revisao.md` item a item.
4. **Questione o diagnóstico antes de aplicar a correção.** Relatórios de segurança frequentemente acertam o sintoma e erram a causa (ex.: pedir "ownership check" num endpoint que é público por natureza, como redirect de link de afiliado — ali o risco real é fraude de cliques, resolvido com deduplicação e rate limit, não com ownership).
5. Classifique cada achado: severidade (P0–P3), explorabilidade real, e correção estrutural vs. pontual. Prefira a estrutural.
6. Verifique se as correções sugeridas funcionam de fato (APIs que não existem, race conditions, criptografia sem autenticação são erros comuns — veja "Armadilhas comuns" abaixo).

## Quando ler cada referência

| Tarefa | Arquivo |
|---|---|
| Arquitetura, DDD, bounded context, agregado, value object, caso de uso, eventos, outbox, ACL, camadas/pastas | `references/ddd.md` |
| Dados sensíveis, CPF, e-mail, tokens, LGPD, cifra, hash, blind index, chaves | `references/criptografia-dados-sensiveis.md` |
| Swagger/OpenAPI, docs do projeto, docs de módulo, ADR, classificação de dados | `references/documentacao.md` + `assets/templates/` |
| Tipos, tsconfig, ESLint, remover `any`, unknown/narrowing, zod, branded IDs | `references/tipagem-estrita.md` |
| Testes Jest: unit, mocks tipados, integração, e2e de segurança, concorrência, CI | `references/testes-jest.md` |
| Procurar falhas, auditoria, análise de código, relatório de achados | `references/analise-falhas.md` + `scripts/varredura.sh` |
| Delete, update, upsert, delete em lote, soft delete, cascata | `references/escrita-segura.md` |
| schema.prisma, enum vs tabela, status/planos/canais, FKs, `onDelete` | `references/modelagem-relacional.md` |
| Tratar ID, filtros/listagens, regras de negócio, status, limites, preço | `references/regras-negocio-backend.md` |
| Login, JWT, cookies, guards, roles, ownership, políticas | `references/auth-autorizacao.md` |
| DTOs, ValidationPipe, sanitização, erros de domínio, exception filters | `references/validacao-erros.md` |
| Prisma, escopo por tenant, transações, raw queries, serialização de saída | `references/dados-prisma.md` |
| BullMQ, cron, idempotência, revalidação em jobs, tokens OAuth | `references/filas-jobs.md` |
| Helmet, CORS, throttler, secrets/config, logging, criptografia | `references/hardening.md` |
| SOLID aplicado ao Nest, módulos, composição vs. herança, reuso | `references/solid-reaproveitamento.md` |
| Revisão/auditoria completa | `references/checklist-revisao.md` |

Leia só o que a tarefa pede; para auditoria completa, leia o checklist e ele aponta os demais.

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
