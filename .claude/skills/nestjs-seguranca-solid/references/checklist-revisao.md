# Checklist de Revisão de Segurança (NestJS)

Antes do checklist, aplique o método de `analise-falhas.md` (superfície → fonte/caminho/efeito → perguntas do atacante) e rode `scripts/varredura.sh`. Depois percorra na ordem. Para cada "não", registre achado com: local, risco concreto, severidade, correção (estrutural se possível), teste.

## Severidade
- **P0** — explorável remotamente, afeta dados/contas de outros usuários, dinheiro ou execução de código. Ex.: IDOR, SQLi, auth bypass, secret vazado.
- **P1** — explorável com condições, ou dano limitado/indireto. Ex.: duplicidade de post, limite de plano burlável, rate limit ausente em login.
- **P2** — defesa em profundidade, hardening. Ex.: headers, logs com PII, cifra de campo pouco sensível.
- **P3** — higiene/qualidade.

## A. Autenticação e acesso → `auth-autorizacao.md`
- [ ] Guard de auth é global, com `@Public()` explícito nas exceções?
- [ ] Todo `@Public()` é intencional? (liste-os e justifique cada um)
- [ ] Autorização por papel via decorator/guard, não `if` no handler?
- [ ] JWT: algoritmo fixado, `exp` curto, refresh rotativo e revogável?
- [ ] Senha: argon2id/bcrypt ≥12, mensagens de erro de login indistinguíveis?

## B. Ownership / multi-tenant → `auth-autorizacao.md` §4, `dados-prisma.md` §1
- [ ] Toda query de recurso com dono tem `userId` (ou tenant) no `where`?
- [ ] Escritas usam `updateMany`/`deleteMany` com escopo e checam `count`?
- [ ] Relações aninhadas checam o dono na raiz?
- [ ] Recurso alheio responde 404 (não 403)?
- [ ] `userId` nunca vem de body/query/params?
- [ ] Existe teste "usuário B não acessa recurso de A" por rota?
- [ ] Endpoints públicos por design (redirect, webhook) têm os controles *certos* para eles (rate limit, dedupe, assinatura), em vez de ownership?

## B2. ID, filtros e regras no backend → `regras-negocio-backend.md`
- [ ] Nenhum `userId`/`tenantId`/`role` lido de body, query ou params?
- [ ] IDs de relações no body (`campaignId`, `connectionId`) resolvidos com escopo do dono?
- [ ] Filtros traduzidos campo a campo de um DTO com allowlist, com escopo em `AND` que o cliente não sobrescreve?
- [ ] Nenhum `where`/`include`/`select`/`orderBy` aceito como objeto do cliente?
- [ ] Contagens e métricas com o mesmo escopo das listagens?
- [ ] Preço, total, status, plano e limites vêm do banco ou são calculados no servidor?
- [ ] Mudanças de estado via ações dedicadas com máquina de estados, não via `PATCH` genérico?
- [ ] Cada regra de negócio existe em um lugar só, usado por HTTP e por jobs?
- [ ] Nenhuma regra de segurança depende só do frontend (botão escondido, filtro no cliente)?

## B3. Escrita destrutiva → `escrita-segura.md`
- [ ] Todo `delete`/`deleteMany`/`update`/`updateMany`/`upsert` tem `where` com alvo + dono?
- [ ] Nenhum caminho em que um valor do `where` pode ser `undefined` (assert + tipos estritos)?
- [ ] Extensão `safe-write` (ou equivalente) ativa no client usado pelos repositórios?
- [ ] Resultado (`count`) de escrita em lote conferido?
- [ ] Delete em lote com `ArrayMinSize(1)`/`ArrayMaxSize`?
- [ ] Cascatas mapeadas e restritas a dados do mesmo dono?
- [ ] Usuário do banco da aplicação sem `TRUNCATE`/`DROP`; backup com restore testado?

