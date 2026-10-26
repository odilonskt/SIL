# Tasks

Comandos a partir da raiz do repositório, com Node no Windows (ver `CLAUDE.md`). Auditoria em navegador:
`docs/FRONTEND_UI.md`, sempre em `http://localhost:3000`.

## 1. Pré-requisitos

- [ ] 1.1 Arquivar `refine-frontend-layout-a11y` (falta a tarefa 7.3) e atualizar a branch; verificar com `openspec list` que ela saiu das changes ativas e que `openspec/specs/` tem `frontend-layout-rhythm` e `frontend-accessible-structure`
- [ ] 1.2 Ler `node_modules/next/dist/docs/` na raiz (convenção `icon`/`apple-icon` e `metadata`) conforme `packages/frontend/AGENTS.md`; verificar anotando as premissas confirmadas no topo de `design.md`
- [ ] 1.3 Salvar a linha de base em `openspec/changes/redesign-site-shadcn-style/baseline-audit.md`: roteiro de auditoria e capturas de `/`, `/login`, `/dashboard`, `/products`, `/settings` e `/blog` nos dois temas; verificar que o arquivo existe com o resultado de cada tela

## 2. Base visual (tokens e componentes `ui/`)

- [ ] 2.1 Em `globals.css`, ajustar `--radius`, escala de texto (corpo 16 px, auxiliar 14 px), entrelinha e `text-balance` nos títulos, mantendo os tokens de respiro, `--ring` e `--muted-foreground`; verificar que `yarn --cwd packages/frontend type-check` passa e que o contraste medido segue ≥ 4,5:1 (texto) e ≥ 3:1 (foco)
- [ ] 2.2 Atualizar `button` (raio médio no lugar de `rounded-full`, sem `active:scale`, transição curta com `motion-reduce`), `input`, `card`, `badge`, `alert`, `skeleton`; escrever testes de componente das variantes e dos estados desabilitado e foco e verificar com `yarn --cwd packages/frontend test`
- [ ] 2.3 Atualizar `tabs`, `dialog`, `sheet`, `select`, `accordion`, `dropdown-menu`, `tooltip`, `command`, `breadcrumb` ao mesmo padrão; verificar abrindo cada um no navegador nos dois temas e em RTL (`cookie-set NEXT_LOCALE ar`) sem sobreposição nem corte
- [ ] 2.4 Adicionar com a CLI do shadcn os componentes que faltam (`table`, `textarea`, `switch`, `pagination` e um estado vazio) e revisar o diff para não sobrescrever `sidebar.tsx`, `form.tsx`, `button.tsx`; verificar com `git diff --stat` que só há arquivos novos ou alterações intencionais
- [ ] 2.5 Criar um componente de estado vazio/erro/carregamento reutilizável e testá-lo (vazio com ação, erro com "tentar de novo" anunciado por `role="alert"`, skeleton); verificar com os testes passando
- [ ] 2.6 Alinhar os tokens `--color-fd-*` do `fumadocs-ui` ao tema para `/docs` não destoar; verificar `/docs` nos dois temas
- [ ] 2.7 Documentar a escala visual (raio, tipografia, componentes, estados) em `docs/FRONTEND_UI.md`; verificar que a seção descreve os valores de `globals.css`
- [ ] 2.8 Amostrar 6 telas (as da 1.3) nos dois temas e em RTL, comparar com a linha de base e corrigir regressões; verificar anotando em `final-audit.md`

## 3. Marca (bloqueada até a pessoa responsável enviar o arquivo)

- [ ] 3.1 Receber a logo em `packages/frontend/public/logos/` (SVG preferido, variantes claro/escuro ou `currentColor`) e verificar com `grep -Ei "<script|on[a-z]+=|foreignObject"` sem resultado e tamanho ≤ 200 KB
- [ ] 3.2 Criar `components/brand/brand-logo.tsx` (variantes `icon` e `horizontal`, tema claro/escuro, nome acessível `Nav.brand`, símbolo decorativo `aria-hidden` ao lado do texto) com teste de nome acessível único e de variante por tamanho; verificar com os testes passando
- [ ] 3.3 Trocar os usos do `JellyfishIcon` (`site-header`, `site-footer`, `integration-flow-diagram`, `Header/page`, `app-sidebar`, `section-sidebar`) e o fundo circular do ícone por `BrandLogo`; verificar com `grep -rn JellyfishIcon packages/frontend/src` sem resultado
- [ ] 3.4 Adicionar `src/app/icon` e `src/app/apple-icon` a partir da logo e atualizar `metadata` de `layout.tsx` com o nome da marca; verificar com `curl -I http://localhost:3000/icon.svg` retornando 200 e a aba exibindo o favicon
- [ ] 3.5 Remover `jellyfish-icon.tsx` e os `public/logos/feedback-pro-ant-*.svg` sem uso (confirmar antes com `grep` e `graphify explain`); verificar `type-check` e `build` passando
- [ ] 3.6 Registrar a regra da marca (arquivo, variantes, onde usar) em `docs/FRONTEND_UI.md` e `public/LOGO_ACCESSIBILITY_GUIDE.md`; verificar que o guia não cita mais a logo antiga

