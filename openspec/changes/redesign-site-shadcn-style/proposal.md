# Proposal

## Why

O site funciona, mas a leitura é cansativa e o visual é inconsistente: botões em formato de pílula (`rounded-full`) ao
lado de cartões e campos com raios diferentes, texto secundário pequeno (`text-[13px]` no cabeçalho), larguras de linha
e hierarquia de títulos decididas tela a tela, e uma marca (ícone de água-viva dentro de um círculo, repetido em
cabeçalho, rodapé, barras laterais e diagrama) que não é um arquivo de logo trocável: o `JellyfishIcon` é importado em
sete lugares e não existe favicon nem `icon` no `app/`. O pedido é deixar o site mais fácil de ler e de usar, com a
linguagem visual do ui.shadcn.com (neutra, tipografia clara, bordas finas, muito espaço) e trocar a logo.

O projeto já usa shadcn (`components.json`, estilo `new-york`, tokens semânticos em `globals.css`), então o caminho
mais curto é aproximar os componentes `ui/` do padrão atual do shadcn e fazer as telas consumi-los, em vez de
reestilizar tela por tela. A change `refine-frontend-layout-a11y` (em revisão, 21 de 22 tarefas) já entregou
espaçamento, foco, contraste e estrutura acessível para Landing, Login, Cadastro e shell do dashboard; esta change se
apoia nela e estende o resultado ao site inteiro.

## What Changes

Entrega em fases, da fundação para as telas, para cada fase poder ser revisada e revertida sozinha.

- **Sistema visual inspirado no shadcn**: ajustar tokens (`--radius`, neutros, tipografia, escala de tamanhos e
  entrelinha) e os componentes `ui/` (`button`, `input`, `card`, `badge`, `tabs`, `dialog`, `select`, `accordion` etc.)
  para o aspecto do shadcn atual: raio moderado em vez de pílula, borda de 1 px, sombras discretas, sem animação de
  escala exagerada no clique. Só reproduzimos a linguagem de design (espaçamento, tipografia, estrutura de
  componentes); não copiamos marca, textos, imagens nem código proprietário do site shadcn.
- **Legibilidade**: corpo de texto a partir de 16 px, texto auxiliar a partir de 14 px, entrelinha e largura de linha
  confortáveis, hierarquia de títulos previsível, contraste mantido nos dois temas e em RTL (herda as regras da change
  anterior, sem enfraquecê-las).
- **UX de navegação e páginas**: cabeçalho, rodapé e navegação lateral com a mesma estrutura em todas as áreas;
  estados de carregamento, vazio e erro consistentes (skeleton, `Alert`, mensagem de vazio com ação); formulários e
  tabelas com o mesmo padrão. A Landing segue a organização das páginas do shadcn: herói enxuto, seções com título e
  descrição curtos, blocos de código/exemplo quando fizer sentido.
- **Troca da logo**: o arquivo enviado pela pessoa responsável vira a fonte única da marca, usado por um componente
  `BrandLogo` (variantes ícone e horizontal, claro e escuro) que substitui o uso direto do `JellyfishIcon`; favicon e
  ícones de aplicativo gerados a partir dela; `metadata` do `layout.tsx` atualizado. As logos antigas
  `public/logos/feedback-pro-ant-*.svg` deixam de ser usadas.
- **Abrangência**: Landing, Login, Cadastro, dashboard, produtos, links de afiliado, campanhas e automações, relatórios,
  configurações, perfil, notificações, blog, docs, ajuda, termos/privacidade e as áreas admin e staff.

Sem **BREAKING** para API, banco ou rotas. Mudanças de classes em `ui/` afetam visualmente todo o app; por isso a
migração é por fase e com auditoria visual por área.

## Capabilities

### New Capabilities
- `site-visual-system`: linguagem visual única do site (tokens, tipografia, raio, bordas, estados de interação,
  legibilidade e estados de carregamento/vazio/erro) aplicada pelos componentes `ui/` e por todas as áreas.
- `site-brand-identity`: a marca (logo) vem de um único ponto de uso, funciona nos dois temas, tem nome acessível e
  alimenta favicon e `metadata`.

### Modified Capabilities
<!-- Nenhuma. `frontend-accessible-motion` não muda: seus requisitos de teclado, contraste e movimento reduzido
     continuam valendo e são reaproveitados por referência. Os requisitos de `refine-frontend-layout-a11y` (ainda não
     arquivada, portanto fora de openspec/specs/) não são reescritos aqui. -->

## Impact

- **Frontend** (`packages/frontend`): `src/app/globals.css`, `src/app/layout.tsx` (metadata, ícones),
  `src/components/ui/*`, `src/components/icons/jellyfish-icon.tsx` (removido ou substituído por `brand-logo`), cabeçalho,
  rodapé e seções de `components/home/`, `components/auth/`, `components/layout/` (barras laterais e shell),
  `components/Header/`, páginas em `src/app/**`, `public/logos/` e arquivos de ícone do App Router (`app/icon`,
  `app/apple-icon`), `docs/FRONTEND_UI.md`.
- **i18n:** textos novos ou alterados entram nos 7 arquivos de `messages/` (hoje `es`, `zh`, `ja`, `ko` e `ar` já têm
  chaves da Landing faltando; ver o follow-up da change anterior).
- **Dependências:** nenhuma obrigatória; fontes só se a decisão de tipografia (design.md) mudar de Inter.
- **Backend, API e banco:** nenhum impacto.
- **Riscos:** a change `refine-frontend-layout-a11y` ainda está aberta e mexe nos mesmos arquivos; a implementação
  desta só começa depois que ela for arquivada ou com os arquivos rebaseados. A change `update-branding-favicon` está
  vazia e é substituída pela capability `site-brand-identity`.
- **Pendência de entrada:** o arquivo da nova logo ainda não foi enviado; a fase de marca fica bloqueada até ele
  existir em `packages/frontend/public/logos/` (formato SVG de preferência, versão para fundo claro e escuro).
- **Fora de escopo:** renomear a marca (o nome "FeedBack Pro" permanece, a menos que o arquivo da logo venha com outro
  nome), mudar fluxos (por exemplo transformar o Cadastro em 3 passos), conteúdo e copy dos textos além do necessário
  para a legibilidade, e qualquer mudança de backend.
