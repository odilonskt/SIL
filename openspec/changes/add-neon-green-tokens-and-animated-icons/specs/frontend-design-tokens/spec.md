## ADDED Requirements

### Requirement: Verde neon como cor de destaque em claro e escuro
O frontend SHALL definir em `packages/frontend/src/app/globals.css` os tokens `--primary`, `--accent`, `--ring`, `--sidebar-primary` e `--sidebar-ring` com matiz verde neon em `:root` e em `.dark`, e SHALL usar `--primary-foreground` escuro sobre o neon. Os componentes SHALL consumir os tokens semânticos, sem hex/oklch literais.

#### Scenario: Botão primário no tema claro
- **Dado** o tema claro ativo
- **Quando** um `Button` variante padrão é renderizado
- **Então** o fundo vem de `--primary` (verde neon), o texto de `--primary-foreground` (escuro) e a razão de contraste entre ambos é de pelo menos 4,5:1

#### Scenario: Botão primário no tema escuro
- **Dado** a classe `dark` no `html`
- **Quando** um `Button` variante padrão é renderizado
- **Então** a razão de contraste entre `--primary` e `--primary-foreground` é de pelo menos 4,5:1

#### Scenario: Anel de foco visível
- **Dado** qualquer tema
- **Quando** um controle recebe foco por teclado
- **Então** o anel `--ring` tem contraste de pelo menos 3:1 contra `--background`, `--card` e `--muted`

#### Scenario: Texto de destaque sobre o fundo
- **Dado** texto ou link que use `text-primary` sobre `--background`
- **Quando** o tema for claro ou escuro
- **Então** o contraste é de pelo menos 4,5:1, ou o componente usa `--foreground` com o neon apenas como fundo/borda

### Requirement: Raio e espaçamento vêm de tokens
Os componentes tocados por esta change SHALL usar a escala `--radius` (`rounded-sm` a `rounded-4xl`) e os tokens `--spacing-gutter`, `--spacing-card` e `--spacing-section` (`px-gutter`, `p-card`, `py-section`), sem valores arbitrários de raio ou espaçamento (ex.: `rounded-[13px]`, `p-[22px]`).

#### Scenario: Nenhum valor arbitrário nos arquivos alterados
- **Dado** os arquivos de `components/ui/` alterados por esta change
- **Quando** se busca por `rounded-\[` e `(p|px|py|gap)-\[` neles
- **Então** não há ocorrências

#### Scenario: Espaçamento responsivo preservado
- **Dado** a viewport de 360px e depois a de 1280px
- **Quando** uma seção usa `py-section`
- **Então** o espaçamento vertical é 4rem em 360px e 6rem em 1280px

### Requirement: Ícones animados via lucide-react e motion
O frontend SHALL oferecer `AnimatedIcon` em `components/ui/animated-icon.tsx`, que envolve um ícone de `lucide-react` com micro-animação via `motion`, SHALL respeitar `prefers-reduced-motion` e SHALL NOT depender do pacote `lucide-animated`.

#### Scenario: Movimento normal
- **Dado** `prefers-reduced-motion: no-preference`
- **Quando** `AnimatedIcon` é renderizado com um ícone e o ponteiro ou o foco passa sobre ele
- **Então** o ícone aplica a animação definida (escala ou rotação leve)

#### Scenario: Movimento reduzido
- **Dado** `prefers-reduced-motion: reduce`
- **Quando** `AnimatedIcon` é renderizado
- **Então** o ícone é exibido sem nenhuma animação

#### Scenario: Ícone decorativo é ignorado por leitor de tela
- **Dado** `AnimatedIcon` sem a prop de rótulo
- **Quando** renderizado
- **Então** o `svg` tem `aria-hidden="true"`; com rótulo, tem `role="img"` e `aria-label`

#### Scenario: Sem dependência nova
- **Dado** o `packages/frontend/package.json`
- **Quando** a change é concluída
- **Então** `lucide-animated` não consta nas dependências e `yarn.lock` não é alterado

### Requirement: Marca SIL preservada
A fase SHALL manter `components/brand/brand-logo.tsx` como logo e SHALL NOT introduzir a Guardian.

#### Scenario: Logo inalterado
- **Dado** o diff da change
- **Quando** se listam os arquivos alterados
- **Então** `components/brand/*` não aparece e `brand-logo.test.tsx` continua passando
