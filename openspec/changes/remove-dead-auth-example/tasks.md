# Tasks

## 1. Backend (agente `backend`)

- [ ] 1.1 Registrar a linha de base: rodar a suíte e anotar o total de testes. Verificar com `yarn --cwd packages/backend test` (o total anotado é a referência da tarefa 1.4)
- [ ] 1.2 Mover o conteúdo útil para `docs/IP_SECURITY_IMPLEMENTATION.md`: nova seção "Esboço de integração (não implementado)" com os roteiros de login, pagamento, endpoints de IP e notificações; descartar `generateOtp` (citar `crypto.randomInt` como o caminho seguro) e resumir `parseUserAgent` em uma frase. Verificar com `grep -n "Math.random" docs/IP_SECURITY_IMPLEMENTATION.md` (sem saída)
- [ ] 1.3 Trocar as 4 referências a `ip-validation-usage.example.ts` na doc (linhas 103, 140, 186 e 314) por links para a nova seção. Verificar com `grep -rn "ip-validation-usage" docs packages/backend/src` (sem saída)
- [ ] 1.4 Remover `packages/backend/src/modules/auth/examples/` com `git rm`. Verificar com `find packages/backend/src \( -iname "*.example.*" -o -iname "*.sample.*" -o -type d -name examples \)` (sem saída)
- [ ] 1.5 Rodar type-check, build e testes. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend build && yarn --cwd packages/backend test` (total de testes igual ao da 1.1)

## Workflow follow-up

- `qa` confere que o backend sobe e que `auth` responde como antes (login e `/auth/me`).
- Análise do `devops`: confirmar que nenhum job de CI referencia o arquivo removido. Depois da revisão, arquivar a change.
- Opcional: `graphify update .` para tirar o arquivo do grafo de código.
