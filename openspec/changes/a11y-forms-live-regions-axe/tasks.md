## 1. Mensagens e helpers de teste (executor: frontend)

- [x] 1.1 Teste primeiro: em `src/i18n/messages.test.ts`, paridade dos novos namespaces (`Forms`, `Live`) com `pt.json` nos 7 arquivos. Verificar com `yarn --cwd packages/frontend test messages` (falha antes das chaves).
- [x] 1.2 Adicionar as chaves de erro, contagem de resultados, carregando e salvo aos 7 `messages/*.json` (es, ja, ko, zh e ar sinalizados para revisão nativa: revisão nativa pendente, textos escritos pelo agente). Verificar com `yarn --cwd packages/frontend test messages`.
- [x] 1.3 Criar `src/test-utils/intl.tsx` (provider com mensagens pt/en) e `src/test-utils/axe.tsx` (`expectNoA11yViolations(container)` com `color-contrast` desligado). Verificar com `yarn --cwd packages/frontend test a11y`.

## 2. Formulários (executor: frontend)

- [ ] 2.1 Testes primeiro: `aria-invalid`, `aria-describedby`, `role="alert"` e foco em forgot-password, reset-password e change-password. Verificar com `yarn --cwd packages/frontend test password` (falham antes).
- [ ] 2.2 Migrar os três formulários para `ui/form.tsx`, mantendo `react-hook-form`+`zod` e o `Alert` de erro do servidor. Verificar com `yarn --cwd packages/frontend test password` (passam).

## 3. Regiões live e skip link (executor: frontend)

- [ ] 3.1 Testes primeiro para `LiveRegion` e para o skip link em `en` em `auth-shell` e `dashboard-shell`. Verificar com `yarn --cwd packages/frontend test live-region skip-link auth-shell dashboard-shell`.
- [ ] 3.2 Criar `components/ui/live-region.tsx` e aplicá-lo em products, affiliate-links, users, notifications, reports e nas confirmações de configurações. Verificar com `yarn --cwd packages/frontend test products notifications`.
- [x] 3.3 Trocar o texto fixo do `SkipLink` em `auth-shell.tsx` e `dashboard-shell.tsx` por `t("skipToContent")` e ajustar os testes existentes. Verificar com `grep -rn "Pular para" packages/frontend/src --include=*.tsx` (restam só testes que usam o provider pt).

## 4. Axe por tela (executor: frontend)

- [ ] 4.1 Um teste axe por tela: login, register, forgot-password, reset-password, change-password, dashboard shell e landing. Verificar com `yarn --cwd packages/frontend test a11y`.
- [x] 4.2 Documentar em `docs/FRONTEND_UI.md` o `LiveRegion` e o helper axe, citando `scripts/a11y-audit.js` para contraste. Verificar com `grep -n "LiveRegion" docs/FRONTEND_UI.md`.

## 5. apple-icon (executor: frontend)

- [ ] 5.1 Gerar `src/app/apple-icon.png` 180x180 de `public/logos/sil/sil-avatar-v2.svg`. Verificar com `node -e "const b=require('fs').readFileSync('packages/frontend/src/app/apple-icon.png');console.log(b.readUInt32BE(16),b.readUInt32BE(20))"` (imprime 180 180) e abrindo o arquivo.

## 6. Verificação geral (executor: frontend)

- [ ] 6.1 Rodar tipos e testes. Verificar com `yarn --cwd packages/frontend type-check` e `yarn --cwd packages/frontend test`.

## 7. Remover react-query v3 (tarefa final, feita pelo usuário)

- [ ] 7.1 Pedir ao usuário que rode `! yarn --cwd packages/frontend remove react-query` (`yarn.lock` é bloqueado ao agente). Verificar com `grep -n "\"react-query\"" packages/frontend/package.json` (vazio) e `yarn --cwd packages/frontend build`.

## Workflow follow-up

Após a implementação: `qa` valida os critérios (#252, #253, #254, #255, #256), `devops` analisa o impacto no CI, e arquivar com `openspec archive` após a revisão.
