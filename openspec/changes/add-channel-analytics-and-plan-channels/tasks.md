Pré-requisito: issue `[backend]` entregue (contrato em `design.md`). Fase 2 depende também de
`plans-expose-feature-flags` arquivada e das perguntas abertas respondidas.

## 1. Fase 1: página de análises (frontend)
- [x] 1.1 [frontend] Testes (falhando) para estado vazio, erro, troca de período por teclado, "sem origem", "dados insuficientes" com n, público sem dados pessoais. Verificar com `powershell -Command "yarn --cwd packages/frontend test analytics"`
- [x] 1.2 [frontend] Criar `app/analytics/page.tsx` com filtro de período, gráfico por canal com tabela alternativa, públicos e correlações, só tokens de cor. Verificar com `powershell -Command "yarn --cwd packages/frontend test analytics"`
- [x] 1.3 [frontend] Chaves i18n do namespace novo em pt primeiro e depois en, es, ja, ko, zh, ar, com teste de paridade de chaves. Verificar com `powershell -Command "yarn --cwd packages/frontend test analytics"`
- [x] 1.4 [frontend] Type-check e lint (só checagem). Verificar com `powershell -Command "yarn --cwd packages/frontend type-check"`
- [ ] 1.5 [reviewer] Revisar o diff (a11y, sem dados inventados, sem cores literais). Verificar com `git diff --stat main`
- [ ] 1.6 [qa] Aceite dos cenários de `channel-analytics-ui` contra o back-end real. Verificar com `powershell -Command "yarn --cwd packages/frontend test"`

## 2. Fase 2: planos por canal (BLOQUEADA)
- [ ] 2.1 [frontend] Teste (falhando) em `pricing-matrix.test.tsx` para os 3 cenários de `plan-catalog`. Verificar com `powershell -Command "yarn --cwd packages/frontend test pricing-matrix"`
- [ ] 2.2 [frontend] Linha de canais em `pricing-matrix.tsx` + i18n nos 7 idiomas (copy comercial só após resposta do usuário). Verificar com `powershell -Command "yarn --cwd packages/frontend test pricing-matrix"`
- [ ] 2.3 [qa] Aceite dos cenários de `plan-catalog`. Verificar com `powershell -Command "yarn --cwd packages/frontend test"`
- [ ] 2.4 [reviewer] Revisão final. Verificar com `git diff --stat main`
