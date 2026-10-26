# Design

## Context

Ver `proposal.md` (Why). Estado atual relevante, observado no código:

- `components.json` já declara shadcn (`new-york`, `neutral`, variáveis CSS, ícones `lucide`). `globals.css` tem os
  tokens semânticos (`--primary`, `--muted-foreground`, `--ring` etc.), `--radius: 0.75rem` e os tokens de respiro da
  change `refine-frontend-layout-a11y` (`--spacing-gutter`, `--spacing-card`, `--spacing-section`).
- `ui/button.tsx` usa `rounded-full`, `transition-all duration-300` e `active:scale-[0.97]`; `ui/card.tsx` usa
  `rounded-2xl`. O shadcn atual usa raio médio (`rounded-md`) no botão e `rounded-xl` no cartão, sem escala no clique.
- A marca é o `JellyfishIcon` (SVG inline) dentro de um círculo `bg-primary`, importado em 7 arquivos:
  `site-header`, `site-footer`, `integration-flow-diagram`, `Header/page`, `app-sidebar`, `section-sidebar` e o próprio
  componente. Há SVGs antigos em `public/logos/feedback-pro-ant-*.svg` sem uso aparente e **nenhum** favicon/`icon` em
  `src/app/`. `layout.tsx` define `title` e `description` fixos.
- A Landing tem texto traduzido em 7 idiomas, mas `es`, `zh`, `ja`, `ko` e `ar` não têm 79 chaves da Landing (follow-up
  da change anterior). Login, Cadastro e `DashboardShell` têm texto fixo em português.
- `refine-frontend-layout-a11y` está com 21 de 22 tarefas feitas e **não arquivada**; suas specs
  (`frontend-layout-rhythm`, `frontend-accessible-structure`) ainda não estão em `openspec/specs/`.
- Referência externa: ui.shadcn.com. Usamos como referência de estilo (proporções, tipografia, densidade, estrutura
  de seção), não como fonte de código, texto ou imagem.

## Goals / Non-Goals

**Goals:**
- Mudar o visual pelos tokens e pelos componentes `ui/`, para as telas herdarem o resultado sem edição individual.
- Uma só fonte da logo, trocável por arquivo.
- Verificação repetível por área (testes de componente + auditoria em navegador do roteiro de `docs/FRONTEND_UI.md`).

**Non-Goals:**
- Novo tema de cores (o projeto continua neutro) ou nova fonte, salvo a decisão 3.
- Reescrever copy, fluxos ou rotas.
- Substituir `fumadocs-ui` na seção `/docs`: só alinhar os tokens `--color-fd-*` ao tema.

## Decisions

### 1. Estilizar pela base (tokens + `ui/`), não tela a tela
Ajustar `--radius`, tamanhos de texto e variantes de `button`, `input`, `card`, `badge`, `tabs`, `dialog`, `select`,
`accordion`, `alert`, `sheet` e `skeleton`, depois varrer as telas só para remover estilos avulsos que brigam com a base
(`rounded-full` em botões, `text-[13px]`, `py-[…]`).
*Alternativa:* reescrever cada tela com o markup do shadcn. Descartada: muito mais código, mais regressão, e as telas
voltariam a divergir.

### 2. Reaproveitar o shadcn instalado
Para componentes que faltam (`table`, `skeleton` de lista, `empty`/estado vazio, `pagination`, `textarea`, `switch`),
gerar com a CLI do shadcn (`components.json` já existe) e adaptar aos tokens. Revisar o diff gerado antes de aceitar
(a CLI pode sobrescrever arquivos customizados, como `sidebar.tsx` e `form.tsx`).
*Alternativa:* escrever à mão. Descartada: reinventa o que já existe.

### 3. Tipografia: manter Inter, subir escala
Corpo 16 px, auxiliar 14 px, entrelinha 1,5–1,75, títulos com `tracking-tight` e `text-balance`. Inter já está carregada
com `next/font` e cobre latim; não adiciona dependência nem peso de rede. O shadcn usa Geist; trocar custa fonte nova
e não melhora a leitura de forma mensurável.
*Alternativa:* Geist. Adiada: reavaliar só se a pessoa responsável pedir idêntico ao shadcn.

