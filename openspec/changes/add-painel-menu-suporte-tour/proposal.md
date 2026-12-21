## Why

Spec escrita depois do código (retroativa), para registrar o que entrou no Demo Day (14/12/2026) pelos PRs #999 e #1024:
o menu do painel, a página de Suporte e o tour de boas-vindas não tinham change no OpenSpec. Antes deles, o menu era uma
lista sem ordem de uso, a ajuda ficava fora do painel e quem acabava de criar a conta caía no Painel sem explicação.

## What Changes

1. **Menu em grupos na ordem do trabalho**: Início, Encontrar ofertas, Divulgar, Automatizar, Resultados, Conta e Ajuda
   (`navGroups` em `components/layout/app-sidebar.tsx`). Item só de ADMIN continua escondido para os outros papéis, e o
   servidor continua sendo quem decide o acesso.
2. **Suporte dentro do painel** (`/support`): atalhos para Tutorial, Documentação, Perguntas frequentes e Central de ajuda,
   e o formulário de chamados (`HelpForm`) na mesma página.
3. **Tour de boas-vindas** (`components/onboarding/welcome-tour.tsx`): 5 passos curtos para conta criada há até 14 dias,
   com "Pular tutorial" em todos os passos; Esc e X também pulam; a escolha fica no navegador por pessoa; "Rever a
   apresentação" em Suporte abre de novo.
4. Textos nos 7 idiomas (`messages/*.json`, namespaces `Nav`, `SupportPage`, `WelcomeTour`), sem prometer venda nem comissão.
   O formulário de chamados (`HelpForm`) ainda tem os textos fixos em português: lacuna conhecida, fora desta change.

Fora desta change: o guia de Primeiros passos do Painel (#840, change própria do Compor) e o conteúdo das páginas de
documentação.

## Impact

- Só frontend: `app-sidebar.tsx`, `dashboard-shell.tsx`, `app/support/page.tsx`, `components/onboarding/`, `messages/*.json`.
- Sem rota, tabela ou migration nova. O estado do tour fica em `localStorage` (`sil:tour:<userId>`), sem dado pessoal além
  do id já conhecido pelo navegador.
