## 1. Testes primeiro (frontend)
- [x] 1.1 Criar `components/ui/animated-icon.test.tsx`: reduced-motion (sem animação), movimento normal, `aria-hidden` sem rótulo, `role="img"` com rótulo. Verificar com `yarn --cwd packages/frontend test animated-icon`
- [x] 1.2 Criar teste de contraste dos pares `--primary`/`--primary-foreground` e `--ring`/`--background` em claro e escuro, lendo `globals.css` (4,5:1 e 3:1). Verificar com `yarn --cwd packages/frontend test globals-contrast`

## 2. Tokens (frontend)
- [x] 2.1 Definir verde neon em `--primary`, `--accent`, `--ring`, `--sidebar-primary`, `--sidebar-ring` em `:root` e `.dark` de `globals.css`, foreground escuro sobre neon; comentar a razão de contraste medida. Verificar com `yarn --cwd packages/frontend test globals-contrast`
- [x] 2.2 Revisar usos de `text-primary` sobre fundo claro e trocar por `text-foreground` (neon só em fundo/borda) onde o contraste falhar. Verificar com `yarn --cwd packages/frontend test`

## 3. Ícones animados (frontend)
- [x] 3.1 Implementar `AnimatedIcon` com `lucide-react` + `motion` + `useMotionPreferences()`; nenhuma dependência nova. Verificar com `yarn --cwd packages/frontend test animated-icon`
- [x] 3.2 Confirmar `lucide-animated` ausente de `package.json`. Verificar com `yarn --cwd packages/frontend type-check`

## 4. Raio e espaçamento (frontend)
- [x] 4.1 Substituir valores arbitrários de raio/espaçamento por tokens nos arquivos de `components/ui/` alterados. Verificar com `yarn --cwd packages/frontend test` e `rg "rounded-\[|(p|px|py|gap)-\[" packages/frontend/src/components/ui` sem resultados nos arquivos alterados

## 5. Verificação final (frontend)
- [x] 5.1 Verificar com `yarn --cwd packages/frontend type-check`
- [x] 5.2 Verificar com `yarn --cwd packages/frontend test` (inclui paridade de i18n)
- [ ] 5.3 Verificar com `yarn --cwd packages/frontend lint` (o frontend só tem `eslint .`, sem `--fix`; nunca `yarn lint` do backend)
- [ ] 5.4 Conferir em 360/768/1280px, claro/escuro, com e sem reduced-motion, sem erro de hidratação no console. Verificar com `yarn dev:frontend` e axe-core sem violações
