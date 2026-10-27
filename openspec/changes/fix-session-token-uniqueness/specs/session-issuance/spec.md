# Spec Delta

## Purpose

Garante que cada login, registro ou login OAuth emite uma sessão própria e única, sem colisões entre emissões simultâneas do mesmo usuário.

## ADDED Requirements

### Requirement: Cada emissão de sessão gera um token único
Cada sessão emitida SHALL ter um token distinto de todos os outros, inclusive de outros emitidos para o mesmo usuário no mesmo segundo. A unicidade SHALL vir de um valor aleatório criptograficamente seguro, e não da resolução do relógio.

#### Scenario: Dois logins no mesmo segundo
- **WHEN** o mesmo usuário faz login duas vezes dentro do mesmo segundo
- **THEN** as duas requisições respondem com sucesso, com tokens diferentes, e as duas sessões ficam registradas

#### Scenario: Registro seguido de login imediato
- **WHEN** um usuário se registra e faz login logo em seguida
- **THEN** o login responde com sucesso, sem erro de conflito ou erro interno

### Requirement: Sessões existentes continuam válidas
A mudança na emissão SHALL manter válidos os tokens emitidos antes dela até expirarem.

#### Scenario: Token emitido antes da mudança
- **WHEN** um cliente usa um token emitido antes da mudança e ainda não expirado
- **THEN** a rota protegida responde normalmente
