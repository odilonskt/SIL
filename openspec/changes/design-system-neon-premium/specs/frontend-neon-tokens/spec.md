## ADDED Requirements

### Requirement: Cor neon única e decidida
`packages/frontend/src/app/globals.css` SHALL ser a única fonte da cor neon. `--primary` e `--accent` SHALL ter o mesmo
valor em `:root` e em `.dark`: `#00FF88` (`oklch(0.876 0.228 152.5)`), ou `#39FF14` se o humano escolher assim (`design.md`
D1). `--primary-foreground` SHALL ser escuro (≈ `#0A0A0A`) nos dois temas. Nenhum `.tsx` SHALL conter hex, `oklch(`
literal nem cor Tailwind com número.

#### Scenario: Preenchimento neon legível
- **WHEN** `yarn --cwd packages/frontend test globals-contrast` lê `--primary` e `--primary-foreground` de `:root` e de `.dark`
- **THEN** a razão de contraste é ≥ 4,5:1 nos dois temas

#### Scenario: Valor neon único
- **WHEN** se executa `rg -n "aaff1b|#16FF4C|#00FF88|#39FF14" packages/frontend/src --glob "*.tsx"`
- **THEN** a saída é vazia (a cor aparece só em `globals.css`)

### Requirement: Neon nunca é texto no tema claro
No tema claro, texto, link ou ícone de destaque SHALL usar `--primary-strong`, com contraste ≥ 4,5:1 sobre `--background` e
`--muted`. O neon SHALL aparecer só como fundo, borda ou glow. No escuro, `text-primary` sobre `--background` e `--card`
SHALL ter ≥ 4,5:1.

#### Scenario: Destaque em texto no claro
- **WHEN** o teste de contraste lê `--primary-strong` contra `--background` e `--muted` de `:root`
- **THEN** as duas razões são ≥ 4,5:1

#### Scenario: Neon como texto no escuro
- **WHEN** o teste lê `--primary` contra `--background` e `--card` de `.dark`
- **THEN** as duas razões são ≥ 4,5:1

### Requirement: Texto principal do tema escuro
`.dark` SHALL definir `--foreground` e `--card-foreground` como `#E2E8F0` (≈ `oklch(0.929 0.013 255.5)`), ≥ 4,5:1 sobre
`--background`, `--card` e `--muted`. `--muted-foreground` SHALL continuar ≥ 4,5:1 sobre esses mesmos fundos.

#### Scenario: Texto do escuro
- **WHEN** o teste de contraste lê `--foreground` e `--muted-foreground` de `.dark` contra `--background`, `--card` e `--muted`
- **THEN** todas as razões são ≥ 4,5:1

### Requirement: Sombras e tipografia como tokens
`globals.css` SHALL definir `--shadow-card` e `--shadow-raised` (expostos como utilitários) e manter `glow-primary`
desligado em `forced-colors`. `--font-mono` SHALL usar a pilha monoespaçada do sistema, sem fonte web nova. Componentes
tocados por esta change SHALL usar apenas esses tokens, sem `shadow-[` nem `font-[`.

#### Scenario: Fonte mono sem variável indefinida
- **WHEN** se executa `rg -n "font-geist-mono" packages/frontend/src`
- **THEN** a saída é vazia, e `layout.tsx` continua carregando só Inter via `next/font`

#### Scenario: Sem sombra arbitrária
- **WHEN** se executa `rg -n "shadow-\[" packages/frontend/src/components packages/frontend/src/app --glob "!*.test.*"`
- **THEN** a saída é vazia

### Requirement: Estado não depende só da cor
Como neon e `--success` têm matiz próxima, todo indicador de estado (sucesso, aviso, erro, operacional) SHALL combinar cor
com ícone e texto.

#### Scenario: Serviço operacional
- **WHEN** `/status` mostra um serviço `up`
- **THEN** o item tem ícone e o texto "Operacional" (ou a tradução), além da cor `success`
