# Design

## Context

`issueSession` assina `{email, sub, role, name}` com `expiresIn: '7d'` e grava `sha(token)` em `Session.token @unique`. A `JwtStrategy` lê apenas `sub`, `email`, `role` e `name` do payload e confere se a sessão existe pelo hash.

## Goals / Non-Goals

**Goals:** tokens únicos por emissão, sem migration e sem invalidar sessões ativas.

**Non-Goals:** mudar o TTL, o armazenamento da sessão ou o token pendente de 2FA.

## Decisions

- **Claim `jti` com `crypto.randomUUID()`.** É o claim padrão (RFC 7519) para identificar um token, tem 122 bits aleatórios e vem do Node sem dependência nova. A estratégia ignora claims extras, então tokens antigos (sem `jti`) continuam válidos.
- **Alternativas descartadas:** `iat` em milissegundos (fora do padrão e ainda sujeito a colisão), retry ao receber `P2002` (mascara a causa), `sleep` (pedido explicitamente para não usar).

## Risks / Trade-offs

- [O token fica ~50 bytes maior] → desprezível para cookie/header.
