# Proposal

## Why

`packages/backend/src/modules/auth/auth.service.ts` tem 558 linhas (conferido com `wc -l`) e reúne **seis responsabilidades distintas** que mudam por motivos diferentes:

1. **Login por credenciais e segundo fator**: `login`, `completeTwoFactorLogin`, `disableTwoFactor`, `finishLogin`, `isNewDeviceOrIp`.
2. **Criação de conta**: `register` e `oauthLogin` (Google, Microsoft, Facebook), que criam ou localizam o usuário, atribuem o plano gratuito e abrem sessão.
3. **Sessão**: `issueSession`, `isSessionActive`, `logout`, `hashToken`, e a revogação de sessões feita dentro de `changePassword` e `resetPassword`.
4. **Senha**: `forgotPassword`, `resetPassword`, `changePassword`, `hashResetToken`.
5. **Perfil e avatar**: `validateUser`, `updateProfile`, `updateAvatar`, `removeAvatar`. Isto não é autenticação.
6. **Apoio comum**: `logAuthEvent` (auditoria) e `sanitizeUser`.

O resultado é um service com sete dependências no construtor, no qual qualquer mudança em, por exemplo, o fluxo de OAuth obriga a ler e testar tudo; e as duas mudanças de maior risco do módulo (emissão de sessão e troca de senha) vivem no mesmo arquivo. Quem sente: quem mantém `auth` e quem revisa PRs de segurança nele.

Fatos conferidos que condicionam a ordem do trabalho:

- `AuthService` só é injetado por `AuthController` e por `JwtStrategy` (`isSessionActive`). `ProductsModule` importa `AuthModule`, mas não injeta `AuthService`. `AuthModule` exporta `AuthService`.
- `auth.service.spec.ts` tem 16 casos e cobre login, 2FA, `register` (só o conflito), `isSessionActive`, `changePassword` e a emissão de sessão. **Sem teste hoje**: `register` com sucesso, `oauthLogin`, `logout`, `forgotPassword`, `resetPassword`, `disableTwoFactor`, `validateUser` e todo o perfil/avatar. Mover código sem teste nesses fluxos seria mexer às cegas em autenticação.
- A change em andamento `fix-session-token-uniqueness` (token com `jti`) já está implementada em `issueSession` (commit `fefe176`) e com todas as tarefas marcadas; só falta arquivá-la. Esta change **mexe no mesmo método e no mesmo spec**, então só começa depois que aquela for arquivada.

## What Changes

- Separar `AuthService` por responsabilidade, nunca por contagem de linhas, **sem mudar comportamento, rotas, mensagens de erro, formato das respostas nem fluxos de autenticação**:
  - `LoginService` (responsabilidade 1),
  - `AccountRegistrationService` (2),
  - `SessionService` (3),
  - `PasswordService` (4),
  - `ProfileService` (5),
  - `AuthAuditService` e a função `sanitizeUser` em `utils/` (6). Os dois hashes SHA-256 idênticos (`hashToken` e `hashResetToken`) viram uma função só.
- `AuthService` permanece como **fachada fina**, com os mesmos métodos públicos e as mesmas assinaturas, delegando aos novos services. `AuthController`, `JwtStrategy`, `AuthModule` (que continua exportando `AuthService`) e `ProductsModule` não mudam.
- Primeiro, **testes de caracterização** dos fluxos sem cobertura e um teste que fixa a tabela de rotas do `AuthController`; só depois o código se move. Ao final, `security-review`.
- Fora de escopo: mudar qualquer fluxo de autenticação, TTLs, mensagens, `Session`/schema, o formato do JWT, a heurística de novo dispositivo, injetar os novos services direto no controller (próxima change, se fizer sentido), e limpar o `any` de `logout(res: any)`, `issueSession` e `sanitizeUser` (preservados como estão).

## Capabilities

### New Capabilities
- `auth-account-flows`: comportamento que a divisão deve preservar em cadastro, login, OAuth, sessão, senha e perfil, e a estabilidade da superfície pública (`AuthService` e rotas).

### Modified Capabilities
(nenhuma; `session-issuance`, da change `fix-session-token-uniqueness`, é preservada e não é tocada aqui)

## Impact

- **Backend**: `packages/backend/src/modules/auth/` (novos `login.service.ts`, `account-registration.service.ts`, `session.service.ts`, `password.service.ts`, `profile.service.ts`, `auth-audit.service.ts`, `utils/sanitize-user.util.ts`, `utils/hash.util.ts`; `auth.service.ts` reduzido a fachada; `auth.module.ts` registra os novos providers; specs novos e ajuste só da montagem do módulo de teste em `auth.service.spec.ts`).
- **API, banco, migrations, env**: nenhum.
- **Dependência de ordem**: arquivar `fix-session-token-uniqueness` antes de começar.
