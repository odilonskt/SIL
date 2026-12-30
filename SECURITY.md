# Segurança do SIL

Descreve o que o código faz hoje. Regras completas: [`docs/business-rules/SECURITY_AND_COMPLIANCE.md`](docs/business-rules/SECURITY_AND_COMPLIANCE.md).

## Reportar uma vulnerabilidade

Não abra issue pública. Use a aba **Security → Report a vulnerability** do repositório (relato privado do GitHub), com
passos para reproduzir e o impacto.

## Controles em vigor

- **Autenticação:** JWT em cookie `httpOnly`, senha com argon2id, 2FA por TOTP, OAuth do Google.
- **Rotas:** `JwtAuthGuard` e `ThrottlerGuard` globais (limite em Redis); dono do recurso sempre no `where`.
- **Entrada:** `ValidationPipe` recusa campo fora do DTO; CORS restrito ao front; headers e CSP via helmet.
- **Segredos:** variáveis validadas no boot (`src/config/env.schema.ts`); credenciais de terceiros cifradas com
  AES-256-GCM; comparação em tempo constante.
- **Dados pessoais em log:** e-mail e id de usuário do chat viram HMAC com `LOG_PII_HMAC_KEY`.
- **IA:** saída do modelo e de ferramenta é dado não confiável; ação só com confirmação da pessoa; tetos de passos,
  tempo, tokens e custo.
- **CI:** Actions fixadas por SHA, CodeQL, guarda de dependências; o agente de revisão não dá push
  ([ADR 0001](docs/adr/0001-portao-gemini-sem-push.md)).

## Incidentes

### `packages/backend/.env.local` no histórico do Git

- **O que houve:** o arquivo entrou no commit `492a6875` e saiu do controle de versão em `62efa8f5`. Continua legível no
  histórico, em todas as versões desse intervalo.
- **Variáveis sensíveis que apareceram:** `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `GOOGLE_CLIENT_SECRET`,
  `META_APP_SECRET`, `MICROSOFT_CLIENT_SECRET`, `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`.
- **Alcance:** por checagem automática dos valores, sem exibi-los: as URLs apontam para `localhost`, o `JWT_SECRET`
  parece exemplo e os demais estavam vazios.
- **Pendente (dono):** confirmar que nenhum ambiente usa esses valores (trocar o `JWT_SECRET` na dúvida) e remover o
  arquivo do histórico.

## Se um segredo vazar

1. Trocar o segredo primeiro (limpar o histórico não desfaz o vazamento). Trocar `JWT_SECRET` derruba as sessões.
2. Procurar uso indevido nos logs.
3. Remover do histórico e registrar aqui.
