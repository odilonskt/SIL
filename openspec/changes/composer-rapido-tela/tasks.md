## 1. Contrato e mensagens (executor: frontend)

- [x] 1.1 Teste primeiro: paridade do namespace `Composer` em `src/i18n/messages.test.ts` (falha antes das chaves). Verificar com `yarn test messages`.
- [x] 1.2 Adicionar `Composer` e `Nav.navItems.compose` aos 7 `messages/*.json` (es, ja, ko, zh, ar: revisão nativa pendente). Verificar com `yarn test messages`.
- [x] 1.3 Cliente tipado em `src/lib/api.ts` (`composeSalesPost`, funções de `/channel-lists`). Verificar com `yarn type-check`.

## 2. Tela de composição (executor: frontend)

- [x] 2.1 Testes primeiro de `compose-page`: colar URL, loading, vazio, falha de carga, 400/403/404, prévia com aviso de limite, sem preço, botões "em breve" desabilitados. Verificar com `yarn test compose`.
- [x] 2.2 Implementar `src/app/compose/page.tsx` e `src/components/compose/*`. Verificar com `yarn test compose` (passam).

## 3. Listas de canais (executor: frontend)

- [x] 3.1 Testes primeiro do gerenciador: criar, renomear, remover, adicionar e remover canal, 403 e 409. Verificar com `yarn test channel-lists`.
- [x] 3.2 Implementar o diálogo `channel-lists-manager`. Verificar com `yarn test channel-lists` (passam).

## 4. Menu e verificação (executor: frontend)

- [x] 4.1 Item "Compor" em `app-sidebar.tsx` (teste de sidebar e de paridade). Verificar com `yarn test app-sidebar messages`.
- [x] 4.2 `yarn type-check` e `yarn jest` inteiro passam; eslint sem erro de regra de código (o plugin prettier do eslint usa a config de aspas simples da raiz, que o front não segue).
- [ ] 4.3 Pendente (fora desta mudança): ligar "Publicar agora" e "Agendar" quando o #208 for mergeado; auditoria visual em navegador (mobile/desktop, claro/escuro, RTL; #118).