## B4. Modelagem → `modelagem-relacional.md`
- [ ] Status, canais, planos, limites e transições em tabelas de domínio (sem enum de banco)?
- [ ] FK real para tabelas de domínio com `onDelete: Restrict`?
- [ ] Regras de plano/transição lidas do banco (com cache), não hardcoded?
- [ ] Códigos usados pelo código existem no banco (checagem no boot)?
- [ ] `@@unique` para regras de unicidade; `@@index` nas colunas de escopo?

## C. Entrada → `validacao-erros.md`
- [ ] `ValidationPipe` global com `whitelist` + `forbidNonWhitelisted` + `transform`?
- [ ] Nenhum `@Body() body: any` / `Record<string, any>`?
- [ ] Strings/arrays/números com limite?
- [ ] Params de ID com pipe de formato?
- [ ] URLs que o servidor busca protegidas contra SSRF?
- [ ] Payloads de job/webhook validados?
- [ ] `orderBy`/campos dinâmicos via allowlist?

## D. Saída e erros → `validacao-erros.md` §3, `dados-prisma.md` §2
- [ ] Respostas usam `select`/serializer — nenhuma entidade crua com `passwordHash`/tokens?
- [ ] Filtro global; 500 sem stack/SQL/mensagem interna?
- [ ] Formato de erro único com `code` e `requestId`?
- [ ] Services lançam erros de domínio, não `HttpException`?

## E. Dados → `dados-prisma.md`
- [ ] Sem `$queryRawUnsafe`/`Prisma.raw` com input do usuário?
- [ ] `findMany` com paginação máxima?
- [ ] "Checar e consumir" (créditos/limites) atômico?
- [ ] Constraints únicas onde duplicidade é bug?
- [ ] Tokens de terceiros cifrados; API keys próprias hasheadas?

## F. Jobs → `filas-jobs.md`
- [ ] `jobId` determinístico para evitar enfileirar duplicado?
- [ ] Claim atômico (DB ou `SET NX`) antes do efeito externo?
- [ ] Revalida recurso, plano, status e conexão na execução?
- [ ] Payload só com IDs, sem secrets?
- [ ] `UnrecoverableError` para falhas permanentes?
- [ ] Cron em múltiplas instâncias não executa N vezes?

## G. Infra → `hardening.md`
- [ ] Env validado no boot (zod/joi), secrets fortes, nada hardcoded?
- [ ] `helmet()`, CORS com lista explícita, limite de body?
- [ ] `trust proxy` correto; throttler com store Redis se >1 instância?
- [ ] Rate limit por usuário além de por IP; login/reset restritos?
- [ ] Logs com `redact` configurado; sem PII/secrets?
- [ ] Audit log para ações sensíveis?
- [ ] Cripto: GCM, IV aleatório, `timingSafeEqual` em comparações?
- [ ] Audit de dependências no CI?

## H. Estrutura → `solid-reaproveitamento.md`
- [ ] `PrismaService` só injetado em repositórios?
- [ ] Lógica transversal (auth, audit, erro) em peças reutilizáveis, não copiada?
- [ ] Extensões por tipo (canais, provedores) via registry/estratégia, não `switch` crescente?
- [ ] Sem dependências circulares (`forwardRef`)?

## I. Tipagem → `tipagem-estrita.md`
- [ ] `strict`, `noUncheckedIndexedAccess` ligados; `tsc --noEmit` no CI?
- [ ] ESLint com `no-explicit-any` e `no-unsafe-*` como erro, `--max-warnings 0`?
- [ ] Nenhum `any`, `as any`, `!` sem justificativa, `@ts-ignore`?
- [ ] Entradas externas (body cru, JSON, jobs, webhooks, JWT payload) como `unknown` + validação?
- [ ] `catch (e: unknown)` com narrowing?
- [ ] Retornos de controllers/services declarados (evita devolver entidade inteira)?

