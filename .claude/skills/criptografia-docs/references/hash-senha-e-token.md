# Hash de senha, de token de uso único e comparação (lido em 2026-11-30)

Fontes: OWASP Password Storage (https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html);
NIST SP 800-63B, página https://pages.nist.gov/800-63-4/sp800-63b.html (seções 3.1.1.2 e 3.2.2);
Node.js v22 `crypto` (https://nodejs.org/docs/latest-v22.x/api/crypto.html).

## Senha: o que a OWASP manda
- **Argon2id** (preferido): mínimo m=19456 KiB (19 MiB), t=2, p=1. Equivalentes: m=47104/t=1/p=1; m=12288/t=3/p=1; m=9216/t=4/p=1; m=7168/t=5/p=1. Não use esses valores com Argon2i.
- **scrypt** (sem Argon2id): N=2^17 (128 MiB), r=8, p=1; equivalentes com r=8: N=2^16/p=2, 2^15/p=3, 2^14/p=5, 2^13/p=10.
- **bcrypt** (só legado): fator de custo de pelo menos 10, o mais alto que o servidor aguentar; limite de 72 bytes na senha (ou menos, se a implementação tiver limite menor). Pré-hash sem chave (SHA-512 puro) é "perigoso"; a página sugere `bcrypt(base64(hmac-sha384(senha, pepper)))`.
- **PBKDF2** (só se exigir FIPS-140): HMAC-SHA-256 com 600.000 iterações; HMAC-SHA-512 com 220.000.
- Sal único por senha (as bibliotecas comuns já geram). Pepper: segredo compartilhado, fora do banco (cofre ou HSM); só defesa em profundidade, e trocar o pepper obriga a redefinir senhas.
- Ajustar o custo para ficar abaixo de 1 segundo por hash e refazer o hash no próximo login bem-sucedido. Guardar algoritmo e parâmetros com cada hash (formato PHC) para conviver com hashes antigos e novos.

## Senha: o que a NIST SP 800-63B diz (página de 2025-08-26; revisão não declarada no texto)
- Mínimo de 15 caracteres para senha de fator único; de 8 se a senha só entra num fluxo multifator. O verificador deve aceitar pelo menos 64 caracteres. Sem regras de composição.
- Sal de pelo menos 32 bits, guardado com o hash; esquema de hash apropriado, com custo "o mais alto possível na prática", e o registro deve citar o esquema e o custo.
- Chave secreta no verificador (pepper) é recomendada (SHOULD), gerada por gerador aleatório aprovado e guardada separada dos hashes.
- Comparar senha nova com lista de senhas comuns ou vazadas (obrigatório). Sem troca periódica; só forçar troca se houver indício de comprometimento. Limitar tentativas falhas (no máximo 100 seguidas por autenticador, salvo outra regra).

## Token de uso único, API key e sessão
- As fontes lidas dizem para gerar tokens de reset, sessão e CSRF com gerador criptográfico (OWASP Cryptographic Storage: `crypto.randomBytes()` no Node). `randomInt` evita viés de módulo (Node).
- A OWASP Password Storage cobre senha, não token. Que um token de 192 a 256 bits aleatórios possa ser guardado com hash rápido (SHA-256) e buscado por igualdade é raciocínio de projeto, que o próprio `hash-api-key.ts` registra em comentário; nenhuma das fontes lidas afirma isso com essas palavras.
- Regra prática, derivada: o segredo precisa ter entropia alta o bastante para não ser adivinhado offline contra um hash rápido. Código curto (por exemplo, 40 bits) guardado com SHA-256 não tem essa propriedade.

## Comparação em tempo constante
- `crypto.timingSafeEqual(a, b)`: compara os bytes em tempo constante e "não vaza informação de tempo que permita adivinhar um dos valores"; serve para HMAC e segredos como cookies de autenticação.
- `a` e `b` devem ter o mesmo tamanho em bytes; senão lança erro. Por isso, compare o comprimento antes (ou compare dois hashes de mesmo tamanho).
- A página avisa: usar `timingSafeEqual` não garante que o código ao redor seja seguro quanto a tempo.
- Para tipos com mais de um byte por entrada, o resultado usa a ordem de bytes da plataforma; com `Float32Array`/`Float64Array` pode dar resultado inesperado.

## O que o SIL faz (código)
- `auth/utils/password.util.ts`: `argon2.hash(plain, { type: argon2.argon2id })`, sem outros parâmetros. O pacote `argon2` 0.45.2 instalado usa por padrão hashLength 32, memoryCost 65536 (64 MiB), timeCost 3, parallelism 4 (`node_modules/argon2/argon2.cjs`). Isso passa do mínimo da OWASP (19 MiB, t=2, p=1). O hash sai em PHC (`$argon2id$...`) com os parâmetros dentro.
- Legado: `verifyPassword` usa `argon2.verify` se o hash começa com `$argon2`, senão `bcryptjs` 2.4.3 (`compare`). `isLegacyHash` + rehash no login (`auth.service.ts` 103-104) migram bcrypt para Argon2id. Não há `needsRehash` para subir parâmetros do Argon2id no futuro.
- `auth.service.ts` 136-138: hash falso (`dummyHash`) verificado quando o usuário não existe, para o tempo da resposta não revelar a conta.
- Política (`auth/dto/password-policy.ts`): 10 a 128 caracteres; o teto existe para o hash não virar negação de serviço. Contra a NIST: mínimo de 10 está abaixo de 15 para senha de fator único; o teto de 128 respeita "pelo menos 64". Não há pepper no código; lista de senhas vazadas não foi procurada.
- Token de reset: `randomBytes(32)` em hex, só o SHA-256 vai ao banco (`auth.service.ts` 608-614, 682). Sessão: JWT com `jti` aleatório, SHA-256 do JWT em `Session.token` (749). API key: `ak_live_` + `randomBytes(24)` em base64url, SHA-256 em hex (`api-keys/utils/hash-api-key.ts` 12-26). Códigos de vínculo de bot: `randomBytes(16)` + SHA-256 (telegram-bot.service.ts 260, 564; discord-bot.service.ts 37, 177).
- Backup do 2FA: `randomBytes(5)` (40 bits) em hex + SHA-256 sem sal (`two-factor.service.ts` 63, 128): ponto fraco, ver SKILL.md.
- Tempo constante: `shared/crypto/timing-safe-equal.ts` (`timingSafeStringEqual`: compara o tamanho em bytes e devolve false se diferir, depois `timingSafeEqual`). Usado em `telegram-bot.controller.ts:60` e `oauth-state.store.ts:128`. A busca do hash de token é igualdade no banco (sem `timingSafeEqual`), coerente com o raciocínio acima. O HMAC do `state` do TikTok usa `timingSafeEqual` direto (`tiktok-shop.service.ts:260`).
- Assinaturas exigidas pelo terceiro (não são escolha do SIL): HMAC-SHA1 do OAuth 1.0a no X (`x.publisher.ts:126`), MD5 no JD Union (`jd-union.provider.ts:150`), HMAC-SHA256 no AliExpress (`aliexpress.provider.ts:152`) e SHA-256 no Shopee (`shopee.provider.ts:204`).

## Não verificado
- Qual revisão da NIST SP 800-63B a página representa (o caminho diz 800-63-4; o texto não traz número nem data de publicação). Li cerca de um terço da página (seções 3.1.1.2 e 3.2.2).
- O tamanho do sal gerado pelo pacote `argon2` e a versão do Argon2 (0x13) não foram lidos.
- Se a OWASP/NIST aceitam hash rápido para token de alta entropia: sem afirmação nas fontes lidas.
- Se existe lista de senhas vazadas no cadastro (não procurei).
