# Logs, erros e segredos

Fontes (lidas em 2026-11-30, via WebFetch = resumo de modelo):
- https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Error_Handling_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html

## Logging (Cheat Sheet)
- Registrar: falha de validação de entrada, sucesso e falha de autenticação, falha de autorização, falha de sessão (JWT inválido),
  erro de aplicação, mudança de usuário/privilégio, ação de admin, acesso a dado sensível, uso/rotação de chave, upload, import/export.
  Cada entrada: quando, onde, quem, o quê, mais um id de interação.
- Nunca registrar: senha, ID de sessão (no máximo hash), token de acesso, chave, string de conexão, dado de cartão, PII sensível.
- Injeção em log: formato estruturado (JSON); sanitizar CR, LF e delimitadores; limitar o tamanho do valor do usuário.
- Integridade: transporte seguro, detecção de adulteração, leitura restrita e auditada; falha de log não derruba a aplicação;
  proteger contra inundação de log. Sincronizar relógio. Retenção conforme obrigação legal, sem passar do prazo.
- Alertar: falhas repetidas de autenticação entre contas ou IPs; detectar quando o log para ou é apagado.

## Tratamento de erro (Cheat Sheet)
- Corpo genérico ao cliente; detalhe só no log do servidor; handler global no nível do runtime; sem stack trace (página de erro de
  desenvolvedor só em dev); 4xx para erro do cliente, 5xx para falha do servidor e monitorar a taxa de 5xx.
- A página não trata correlation id nem fail closed de forma explícita.

## Segredos (Cheat Sheet)
- Centralizar; menor privilégio; rotação automática; segredo dinâmico de vida curta; fora de código, imagem Docker (`ENV`/`ARG`) e log;
  variável de ambiente só quando nada melhor (vaza por log, processo filho, dump), preferir arquivo montado; CI com OIDC e credencial por job;
  varredura de repositório e hook de pré-commit; cifra autenticada (AES-256-GCM ou ChaCha20-Poly1305); chave separada do dado
  (envelope); auditar acesso; no vazamento: revogar, rotacionar, limpar histórico e logs.

## No SIL (conferido no código, 2026-11-30)
- Erros: `GlobalExceptionFilter` (`APP_FILTER`): `HttpException` de domínio intacta; `P2002` 409, `P2003` 400/409, `P2025` 404 com texto fixo;
  qualquer outro erro vira 500 com `{ statusCode: 500, message: 'Erro interno do servidor' }`; erro de biblioteca só passa se `expose === true`.
  `x-request-id` do cliente só é aceito se casar `^[A-Za-z0-9._-]{1,128}$`, senão `randomUUID()`; o id volta no cabeçalho de resposta.
- Log de erro: 4xx de domínio não é logado; 5xx loga `requestId`, método, rota pelo padrão (não a URL, que pode ter token), código de status e
  `redactSensitive` (e-mail, JWT, `Bearer`/`Basic`, pares `password|token|secret|api_key|authorization|cookie`, hex de 32+); erro do Prisma
  sai sem mensagem nem stack (ela embute os valores da consulta). O redact cobre erros capturados pelo filtro, não todo `console.log`
  ou `Logger` espalhado (não varri).
- Eventos de auth: `logAuthEvent` em `auth.service.ts` (não li o corpo; existe). `ApiKeyAuditInterceptor` na superfície de chave de API.
- Segredos: `env.schema.ts` (Zod) valida variáveis no start; `CredentialCryptoService` cifra credenciais de canais com AES-256-GCM,
  IV aleatório de 12 bytes, tag de autenticação, chave derivada com `scryptSync(CREDENTIAL_ENCRYPTION_KEY, salt fixo no código, 32)`;
  sem a variável, a operação falha com 500 (não grava em claro). Chave de API: SHA-256 em `hash-api-key.ts`; comparação em tempo
  constante em `timing-safe-equal.ts`. Token de sessão: SHA-256 em `Session.token`. Token de reset: 32 bytes aleatórios, só o hash vai ao banco.
- CI: `.github/dependabot.yml` existe e `pr-validation.yml` roda `yarn audit --groups dependencies --level high` (linha 232, dependências,
  não segredos). Grep por gitleaks, trufflehog e detect-secrets em `.github` não achou nada: sem detector de segredo no CI.
- Lacunas: o salt do `scrypt` é constante no código e não há versão de chave nem rotação (trocar `CREDENTIAL_ENCRYPTION_KEY` invalida
  tudo que foi cifrado; não há formato com id de chave); `JWT_SECRET` com mínimo de 16 caracteres; segredos entram por variável de
  ambiente (a Cheat Sheet prefere arquivo montado ou gerenciador; o deploy real na AWS não foi conferido aqui).

## Não verificado
- Varredura de `console.log`/`Logger` com dado sensível fora do filtro global.
- Corpo de `logAuthEvent` e o que ele grava.
- Se há detector de segredo fora de `.github` (hook local, GitHub secret scanning); como os segredos chegam ao ECS.
