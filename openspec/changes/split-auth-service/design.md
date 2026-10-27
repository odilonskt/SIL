# Design

## Context

`AuthService` concentra seis responsabilidades (ver `proposal.md`). O pedido é dividir sem alterar comportamento. Dependências de cada parte:

| Novo service | Métodos que recebe | Depende de |
|---|---|---|
| `LoginService` | `login`, `completeTwoFactorLogin`, `disableTwoFactor`, `finishLogin`, `isNewDeviceOrIp` | `PrismaService`, `JwtService`, `ConfigService`, `MailService`, `TwoFactorService`, `SessionService`, `AuthAuditService` |
| `AccountRegistrationService` | `register`, `oauthLogin` | `PrismaService`, `PlanAccessService`, `SessionService`, `AuthAuditService` |
| `SessionService` | `issueSession`, `isSessionActive`, `revokeByToken` (de `logout`), `revokeOthers` (de `changePassword`) | `PrismaService`, `JwtService`, `ConfigService` |
| `PasswordService` | `forgotPassword`, `resetPassword`, `changePassword` | `PrismaService`, `ConfigService`, `MailService`, `SessionService`, `AuthAuditService` |
| `ProfileService` | `validateUser`, `updateProfile`, `updateAvatar`, `removeAvatar` | `PrismaService`, `AvatarStorageService` |
| `AuthAuditService` | `logAuthEvent` | `PrismaService` |

Não há dependência circular: `SessionService` e `AuthAuditService` são folhas.

## Decisions

- **Fachada em vez de trocar os chamadores.** `AuthService` mantém os mesmos métodos públicos e delega. Assim `AuthController` e `JwtStrategy` ficam intactos e o risco da change fica só dentro do módulo. Alternativa descartada: injetar os novos services direto no controller agora; aumenta a superfície alterada sem ganho imediato e pode ser feito depois, com os testes desta change como rede de segurança.
- **A revogação de sessões do reset de senha continua dentro da mesma `$transaction`.** Em `resetPassword`, `session.deleteMany` é um dos itens do array passado a `prisma.$transaction([...])`. `PasswordService` continua montando esse array por conta própria; **não** se troca por uma chamada `await sessionService.revokeAll(...)`, que tiraria a revogação da transação (senha trocada com sessões antigas vivas, se a segunda operação falhar). Já `changePassword` faz `update` e depois `deleteMany` em operações separadas hoje; isso é preservado, e `revokeOthers` só encapsula o `deleteMany`.
- **`issueSession` é movido sem edição.** Mantém o `jti` aleatório, `expiresIn: '7d'`, o segredo vindo de `JWT_SECRET` e a gravação do hash em `Session.token`. Os testes da describe "emissão de sessão", criados pela change `fix-session-token-uniqueness`, passam sem alteração de asserção (só a montagem do módulo de teste muda).
- **Um único `sha256Hex`.** `hashToken` e `hashResetToken` têm o mesmo corpo (`createHash('sha256').update(x).digest('hex')`). Unificar é seguro porque o resultado é idêntico; um teste de caracterização fixa o hash de um valor conhecido antes, para provar a equivalência.
- **`disableTwoFactor` fica em `LoginService`.** Ele reconfere a senha (reautenticação) e delega a `TwoFactorService.disable`; não há razão para um service próprio e `TwoFactorService` não deve passar a depender de `verifyPassword`.
- **Ordem do trabalho.** Primeiro caracterizar (testes que passam com o código atual), depois extrair um service por vez, rodando a suíte a cada extração. Cada commit é verde.

## Risks / Trade-offs

- [Colisão com `fix-session-token-uniqueness`, que altera `issueSession` e `auth.service.spec.ts`] → a change só começa depois de ela ser arquivada; hoje o código dela já está no `HEAD`, então basta arquivar.
- [Regressão sutil em autenticação] → testes de caracterização antes de mover, fachada com assinaturas idênticas, tabela de rotas fixada por teste, e `security-review` ao final.
- [Mais arquivos no módulo] → cada um tem uma responsabilidade nomeada. `LoginService` continua com 7 dependências (a divisão não reduz isso nele); os demais ficam com 1 a 5.
