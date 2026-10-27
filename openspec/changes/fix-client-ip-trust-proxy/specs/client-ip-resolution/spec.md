# Spec Delta

## Purpose

Define como o backend determina o IP do cliente quando roda atrás de um proxy reverso (nginx), de forma que rate limit,
auditoria e rastreio de cliques usem o IP real e que um cliente nunca consiga escolher o próprio IP.

## ADDED Requirements

### Requirement: Número de proxies de confiança é configuração validada
O backend SHALL ler `TRUST_PROXY_HOPS` (inteiro de 0 a 10, padrão 0), validado pelo schema Zod em `config/env.schema.ts`, e SHALL aplicá-lo com `app.set('trust proxy', <hops>)` na inicialização. Valor inválido SHALL impedir a inicialização.

#### Scenario: Padrão seguro
- **WHEN** `TRUST_PROXY_HOPS` não está definida
- **THEN** `validateEnv` devolve `TRUST_PROXY_HOPS = 0` e o `trust proxy` do Express fica em `0`

#### Scenario: Valor válido
- **WHEN** `TRUST_PROXY_HOPS=1`
- **THEN** `validateEnv` devolve o número `1` (não a string) e `applyTrustProxy(app, 1)` grava `trust proxy = 1`

#### Scenario: Valor inválido
- **WHEN** `TRUST_PROXY_HOPS` é `abc`, `-1`, `1.5` ou `11`
- **THEN** `validateEnv` lança erro citando `TRUST_PROXY_HOPS` e a aplicação não sobe

### Requirement: O IP do cliente é o do cliente atrás do proxy de confiança
Com `TRUST_PROXY_HOPS = N` (N maior que 0), `req.ip` e o decorator `@Ip()` SHALL devolver o endereço que o N-ésimo proxy de confiança registrou em `X-Forwarded-For` (a N-ésima entrada a partir do fim da lista), e SHALL NOT devolver o endereço do próprio proxy nem uma entrada que o cliente tenha escrito no início da lista.

#### Scenario: Cliente atrás de um proxy
- **WHEN** com `TRUST_PROXY_HOPS=1` chega uma requisição com `X-Forwarded-For: 203.0.113.7`
- **THEN** `req.ip` e `@Ip()` valem `203.0.113.7`

#### Scenario: Cliente tenta forjar o cabeçalho
- **WHEN** com `TRUST_PROXY_HOPS=1` chega `X-Forwarded-For: 198.51.100.9, 203.0.113.7` (a primeira entrada escrita pelo cliente, a última pelo nginx)
- **THEN** `req.ip` vale `203.0.113.7`, nunca `198.51.100.9`

#### Scenario: Dois proxies em cadeia
- **WHEN** com `TRUST_PROXY_HOPS=2` chega `X-Forwarded-For: 203.0.113.7, 10.0.0.2`
- **THEN** `req.ip` vale `203.0.113.7`

### Requirement: Sem proxy de confiança, o cabeçalho do cliente é ignorado
Com `TRUST_PROXY_HOPS = 0`, o backend SHALL ignorar `X-Forwarded-For` e `X-Real-IP`, e `req.ip` SHALL ser o endereço da conexão TCP.

#### Scenario: Cabeçalho forjado sem proxy
- **WHEN** com `TRUST_PROXY_HOPS=0` chega uma requisição direta com `X-Forwarded-For: 1.2.3.4`
- **THEN** `req.ip` é o endereço de loopback da conexão de teste e não `1.2.3.4`

#### Scenario: Forjar o cabeçalho não ganha balde de rate limit novo
- **WHEN** com `TRUST_PROXY_HOPS=0` um cliente faz 6 POSTs em `/auth/login` (limite 5/min), cada um com um `X-Forwarded-For` diferente
- **THEN** o sexto responde 429

### Requirement: Rate limit por IP separa clientes distintos atrás do proxy
Com `TRUST_PROXY_HOPS=1`, o limite por IP do `ThrottlerGuard` SHALL contar cada IP de cliente em um balde próprio, de modo que o excesso de um cliente não bloqueie outro.

#### Scenario: Um atacante não bloqueia os demais
- **WHEN** o cliente A (`X-Forwarded-For: 203.0.113.7`) faz 6 POSTs em `/auth/login` e depois o cliente B (`X-Forwarded-For: 203.0.113.8`) faz 1 POST
- **THEN** o sexto de A responde 429 e o de B não responde 429

### Requirement: Registros de auditoria guardam o IP real do cliente
`AuditLog.ip` (login, registro, recuperação de senha), `AffiliateLinkClick.ip`, `ProductViewLog.ip` e o log de uso de chave de API SHALL receber o IP resolvido conforme os requisitos acima.

#### Scenario: Login atrás do proxy
- **WHEN** com `TRUST_PROXY_HOPS=1` o usuário faz login com `X-Forwarded-For: 203.0.113.7`
- **THEN** `AuthService.login` recebe `meta.ip = "203.0.113.7"` e a linha de `AuditLog` é gravada com esse IP

#### Scenario: Novo dispositivo por IP
- **WHEN** existe um `AuditLog` de LOGIN do usuário com `ip = 203.0.113.7` e `userAgent = X`, e chega um login com `X-Forwarded-For: 203.0.113.8` e `userAgent = Y`
- **THEN** `isNewDeviceOrIp` é verdadeiro (a heurística só considera "conhecido" se o IP ou o user-agent já foi visto); antes da correção o IP do nginx, igual em todos os logins, fazia todo login parecer conhecido e o aviso de novo dispositivo nunca disparava

### Requirement: Ligar `trust proxy` só com a porta do backend fechada ao público
Em produção, `TRUST_PROXY_HOPS` maior que 0 SHALL ser usado somente quando o backend não é alcançável senão pelo proxy de confiança; a documentação de deploy SHALL registrar essa precondição e a ordem em relação às changes de exposição de rede.

#### Scenario: Documentação da precondição
- **WHEN** se lê `docs/ENVIRONMENT_VARIABLES.md` e `docs/DEPLOY.md`
- **THEN** a variável `TRUST_PROXY_HOPS` está descrita com o padrão `0`, o valor `1` atrás do nginx e o aviso de que a porta 3001 não pode estar publicada

#### Scenario: Compose de produção
- **WHEN** se roda `docker compose -f docker-compose.prod.yml config`
- **THEN** o serviço `backend` traz `TRUST_PROXY_HOPS` no `environment`, com padrão `0` quando a variável não está definida no ambiente
