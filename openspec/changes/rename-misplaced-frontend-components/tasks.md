# Tasks

Rodar yarn, jest e eslint no Windows (o `node_modules` é instalado por ele; ver `docs/DEVELOPMENT.md`). Do WSL:
`cmd.exe /c "cd /d C:\Users\User\Desktop\projeto-feedback-prod && yarn --cwd packages/frontend <script>"`. No frontend,
`yarn lint` não corrige arquivos. Executor de todos os grupos: `frontend`. Base: branch limpa a partir de
`origin/chore/organize-monorepo` (ver o proposal), não de `main`.

## 1. Linha de base e teste de caracterização

- [ ] 1.1 Criar a branch limpa e registrar a linha de base: `type-check`, `test` e `build` do frontend, com o total de testes anotado. Verificar com `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend test && yarn --cwd packages/frontend build` (códigos de saída 0; o total é a referência da tarefa 3.1)
- [ ] 1.2 Confirmar que os três arquivos removíveis são mortos. Verificar com `grep -rnE "AuthActions|Avata/|HeardPage" packages/frontend/src` (só aparecem as definições e o import de `AuthActions` para `Avata`) e `ls packages/frontend/public` (sem `avatar-default.png`)
- [ ] 1.3 Escrever `packages/frontend/src/components/Header/header.test.tsx` (ainda no caminho antigo, importando `@/components/Header/page`) com os cenários da spec: papéis ADMIN/SUPPORT/ANALYST/USER na navegação `Principal`, busca com valor aparado e codificado, busca só com espaços, selo `9+` com contador 12, clique em `Notificações` e botões do visitante. Usar os mesmos mocks de `components/layout/dashboard-shell.test.tsx` (`next/navigation`, `useAuth`, `AvatarDropdown`, `ThemeToggleButton`, `@/lib/api`) e `useMotionPreferences`. Verificar com `yarn --cwd packages/frontend test --testPathPattern=header.test` passando contra o código atual

## 2. Mover o cabeçalho

- [ ] 2.1 `git mv packages/frontend/src/components/Header/page.tsx packages/frontend/src/components/layout/app-header.tsx` e o teste da 1.3 para `components/layout/app-header.test.tsx`; renomear o export `Header` para `AppHeader` e ajustar o import do teste. Verificar com `ls packages/frontend/src/components/Header` (diretório inexistente) e `yarn --cwd packages/frontend test --testPathPattern=app-header` passando
- [ ] 2.2 Atualizar os 12 imports nas páginas (`import { AppHeader } from "@/components/layout/app-header"` e o uso `<AppHeader />`). Verificar com `grep -rn "components/Header" packages/frontend/src` sem saída e `grep -rln "layout/app-header" packages/frontend/src/app | wc -l` igual a 12

## 3. Remover o código morto

- [ ] 3.1 Remover com `git rm` `components/Avata/page.tsx`, `components/AuthActions.tsx` e `src/app/HeardPage.tsx`. Verificar com `grep -rnE "Avata|AuthActions|HeardPage" packages/frontend/src` sem saída e `find packages/frontend/src/components -maxdepth 1 -type f` sem saída
- [ ] 3.2 Rodar a busca de nomes reservados. Verificar com `find packages/frontend/src \( -name page.tsx -o -name layout.tsx -o -name route.ts \) -not -path "*/src/app/*"` sem saída
- [ ] 3.3 Rodar a suíte completa. Verificar com `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend test && yarn --cwd packages/frontend lint && yarn --cwd packages/frontend build` (saída 0; total de testes igual ao da 1.1 mais os novos da 1.3)

## 4. Registro de conflitos

- [ ] 4.1 Antes de abrir o PR, rebasear na versão mais recente da branch base e listar na descrição os arquivos que conflitaram com as alterações locais do dono (esperados em `components/layout/`) e a resolução. Verificar com `git diff --name-status origin/chore/organize-monorepo...HEAD` mostrando só as 12 páginas, `layout/app-header*`, as remoções e nada dos arquivos de `home/`, `auth/` e `ui/`

## Workflow follow-up

- `qa` abre as páginas `/products` e `/settings` logado e conferem navegação, busca e notificações no navegador.
- Análise do `devops`: confirmar que nenhum workflow ou script cita `components/Header`. Depois da revisão, arquivar a change.
- Depois desta change, `clarify-design-system-boundary` decide o destino do plugin `daisyui`, que fica sem uso.