## J. Testes → `testes-jest.md`
- [ ] Cada service/policy tem `*.spec.ts` com mocks tipados (sem `as any`)?
- [ ] Matriz de ownership e2e cobrindo todas as rotas de recursos com dono?
- [ ] Teste de 401 para rotas sem `@Public()` (idealmente automático)?
- [ ] Testes de DTO usando o mesmo `ValidationPipe` da produção?
- [ ] Testes da extensão safe-write (where vazio, `undefined`, sem escopo)?
- [ ] Idempotência de jobs e concorrência de créditos testadas com banco real?
- [ ] Filtro de erro testado contra vazamento?
- [ ] Todo achado corrigido tem teste de regressão?
- [ ] Coverage threshold no CI, mais alto em `common/`?

## K. Dados sensíveis → `criptografia-dados-sensiveis.md`
- [ ] Todo campo do schema tem classificação registrada em `docs/data-classification.md`?
- [ ] Nenhuma coluna sensível em texto puro (convenção `*Encrypted`/`*Hash`)?
- [ ] Senhas com argon2id/bcrypt; tokens emitidos pelo sistema com hash; nada disso cifrado de forma reversível?
- [ ] AES-256-GCM com IV aleatório, keyring versionado e AAD por registro/campo?
- [ ] Chave de blind index separada; valores normalizados antes do HMAC?
- [ ] Views/listagens não incluem colunas cifradas; decifragem só em métodos com motivo + audit log?
- [ ] Resposta mascarada; nada sensível em log, payload de job, cache ou exemplo do Swagger?
- [ ] TLS no banco e no Redis; backups cifrados; runbook de rotação de chave?
- [ ] Testes: roundtrip, adulteração, AAD trocado, rotação, e "não está em texto puro no banco"?

## L. Documentação → `documentacao.md`
- [ ] Toda rota com `@ApiTags`, `@ApiOperation` (summary), auth e respostas de erro (400/401/404/422/429)?
- [ ] Decorators compostos reutilizáveis (`ApiStandardErrors`, `ApiOwnedResource`, `ApiBusinessRule`)?
- [ ] DTO de resposta explícito (nunca entidade); campos sensíveis `writeOnly`; exemplos sem dados reais?
- [ ] Swagger desligado ou protegido em produção?
- [ ] Teste que falha se alguma operação não estiver documentada; `openapi.json` versionado e comparado no CI?
- [ ] `docs/modules/<módulo>.md` para cada módulo, com regras numeradas, estados, permissões, dados sensíveis, jobs e erros?
- [ ] Testes citam o código da regra (`CAMP-R03`)?
- [ ] ADR para decisões difíceis de reverter; runbooks para operações críticas?
- [ ] O PR atual atualizou as duas documentações?

## M. DDD → `ddd.md`
- [ ] Cada bounded context é um módulo de topo com API pública (`index.ts`); nenhum import de `domain/`/`infrastructure/` alheio, nenhuma leitura de tabela de outro contexto?
- [ ] Termos do código batem com o glossário (linguagem ubíqua)?
- [ ] Domínio sem `@nestjs/*`, `@prisma/client`, `class-validator` (lint de camadas ativo)?
- [ ] Mudança de estado só por métodos do agregado (sem setters públicos, sem regra no caso de uso/controller)?
- [ ] VOs para conceitos com regra (Cpf, Email, Money, nomes, URLs), com `toJSON`/`toString` mascarados quando sensíveis?
- [ ] Repositório por agregado, interface no domínio, escopo do dono na assinatura, lock otimista no `save`?
- [ ] Mapper é o único ponto Prisma ↔ domínio (e onde a cifra acontece)?
- [ ] Eventos gravados em outbox na mesma transação; consumidores idempotentes; payload sem dado sensível?
- [ ] Integrações externas atrás de ACL (resposta `unknown` validada, erros traduzidos)?
- [ ] Lado de leitura (queries) mantém escopo, paginação, allowlist e máscara?
- [ ] CRUD simples sem cerimônia desnecessária?

## Ao revisar documentos/relatórios existentes
Também verifique a *correção sugerida*:
- Usa API/pacote que existe? (`@nestjs/helmet`, `@RateLimit`, `class-sanitizer` são sinais de alerta)
- Tem race condition? (get-then-set, read-compare-write)
- A classificação do problema está certa? (ownership em endpoint público, cifra onde ACL basta)
- O teste proposto realmente prova a correção?
