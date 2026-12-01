# Back end: entrada, autenticação, sessão, JWT, REST

Fontes (lidas em 2026-11-30, via WebFetch = resumo de modelo):
- https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html
- ASVS 5.0.0 (30 de maio de 2025): https://asvs.owasp.org/ ; níveis em
  https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x03-What-is-the-ASVS.md

## ASVS e Top 10
- Top 10 vigente: edição 2025 (https://owasp.org/www-project-top-ten/ e https://top10.owasp.org/2025). A01 Broken Access
  Control, A02 Security Misconfiguration, A03 Software Supply Chain Failures, A04 Cryptographic Failures, A05 Injection,
  A06 Insecure Design, A07 Authentication Failures, A08 Software or Data Integrity Failures, A09 Security Logging and
  Alerting Failures, A10 Mishandling of Exceptional Conditions. Os nomes e a ordem diferem de 2021: não cite IDs de 2021.
- ASVS 5.0.0, três níveis (texto do repositório oficial): L1 é a base mínima, cerca de 20% dos requisitos; L2 é o alvo da maioria
  das aplicações, cerca de 70% somando L1 e L2; L3 é a garantia máxima, os ~30% finais. Comece por L1 e suba conforme a necessidade.
  A página asvs.owasp.org em si não descreve os níveis.

## Regras (números exatos das páginas)
- Senha: com MFA, menos de 8 é fraca; sem MFA, menos de 15; teto de pelo menos 64; sem regra de composição; sem troca periódica;
  checar contra lista de vazadas; aceitar Unicode e espaço; não truncar em silêncio.
- Login: mesma resposta, status e tempo para usuário errado, senha errada, conta inexistente ou bloqueada; limite de tentativas
  por conta (não só por IP); recuperação de senha com resposta genérica; exigir senha atual para trocar.
- Hash de senha: Argon2id com no mínimo m=19 MiB (19456 KiB), t=2, p=1; scrypt N=2^17, r=8, p=1; bcrypt (legado) fator 10 ou mais
  e limite de 72 bytes; PBKDF2-HMAC-SHA256 com 600.000 iterações. Pepper opcional, fora do banco.
- Sessão: ID com pelo menos 64 bits de entropia de CSPRNG (próprio: 128 bits ou mais); cookie `Secure`, `HttpOnly`, `SameSite` explícito,
  sem `Domain`, prefixo `__Host-` recomendado; ID só por cookie; regenerar ID após login e mudança de privilégio; timeout ocioso
  e absoluto no servidor (ocioso 2-5 min em alto valor, 15-30 min em baixo risco); logout invalida no servidor; nunca guardar sessão
  em `localStorage`/`sessionStorage`; `Cache-Control: no-store` em resposta com dado de sessão.
- JWT: rejeitar `alg: none`; fixar o algoritmo no código; segredo HMAC com pelo menos o tamanho do hash (256 bits no HS256) e
  "pelo menos 160 bits de entropia"; exigir e validar `exp`, `iss`, `aud`; revogação por denylist de `jti`/`iss`; a página
  desencoraja JWT como sessão stateless (a revogação tira o stateless).
- Entrada: allowlist; validar no servidor; limite de tamanho e profundidade antes do parse; validar objeto inteiro (campo desconhecido,
  aninhado, tamanho de array); rejeitar em vez de consertar; regex com limite de entrada e sem backtracking; validação não substitui
  query parametrizada, codificação de saída nem checagem de autorização.
- REST: HTTPS; autorização em todo endpoint não público e por método; lista explícita de métodos (405); `Content-Type` exigido em
  corpo (415); 413 para corpo grande; 401 sem credencial, 403 sem permissão; 429 no limite; erro genérico sem stack; CORS só com origens
  necessárias; `Cache-Control: no-store` em resposta sensível.

## No SIL (conferido no código, 2026-11-30)
- Guards globais (`app.module.ts`): `JwtAuthGuard` e `ThrottlerGuard` como `APP_GUARD`; rota pública só com `@Public()`.
  Throttler `default` 120/min e `api-key` 60/min, ambos por IP/chave, com Redis (`ThrottlerStorageRedisService`); nas rotas de
  auth `@Throttle` de 5/min (10/min no avatar), por IP.
- `main.ts`: `ValidationPipe` com `whitelist`, `transform` e `forbidNonWhitelisted` (rejeita campo desconhecido); CORS com origem única
  `FRONTEND_URL`, `credentials: true`, métodos e cabeçalhos explícitos; `cookieParser`; `rawBody: true` (assinatura de webhook).
  Não há `bodyParser` com limite explícito em `main.ts` (vale o padrão do Nest/Express; não medi).
- Senha: `password.util.ts` usa `argon2.hash(plain, { type: argon2.argon2id })`, sem parâmetros explícitos (valem os padrões da biblioteca
  `argon2`; não conferi os números). Hash antigo `$2a/$2b/$2y` (bcryptjs) ainda verifica e há função que marca para rehash.
  Política 10 a 128 caracteres (`password-policy.ts`); o login só aplica o teto. `auth.service.ts` compara contra um hash falso quando o
  usuário não existe (mesmo custo, anti-enumeração por tempo).
- Sessão: cookie `access_token` (`auth.controller.ts`, `setAuthCookie`): `httpOnly`, `sameSite: 'strict'`, `secure` só em produção,
  `maxAge` = `JWT_EXPIRATION` (padrão 7d, mesma duração no JWT e em `Session.expiresAt`). `jwt.strategy.ts` lê só o cookie e exige
  linha em `Session` (guarda o SHA-256 do token): é o que permite revogar. Logout apaga a linha e o cookie; troca/reset de senha apaga
  as sessões do usuário (`session.deleteMany`). Cada login emite JWT novo com `jti` aleatório.
- JWT: `JWT_SECRET` com mínimo de 16 caracteres (`env.schema.ts`), abaixo do que a página pede (256 bits); `passport-jwt` e
  `JwtModule` sem `algorithms` explícito, sem `iss` nem `aud` no payload ou na verificação (o código não mostra nenhum).
  O mesmo `JWT_SECRET` assina também os tokens de verificação de e-mail e de 2FA pendente (`auth.service.ts`) e de TikTok Shop.
- Lacunas confirmadas: sem bloqueio por conta (grep `lock` em `modules/auth`: só `blockUnverified`); só limite por IP;
  sem timeout ocioso (a sessão dura até 7d fixos); cookie sem `__Host-`; `secure` desligado fora de produção (esperado em dev);
  MFA é TOTP opcional (`two-factor.service.ts`), não exigido.
- IDs de recurso: ownership por `userId` no service é regra do repo (CLAUDE.md); a verificação por rota é da skill
  `nestjs-seguranca-solid` e não foi refeita aqui.

## Não verificado
- Parâmetros reais do Argon2id (m, t, p) usados pela biblioteca instalada.
- Se o `passport-jwt`/`jsonwebtoken` instalado rejeita `none` e quais algoritmos aceita com segredo simétrico (não li o `node_modules`).
- Limite padrão de corpo do Express no Nest 11 e se algum controller o muda.
- Cobertura de ownership em todas as rotas.
