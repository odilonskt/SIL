# Tasks

Rodar yarn, jest e eslint no Windows (o `node_modules` é instalado por ele; ver `docs/DEVELOPMENT.md`). No frontend,
`yarn lint` não corrige arquivos.

## 1. Premissas e ferramenta de auditoria

- [x] 1.1 Confirmar as premissas do design e ajustar `design.md` se alguma divergir: onde está o guia do Next em `node_modules/next/dist/docs/` (raiz ou hoisted) e o que ele diz sobre `layout`, `metadata` e fontes; como declarar tokens de espaçamento no Tailwind 4.1 instalado; se `pointer-coarse:` existe; verificar com um parágrafo de achados no próprio `design.md` (ou "sem divergências")
- [x] 1.2 Adicionar `axe-core` como devDependency de `packages/frontend` (versão com pelo menos duas semanas de publicação) e criar `packages/frontend/scripts/a11y-audit.js`, executável com `playwright-cli run-code --filename=...`, que para a página aberta mede `scrollWidth <= innerWidth`, injeta `axe-core` e imprime violações sérias/críticas, o menor alvo acionável e o contraste do anel de foco; verificar rodando em `http://127.0.0.1:3000/login` e vendo a saída (a linha de base atual, antes de qualquer mudança, é salva em `openspec/changes/refine-frontend-layout-a11y/baseline-audit.md`)

## 2. Tokens, primitivas e documento de padrões

- [x] 2.1 Em `globals.css`, declarar os tokens `gutter`, `section` e `card` (valores do design, com o degrau de `sm`/`md`), escurecer `--ring` e `--muted-foreground` do tema claro e manter o tema escuro; verificar com a auditoria da 1.2 em `/login` nos dois temas (anel de foco ≥ 3:1 contra `--background`, `--card` e `--muted`; `--muted-foreground` ≥ 4,5:1 sobre `--muted`) e com o cálculo anotado em `baseline-audit.md`
- [x] 2.2 Em `components/ui/button.tsx` e `input.tsx`, elevar a área para 44 px com `pointer-coarse:` (incluindo o botão de ícone) e passar o foco do `Input` para `ring-2`, sem mudar o desktop; verificar com a auditoria em emulação de toque (`playwright-cli open --mobile`) medindo o menor alvo ≥ 44 px, e no desktop que as alturas continuam 36/40 px
- [x] 2.3 Criar `docs/FRONTEND_UI.md` (escala de respiro, regras de espaçamento entre irmãos, tamanhos de alvo, foco e contraste, direção lógica, como rodar a auditoria e interpretar o resultado) e linkar no índice `docs/README.md`; verificar que cada comando do doc roda como escrito

## 3. Skip link e casca de autenticação

- [x] 3.1 Criar `SkipLink` (alvo `#conteudo-principal`, visível só com foco, usando os tokens de foco) e o teste de componente; verificar que o primeiro `Tab` focaliza o link e que ativá-lo move o foco para o elemento com `tabIndex={-1}`
- [x] 3.2 Adicionar às mensagens de todos os 7 idiomas (`messages/*.json`) as chaves do skip link e do nome do menu (`Nav.skipToContent`, `Nav.menu`), traduzidas em cada idioma com textos curtos e padrão (sinalizar `es`, `zh`, `ja`, `ko` e `ar` para revisão nativa), nunca ausentes nem em português; verificar com um teste que todo arquivo de `messages/` contém as mesmas chaves do namespace `Nav` de `pt.json` (a paridade do arquivo inteiro não é exigida aqui: `es`, `zh`, `ja`, `ko` e `ar` já faltam 79 chaves da Landing antes desta change, tratadas à parte)
- [x] 3.3 Criar `AuthShell` (`<main id="conteudo-principal" tabIndex={-1}>`, skip link, alternador de tema em `end-4 top-4`) e o teste; verificar que renderiza os filhos dentro de um único `main` e que o alternador tem nome acessível

## 4. Login, 2FA e Cadastro

- [x] 4.1 Escrever primeiro os testes de `login-form`: envio válido chama `login`; e-mail inválido marca o campo (`aria-invalid`), associa a mensagem (`aria-describedby`) e foca o campo; erro do servidor aparece em `role="alert"` e preserva o e-mail; passo de 2FA mostra o campo de código com `autoComplete="one-time-code"`; verificar que os testes falham no código atual pelos motivos certos
- [x] 4.2 Migrar `login-form.tsx` (login e 2FA) para `AuthShell` e `ui/form.tsx`, mantendo schema, handlers e mensagens; aplicar tokens de respiro, `min-h-dvh`, direção lógica (`start-3`, `ps-10`, `end-4`) e `aria-pressed` no mostrar senha; verificar com os testes da 4.1 passando e a auditoria em `/login` a 320, 390, 768 e 1440 px, nos temas claro e escuro e em `pt` e `ar`, sem violações sérias e sem rolagem horizontal
- [x] 4.3 Escrever os testes de `register-form` análogos aos da 4.1 (campos de senha, confirmação, força da senha e erro de servidor) e migrar `register-form.tsx` do mesmo modo, incluindo `autoComplete` (`email`, `new-password`); verificar com os testes e a auditoria em `/register` nas mesmas larguras, temas e idiomas
- [x] 4.4 Registrar em `docs/FRONTEND_UI.md` o padrão de formulário (uso de `ui/form.tsx`, rótulo visível, mensagem associada, onde vai o erro do servidor); verificar que o exemplo do doc corresponde ao código do `login-form`

