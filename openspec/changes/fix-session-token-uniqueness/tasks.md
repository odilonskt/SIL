# Tasks

## 1. Emissão única

- [x] 1.1 Adicionar `jti: randomUUID()` (de `node:crypto`) ao payload em `issueSession`. Verificar com `yarn --cwd packages/backend type-check`
- [x] 1.2 Em `auth.service.spec.ts`, testar dois `login` consecutivos do mesmo usuário: `jwtService.sign` recebe `jti` distintos e `session.create` grava hashes distintos. Verificar com `yarn --cwd packages/backend test auth.service`
- [x] 1.3 Teste de regressão com o `JwtService` real: dois tokens assinados no mesmo segundo para o mesmo payload são diferentes. Verificar com o mesmo comando

## 2. Validação

- [x] 2.1 Com o backend rodando, `register` seguido imediatamente de dois `login` em paralelo (`curl … & curl …`): todos 2xx e tokens distintos; um token emitido antes da mudança continua aceito em uma rota protegida

## Workflow follow-up

- Arquivar a change depois da revisão.
