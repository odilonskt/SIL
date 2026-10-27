# Tasks

Rodar yarn e jest no Windows (ver `docs/DEVELOPMENT.md`); do WSL:
`cmd.exe /c "cd /d C:\Users\User\Desktop\projeto-feedback-prod && yarn --cwd packages/frontend <script>"`. Executor de
todos os grupos: `frontend`. Base: branch limpa a partir de `origin/chore/organize-monorepo` (ver o proposal), não de
`main`; esperar conflitos em `globals.css` e `package.json` apenas no grupo 4. Antes de começar, o dono responde às
perguntas abertas de `design.md`; as respostas valem para os grupos 1 a 3 (pergunta 1 e 2) e 4 (pergunta 3).

## 1. Confirmar o que é usado

- [ ] 1.1 Rodar a linha de base e confirmar que o `design-system/` e os exemplos não têm importadores. Verificar com `grep -rnE "@/design-system|design-system/|example-button|ExampleButton|ExampleCard" packages/frontend/src --include=*.ts --include=*.tsx` (só aparecem arquivos da própria pasta `design-system/`), `grep -rn "animated-theme-toggler" packages/frontend/src` (só o próprio arquivo) e `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend test && yarn --cwd packages/frontend build` com saída 0
- [ ] 1.2 Confirmar que `ui/` e `magicui/` não importam outras pastas de componentes. Verificar com `grep -rnE "@/components/" packages/frontend/src/components/ui packages/frontend/src/components/magicui | grep -vE "@/components/(ui|magicui)/"` sem saída

## 2. Remover o que é só exemplo

- [ ] 2.1 Se a resposta à pergunta 1 for "descartar", `git rm -r packages/frontend/src/design-system`; se for "adotar a marca", primeiro mover as cores para `:root`/`.dark` de `globals.css` (em `oklch`, com contraste ≥ 4,5:1 texto e ≥ 3:1 foco medido como na `refine-frontend-layout-a11y`) e só então remover a pasta. Verificar com `ls packages/frontend/src/design-system` (inexistente) e `grep -rnE "aaff1b|7fb800" packages/frontend/src` sem saída
- [ ] 2.2 `git rm packages/frontend/src/components/magicui/animated-theme-toggler.tsx`. Verificar com `grep -rn "animated-theme-toggler" packages/frontend/src` sem saída
- [ ] 2.3 Se a resposta à pergunta 2 for "apagar", remover `aspect-ratio.tsx`, `button-group.tsx`, `command.tsx` e `chart.tsx` de `components/ui/` (conferir antes se a dependência `cmdk` e outras ficam sem uso e anotar sem removê-las). Verificar com `grep -rnE "ui/(aspect-ratio|button-group|command|chart)\"" packages/frontend/src` sem saída e `yarn --cwd packages/frontend type-check` com saída 0 (se a resposta for "manter", registrar "mantidos" na descrição do PR)

## 3. Escrever a fronteira

- [ ] 3.1 Atualizar a seção Layout de `packages/frontend/CLAUDE.md`: `globals.css` é a fonte dos tokens (sem tokens em TS/JSON), papel de `ui/` (primitivos, convenções em `ui/README.md`), `magicui/` (decorativos e animados) e das pastas de domínio, e a direção de dependência (`ui/` e `magicui/` não importam outras pastas de componentes). Verificar com `grep -nE "globals.css|magicui|ui/README" packages/frontend/CLAUDE.md` mostrando as três menções
- [ ] 3.2 Rodar a suíte. Verificar com `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend test && yarn --cwd packages/frontend lint && yarn --cwd packages/frontend build` (saída 0)

## 4. Plugin daisyUI (só se a resposta à pergunta 3 for "sim", e depois de `rename-misplaced-frontend-components`)

- [ ] 4.1 Capturar capturas de tela de linha de base dos dois temas em `/`, `/login`, `/dashboard` e `/products` (`playwright-cli`). Verificar com os oito arquivos de imagem salvos fora do repositório
- [ ] 4.2 Confirmar que nenhuma classe do daisyUI sobrou: `grep -rnE "\b(btn|btn-[a-z]+|navbar|dropdown-content|input-bordered|bg-base-[0-9]+)\b" packages/frontend/src --include=*.tsx` sem resultado relevante (conferir manualmente falsos positivos como `group/menu-item` em `ui/sidebar.tsx`)
- [ ] 4.3 Remover `@plugin "daisyui";` de `app/globals.css` e `daisyui` de `packages/frontend/package.json`, e atualizar `yarn.lock` com `yarn install` na raiz. Verificar com `grep -rn "daisyui" packages/frontend/src packages/frontend/package.json yarn.lock` sem saída e `yarn --cwd packages/frontend build` com saída 0
- [ ] 4.4 Repetir as capturas da 4.1 e comparar. Verificar com as oito capturas sem diferença visível de cor de fundo, texto, bordas ou rolagem (diferenças encontradas voltam a `design.md` e bloqueiam o PR)

## 5. Registro de conflitos

- [ ] 5.1 Rebasear na branch base mais recente e listar no PR os arquivos conflitantes com as alterações locais do dono e a resolução. Verificar com `git diff --name-status origin/chore/organize-monorepo...HEAD` mostrando só as remoções, `packages/frontend/CLAUDE.md` e, se o grupo 4 rodou, `globals.css`, `package.json` e `yarn.lock`

## Workflow follow-up

- `qa` abre `/`, `/login`, `/dashboard`, `/products` e `/docs` nos dois temas e confirma que nada mudou visualmente.
- Análise do `devops`: se o grupo 4 rodou, conferir que `yarn install --frozen-lockfile` e o `build` do CI (`frontend.yml`) continuam passando. Depois da revisão, arquivar a change.