## 4. Landing, autenticação e shell

- [ ] 4.1 Reorganizar a Landing na estrutura de seções do shadcn (herói enxuto, título + descrição curta por seção, `max-w-prose`), removendo `rounded-full`/tamanhos avulsos (`text-[13px]`); texto novo nos 7 arquivos de `messages/`; verificar com o teste de chaves (`src/i18n/messages.test.ts`) e a auditoria a 320, 390, 768 e 1440 px
- [ ] 4.2 Aplicar o novo visual a Login (incluindo 2FA), Cadastro e `AuthVisualPanel`; verificar com os testes dos formulários e a auditoria nos dois temas
- [ ] 4.3 Aplicar o novo visual ao `DashboardShell`, `AppSidebar`, `SectionSidebar` e `Header`, com item ativo (`aria-current`) e logo recolhida; verificar com `app-sidebar.test.tsx` e `dashboard-shell.test.tsx` passando e auditoria de `/dashboard` com a barra aberta e recolhida
- [ ] 4.4 Auditar as telas desta fase e comparar com a linha de base; verificar sem violações sérias ou críticas e sem rolagem horizontal, registrando em `final-audit.md`

## 5. Dashboard e módulos autenticados

- [ ] 5.1 Aplicar o visual e os estados vazio/erro/carregamento a `/dashboard`, `/products`, `/affiliate-links`; verificar com os testes de cada tela alterada e auditoria nos dois temas
- [ ] 5.2 Fazer o mesmo em campanhas, `/automations`, `/bots`, `/reports`, `/notifications`; verificar por auditoria e testes das telas alteradas
- [ ] 5.3 Fazer o mesmo em `/settings` (incluindo billing e credentials), `/profile`, `/users`; verificar por auditoria e testes das telas alteradas
- [ ] 5.4 Atualizar tabelas e listas para o componente `table` com rolagem no próprio contêiner; verificar sem rolagem horizontal da página a 320 px

## 6. Conteúdo público e áreas restritas

- [ ] 6.1 Aplicar o visual e a legibilidade (largura de linha, entrelinha, hierarquia h1→h3) a `/blog`, `/blog/[slug]`, `/docs`, `/help`, `/terms`, `/privacy`, `/status`; verificar com a auditoria e checagem de um único h1 por página
- [ ] 6.2 Aplicar o visual às áreas `/admin` e `/staff` (`admin-sidebar`, `staff-sidebar`); verificar que a navegação e os estados seguem o padrão e que as permissões não mudaram (nenhum arquivo do backend alterado)

## 7. Verificação integrada

- [ ] 7.1 Rodar a auditoria completa de todas as áreas nos dois temas, em RTL e com toque; verificar que não restam violações sérias ou críticas e que cada requisito das duas specs tem evidência em `final-audit.md`
- [ ] 7.2 Procurar estilos avulsos que contrariam o sistema (`rounded-full` em botões, `text-[` menor que 14 px, cores literais); verificar com `grep` e justificar cada exceção restante
- [ ] 7.3 Rodar `yarn --cwd packages/frontend type-check`, `test`, `lint:check` e `yarn build`; verificar que passam e, com `git status`, que nenhum arquivo do backend nem `schema.prisma` mudou

## Workflow follow-up

- Completar as 79 chaves da Landing que faltam em `es`, `zh`, `ja`, `ko` e `ar` (change própria, herdada da change anterior).
- Decidir à parte se a marca muda de nome; esta change só troca a logo.
- Arquivar esta change depois da revisão e conferir o resultado arquivado.
