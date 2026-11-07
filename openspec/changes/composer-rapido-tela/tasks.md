## 1. Contrato e mensagens (executor: frontend)

- [ ] 1.1 Teste primeiro: paridade do namespace `Composer` em `src/i18n/messages.test.ts` (falha antes das chaves). Verificar com `yarn test messages`.
- [ ] 1.2 Adicionar `Composer` e `Nav.navItems.compose` aos 7 `messages/*.json` (es, ja, ko, zh, ar: revisão nativa pendente). Verificar com `yarn test messages`.
- [ ] 1.3 Cliente tipado em `src/lib/api.ts` (`composeSalesPost`, funções de `/channel-lists`). Verificar com `yarn type-check`.

## 2. Tela de composição (executor: frontend)

- [ ] 2.1 Testes primeiro de `compose-page`: colar URL, loading, vazio, falha de carga, 400/403/404, prévia com aviso de limite, sem preço, botões "em breve" desabilitados. Verificar com `yarn test compose`.
- [ ] 2.2 Implementar `src/app/compose/page.tsx` e `src/components/compose/*`. Verificar com `yarn test compose` (passam).

## 3. Listas de canais (executor: frontend)

- [ ] 3.1 Testes primeiro do gerenciador: criar, renomear, remover, adicionar e remover canal, 403 e 409. Verificar com `yarn test channel-lists`.
- [ ] 3.2 Implementar o diálogo `channel-lists-manager`. Verificar com `yarn test channel-lists` (passam).

## 4. Menu e verificação (executor: frontend)

- [ ] 4.1 Item "Compor" em `app-sidebar.tsx` (teste de sidebar e de paridade). Verificar com `yarn test app-sidebar messages`.
- [ ] 4.2 `yarn type-check`, `yarn jest` inteiro, eslint e prettier nos arquivos alterados.
- [ ] 4.3 Pendente (fora desta mudança): ligar "Publicar agora" e "Agendar" quando o #208 for mergeado; auditoria visual em navegador (mobile/desktop, claro/escuro, RTL; #118).
