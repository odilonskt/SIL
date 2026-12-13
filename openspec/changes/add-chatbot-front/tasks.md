Executor: `frontend`, salvo indicação. Testes antes do código. Grupos 1-6 em modo demo; o grupo 7 depende do backend.

## 1. Contrato e base (#879)
- [x] 1.1 Testes: tipos do funil, duração/erro de passo e feedback com motivo contra a fixture. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=lib/chat`
- [x] 1.2 Ampliar `contract.ts` e `demo.ts`; revisar o PR #943 do Sérgio. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=lib/chat`

## 2. Textos e a11y base (#885, #891)
- [x] 2.1 Chaves `Chat` nos 7 idiomas e teste de paridade. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=messages`
- [x] 2.2 Rótulo "Gerado por IA", RTL, teclado e leitor de tela na janela. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=components/chat`

## 3. Passos e resultados (#903, #883)
- [x] 3.1 Testes e `StepTimeline` com duração, erro, tentar de novo, detalhe com fonte. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=components/chat`
- [x] 3.2 Cartões de produto e "Usar este produto". Verificar com `yarn --cwd packages/frontend test --testPathPatterns=components/chat`

## 4. Ações (#887)
- [x] 4.1 Testes e `ActionCard` com resumo, Desfazer e resultado. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=components/chat`

## 5. Funil, roteiros, primeira conversa e feedback (#889, #893, #907, #908)
- [x] 5.1 Visão do funil e estado vazio. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=chat`
- [x] 5.2 Cartão "Divulgar" e resultado por destino. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=chat`
- [x] 5.3 Tela inicial, "passo X de N", plano sem acesso. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=chat`
- [x] 5.4 Feedback com motivo, aviso de IA e frase de privacidade. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=chat`

## 6. Qualidade (#891)
- [x] 6.1 Lint, tipos e teste de isolamento/cota. Verificar com `yarn --cwd packages/frontend type-check`
- [x] 6.2 Prints feitos (30, em 11-*; fluxo manual com o Sérgio ainda pendente) em `docs/qa/chat-prints`; depois `ui-auditor` e `qa`. Verificar com `ls docs/qa/chat-prints`

## 7. Backend real (bloqueado por #943, #944, #946, #911)
- [ ] 7.1 Histórico, retomar, cota e `source` no contrato real; remover o `TODO #855`. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=lib/chat`
- [ ] 7.2 Endpoints reais de confirmar/desfazer, funil, roteiros e feedback, desligando o demo. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=chat`
- [ ] 7.3 Atualizar `docs/business-rules/CHATBOT.md` e o catálogo. Verificar com `grep -c "BR-CHAT-" docs/business-rules/BUSINESS_RULES_CATALOG.md`