## 5. Cabeçalho público e Landing

- [x] 5.1 Escrever o teste de `MobileNav` (botão com nome acessível abre o painel, os destinos e Entrar/Criar conta estão no painel, Esc fecha e o foco volta ao botão) e implementar `MobileNav` com `ui/sheet.tsx`; verificar com o teste passando
- [x] 5.2 Atualizar `site-header.tsx`: skip link, `MobileNav` abaixo de `lg` (logo, alternador de tema e botão de menu no cabeçalho; links, idioma, Entrar e Criar conta no painel; o cabeçalho completo só a partir de 1024 px, porque a 768 px ele estoura a janela), landmarks nomeados e direção lógica; verificar na auditoria em `/` a 320, 390, 768 e 1024 px que todos os destinos de 1440 px existem no menu (ou no cabeçalho a partir de `lg`), sem rolagem horizontal, e Tab/Esc funcionam em `playwright-cli`
- [x] 5.3 Substituir os espaçamentos avulsos das seções da Landing (`hero`, `benefits`, `stats`, `cta`, `features`, `getting-started`, `testimonials`, `how-it-works`, `integrations`, `faq`) e do `site-footer` pelos tokens `gutter`/`section`/`card`, com medida de leitura limitada nos textos corridos e `main` com `id` e `tabIndex={-1}`; verificar com a auditoria em `/` a 320, 390, 768 e 1440 px nos dois temas e em `pt` e `ar`, sem rolagem horizontal, sem violações sérias e com zoom de 200% sem corte
- [x] 5.4 Registrar em `docs/FRONTEND_UI.md` o padrão do cabeçalho responsivo e de textos novos em telas traduzidas (chave nos 7 arquivos); verificar que o teste de chaves da 3.2 cobre as chaves adicionadas na 5.1

## 6. Shell do dashboard

- [x] 6.1 Escrever os testes do `DashboardShell` (busca acessível abaixo de `sm`, link de notificações com nome "Notificações, N não lidas" e badge `aria-hidden`, skip link e `main` com `id`) e implementar: busca em segunda linha abaixo de `sm`, notificações como `Link` com `buttonVariants`, skip link e direção lógica; verificar com os testes passando
- [x] 6.2 Em `components/ui/sidebar.tsx`, emitir `aria-current="page"` em `SidebarMenuButton` quando ativo e envolver o menu do `AppSidebar` em `<nav aria-label="Principal">`; verificar com um teste do `AppSidebar` (item ativo com `aria-current`, `nav` nomeada) e conferir que as barras de admin e staff continuam renderizando
- [x] 6.3 Auditar o shell em `/dashboard` (usuário de teste) a 320, 390, 768 e 1440 px, nos dois temas, com a barra lateral aberta e recolhida; verificar sem rolagem horizontal, sem violações sérias, com a busca disponível a 390 px e o menu lateral operável por teclado em tela pequena

## 7. Verificação integrada

- [x] 7.1 Rodar a auditoria completa de todas as telas da fatia (`/`, `/login` incluindo 2FA, `/register`, `/dashboard`) e salvar o resultado em `openspec/changes/refine-frontend-layout-a11y/final-audit.md`, comparando com `baseline-audit.md`; verificar que não restam violações sérias ou críticas e que nenhum requisito das duas specs ficou sem evidência
- [x] 7.2 Amostrar três telas fora da fatia (por exemplo `/products`, `/blog`, `/settings`) nos dois temas para confirmar que o ajuste global de `--ring` e `--muted-foreground` não causou regressão visual evidente; verificar anotando o resultado em `final-audit.md`
- [ ] 7.3 Rodar `yarn --cwd packages/frontend type-check`, `yarn --cwd packages/frontend test` e `yarn --cwd packages/frontend lint` e confirmar que passam; verificar com `git status` que nenhum arquivo do backend nem `schema.prisma` mudou

## Workflow follow-up

- Abrir change própria para completar as 79 chaves da Landing que faltam em `es`, `zh`, `ja`, `ko` e `ar` (Hero, Benefits, CTA, Stats, Features, GettingStarted, Testimonials, FAQ), com revisão nativa, e ampliar o teste de `src/i18n/messages.test.ts` para o arquivo inteiro. Enquanto isso, a Landing nesses idiomas mostra erro de mensagem ausente (o loader não tem fallback).
- Abrir changes seguintes para as telas que ficaram fora (Blog, Feed de ofertas, Docs, Central de ajuda, Termos e Privacidade, Apoie o projeto, Minha conta e o conteúdo de `/dashboard`), reaproveitando os tokens e o roteiro de auditoria.
- Decidir à parte se o Cadastro vira fluxo de 3 passos como no mockup (muda comportamento) e se a marca "Fluxo" substitui "FeedBack Pro" (tratado pela change `update-branding-favicon`).
- Arquivar esta change depois da revisão e conferir o resultado arquivado.
