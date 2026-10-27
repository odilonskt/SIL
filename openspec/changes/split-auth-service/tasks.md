# Tasks

Todos os grupos são do agente `backend`, exceto a revisão de segurança final. Em cada passo a suíte do módulo fica verde antes do próximo.

## 0. Pré-requisito

- [ ] 0.1 Arquivar a change `fix-session-token-uniqueness` (código já no `HEAD`, commit `fefe176`, tarefas todas marcadas) e confirmar que `openspec/specs/session-issuance/` existe. Verificar com `openspec list` (a change sai da lista) e `openspec list --specs` (aparece `session-issuance`). Não editar os arquivos dessa change

- [ ] 0.2 Arquivar antes as quatro changes de segurança que mexem em `auth/`: `fix-oauth-account-takeover`, `harden-two-factor`, `enforce-account-deactivation` e `harden-auth-input-policy`. Os testes de caracterização do grupo 1 descrevem o comportamento atual; essas correções o mudam, então o refactor parte do comportamento já corrigido. Verificar com `openspec list` (as quatro saem da lista) e `openspec list --specs`

## 1. Testes de caracterização (antes de mover qualquer código)

Escritos contra o `AuthService` atual; todos devem **passar agora**. Reaproveitar a montagem de `auth.service.spec.ts`.

- [ ] 1.1 Registro e OAuth em novo `auth.service.registration.spec.ts`: `register` com sucesso (papel `USER`, hash gravado, plano gratuito, `USER_CREATED`, sessão, sem `password` no resultado) e os quatro caminhos de `oauthLogin` (sem e-mail, conta já vinculada, e-mail de usuário existente, usuário novo). Verificar com `yarn --cwd packages/backend test auth.service.registration`
- [ ] 1.2 Sessão em novo `auth.service.session.spec.ts`: `logout` com e sem token (opções do cookie, `deleteMany` pelo hash) e hash SHA-256 de um valor conhecido fixado como constante. Verificar com `yarn --cwd packages/backend test auth.service.session`
- [ ] 1.3 Senha em novo `auth.service.password.spec.ts`: `forgotPassword` (e-mail inexistente, conta inativa, hash gravado e tokens anteriores apagados na mesma transação, falha de e-mail engolida), `resetPassword` (inválido, usado, expirado, sucesso com tudo na mesma `$transaction`), `changePassword` com a sessão atual preservada. Verificar com `yarn --cwd packages/backend test auth.service.password`
- [ ] 1.4 Login e 2FA, completando o spec existente: atualização de hash legado, `completeTwoFactorLogin` com `purpose` errado e token expirado, `disableTwoFactor` com senha errada e correta. Verificar com `yarn --cwd packages/backend test auth.service -t "2FA|legado"`
- [ ] 1.5 Perfil em novo `auth.service.profile.spec.ts`: `validateUser` (inexistente e sem segredos), `updateProfile` (`userId` do token), `updateAvatar` (salva antes de apagar o antigo), `removeAvatar`. Verificar com `yarn --cwd packages/backend test auth.service.profile`
- [ ] 1.6 Em `auth.controller.spec.ts`, teste que lê a metadata de rotas do `AuthController` (caminho, método HTTP, `@Public`, guardas, papéis) e compara com uma lista literal escrita no teste; a lista é gerada do código atual, antes da divisão. Verificar com `yarn --cwd packages/backend test auth.controller -t "rotas"`
- [ ] 1.7 Teste de compilação do módulo: `Test.createTestingModule({ imports: [AuthModule] })` com Prisma, Mail e PlanAccess substituídos, resolvendo `AuthService` e `JwtStrategy`. Verificar com `yarn --cwd packages/backend test auth.module`
- [ ] 1.8 Linha de base: anotar o total de testes. Verificar com `yarn --cwd packages/backend test` (tudo verde; o total é a referência das tarefas 2 e 3)

## 2. Extração, um service por vez

Para cada item: mover o código sem editar corpo nem mensagens, delegar pela fachada `AuthService` (mesmas assinaturas), registrar em `auth.module.ts` e rodar a suíte inteira. Só a montagem do módulo de teste pode mudar nos specs existentes, nunca as asserções.

- [ ] 2.1 `utils/hash.util.ts` com `sha256Hex` e `utils/sanitize-user.util.ts` com `sanitizeUser`; `AuthAuditService.logAuthEvent`. Verificar com `yarn --cwd packages/backend test auth && yarn --cwd packages/backend type-check`
- [ ] 2.2 `SessionService` (`issueSession` sem edição, `isSessionActive`, `revokeByToken`, `revokeOthers`). A describe "emissão de sessão" passa sem alterar asserções. Verificar com `yarn --cwd packages/backend test auth.service -t "emissão de sessão"` e `yarn --cwd packages/backend test auth`
- [ ] 2.3 `PasswordService`; a revogação de `resetPassword` permanece dentro da mesma `$transaction` (ver `design.md`). Verificar com `yarn --cwd packages/backend test auth.service.password`
- [ ] 2.4 `LoginService` (`login`, `completeTwoFactorLogin`, `disableTwoFactor`, `finishLogin`, `isNewDeviceOrIp`). Verificar com `yarn --cwd packages/backend test auth.service`
- [ ] 2.5 `AccountRegistrationService` (`register`, `oauthLogin`). Verificar com `yarn --cwd packages/backend test auth.service.registration`
- [ ] 2.6 `ProfileService` (`validateUser`, `updateProfile`, `updateAvatar`, `removeAvatar`). Verificar com `yarn --cwd packages/backend test auth.service.profile`
- [ ] 2.7 `AuthService` reduzido a delegação, sem `PrismaService` nem `ConfigService` no construtor; `AuthController`, `JwtStrategy` e `ProductsModule` sem nenhuma alteração. Verificar com `git diff --stat -- packages/backend/src/modules/auth/auth.controller.ts packages/backend/src/modules/auth/strategies packages/backend/src/modules/products` (vazio) e `grep -n "prisma" packages/backend/src/modules/auth/auth.service.ts` (sem saída)

## 3. Verificação final

- [ ] 3.1 Type-check, build, suíte completa e lint sem reescrever arquivos; total de testes maior ou igual ao da 1.8 e nenhum teste antigo removido ou enfraquecido. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend build && yarn --cwd packages/backend test && yarn --cwd packages/backend lint:check` e `git diff -U0 -- 'packages/backend/src/**/*.spec.ts' | grep -E "^-.*(expect|it\()"` (sem linhas removidas de asserções)
- [ ] 3.2 Fluxo real com o backend rodando (`yarn dev:backend`, Postgres e Redis em `127.0.0.1`): `register`, `login`, `GET /auth/me` com o cookie, `logout`, `forgot-password`; mesmas respostas de antes da divisão. Verificar com `curl` nessas rotas, comparando status e formato com a execução na linha de base
- [ ] 3.3 Executar a skill `security-review` sobre o diff da branch. Verificar com o relatório sem achado aberto em autenticação, sessão, senha, 2FA e OAuth; qualquer achado volta para correção antes de concluir

## Workflow follow-up

- `qa` repete 3.2 por API e o fluxo de login por 2FA e por OAuth no navegador, e confere que `GET /auth/me` com um token emitido antes da divisão continua aceito.
- Análise do `devops`: nenhuma variável de ambiente, migration ou mudança de pipeline.
- Abrir, se fizer sentido, uma change futura para injetar os novos services direto no controller e tipar os `any` preservados. Arquivar esta change depois da revisão.