### 4. Logo: `BrandLogo` como único ponto de uso
Criar `components/brand/brand-logo.tsx` com variantes `icon` e `horizontal` e troca de tema por CSS (`dark:hidden` /
`hidden dark:block`) com duas imagens, ou uma imagem única com `currentColor` se o SVG enviado permitir. Usa `next/image`
com `priority` só no cabeçalho. Os sete usos do `JellyfishIcon` passam a importar `BrandLogo`; o ícone antigo e os
`feedback-pro-ant-*.svg` são removidos depois de confirmar com `graphify`/`grep` que não há outro uso.
Favicon e ícone de app: `src/app/icon.svg` (ou `.png`) e `src/app/apple-icon.png`, convenção do App Router, sem tags
manuais. Nome da marca vem de `Nav.brand` (já existe); `metadata` do `layout.tsx` passa a usar o mesmo nome.
*Alternativa:* só trocar o conteúdo do `JellyfishIcon`. Descartada: não resolve as duas variantes de tema nem o
favicon e mantém a marca como ícone de código.

### 5. Validação do arquivo da logo
SVG é XML executável: conferir ausência de `<script>`, `on*=` e `<foreignObject>` antes de commitar (verificação
manual com `grep` na tarefa de marca; o arquivo é versionado, não vem de upload de usuário, então não há endpoint novo).

### 6. Ordem das fases e conflito com a change em andamento
Fase 0 depende de `refine-frontend-layout-a11y` arquivada (ou rebaseada), porque as duas mexem em `globals.css`,
`ui/*`, `site-header` e formulários. Fases seguintes: base → marca → Landing/auth/shell → dashboard e módulos →
conteúdo (blog, docs, ajuda, termos) → admin/staff. Cada fase termina com auditoria e commit próprio.

## Risks / Trade-offs

- [Mudar `ui/*` altera todo o app de uma vez] → Fase de base com amostra visual de 6 telas (Landing, Login,
  dashboard, produtos, settings, blog) nos dois temas e em RTL antes de seguir; commits por componente permitem reverter.
- [Conflito com a change anterior em andamento] → Não iniciar a implementação antes de arquivá-la (ver decisão 6).
- [A CLI do shadcn sobrescreve componentes customizados] → Rodar com revisão de diff; nunca `--overwrite` em
  `sidebar.tsx`, `form.tsx`, `button.tsx` sem comparar.
- [Escopo "site inteiro" é grande] → Fases independentes; se o prazo apertar, as fases 4 a 6 viram changes próprias
  sem invalidar as specs.
- [Logo ainda não existe] → A fase de marca é a única bloqueada; as demais seguem. Enquanto isso o `BrandLogo` pode
  apontar para o ícone atual para o resto do trabalho não parar.
- [Idiomas com chaves faltando aparecem com erro] → Texto novo entra nos 7 arquivos; completar as 79 chaves é change à
  parte, mas esta change não pode piorar o número.
- [Copiar o visual do shadcn pode se confundir com copiar o site] → Só tokens e proporções; sem textos, ilustrações,
  logo ou código do site deles.

## Migration Plan

1. Arquivar `refine-frontend-layout-a11y` e atualizar a branch.
2. Implementar por fase em branch própria, um commit por componente ou área.
3. Após cada fase: `yarn --cwd packages/frontend type-check`, `test`, `lint:check` e o roteiro de auditoria
   (`docs/FRONTEND_UI.md`) nas telas da fase.
4. Reversão: reverter o commit da fase; não há dados, API nem migração envolvidos.

## Open Questions

- O arquivo da logo traz versão para fundo escuro, ou o símbolo é de uma cor só (usa `currentColor`)? Define se são
  uma ou duas imagens na decisão 4; não muda specs nem tarefas.
