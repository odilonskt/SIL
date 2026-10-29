# Design

## Decisões, com recomendação

Cada decisão abaixo já está adotada nos requisitos e nas tarefas com a opção recomendada; o dono pode reverter uma
delas antes da execução e a tarefa correspondente muda de uma linha.

### D1. O que substitui cada aba

| Aba | Opção adotada (recomendada) | Alternativas descartadas |
|---|---|---|
| Dashboard | **Dado real**: `GET /analytics/stats` (campanhas ativas, links, cliques) e `GET /automation/pipeline-summary` (na fila, publicados, com falha). Carregando, erro com retry e zero visível. | Manter o mock com aviso "exemplo": continua enganando e não resolve #135. |
| Timeline | **Estado vazio honesto** ("o histórico de execuções ainda não está disponível"), sem chamada de API. É o que a #135 pede. A aba fica para a timeline real (#123) entrar sem mudar a navegação. | **Esconder a aba**: também cumpre a #135 e evita uma aba "vazia"; fica a critério do dono. Se ele preferir, a tarefa 4.1 vira "remover a aba Timeline e `campaign-timeline.tsx`" (3 abas viram 2). Motivo para manter: quem já conhece a aba não a vê sumir e voltar. |
| Criar | **A aba some** com `campaign-flow.tsx`. O assistente real (`AutomationWizard`) já abre pelo botão "Nova automação" da aba Campanhas, então o dashboard não precisa de segundo caminho. | Transformar a aba em botão que abre o assistente real (a #135 aceita): exigiria `Tabs` controlado ou estado no cliente em `page.tsx`, que hoje é um Server Component com `metadata`; custo sem ganho, já que o botão está a um clique. |

Sem endpoint novo: tudo o que a aba Dashboard mostra já existe. O que **não** tem API e por isso **não** aparece mais:

- "Taxa de Cliques": não há impressões nem alcance registrados; a conta cliques/links não é taxa de clique.
- Variações percentuais (`+15%`...): não há série histórica; a #135 manda removê-las.
- "Atualizado em tempo real": o componente não faz polling. Se a #142 introduzir revalidação, o rótulo volta com ela.
- Dica de "horários de pico (9h, 15h e 21h)": afirmação de desempenho sem fonte no sistema.
- Histórico de execuções e ações "Pausar" / "Publicar agora" por evento: dependem da #123 e de endpoints de ação por
  execução. **Limitação registrada**, não contornada. (Pausar/ativar campanha já existe na aba Campanhas.)

### D2. Dados do Dashboard direto da API, sem `useAnalytics`

O hook `hooks/useAnalytics.ts` dispara 3 requisições (`/analytics/stats`, `/clicks-by-marketplace`, `/top-products`) e
repete a cada 30 s; usá-lo aqui traria 2 chamadas que a aba não usa e mais um instanciador do polling que a #142 quer
reduzir. O componente faz `api.get` das duas rotas em paralelo (`Promise.allSettled`) e guarda o resultado de cada uma
em estado próprio: se só uma falha, a outra metade continua visível (cenário na spec). Quando a #142 chegar, esses
dois `GET` viram `useQuery` sem mudar a interface do componente.

### D3. Erro com "Tentar novamente" sem depender de outra change

A change `harden-screen-errors-and-a11y` cria um componente compartilhado de erro com retry. Para as duas changes
poderem rodar em qualquer ordem, esta usa `ui/alert` (`role="alert"`) e `ui/button` direto, em poucas linhas dentro de
`dynamic-dashboard.tsx`. Quem rodar depois troca por `LoadError`, se existir. Mensagem fixa, sem texto do servidor:
"Não foi possível carregar os números agora."

### D4. `<h1>` na página, `<h2>` no conteúdo das abas

`app/automations/page.tsx` é Server Component e fica assim: recebe `<h1>Automações</h1>` acima de `Tabs`. O cabeçalho
de `AutomationsPage` (que hoje é `<h1>Automações` e carrega a descrição "Configure a divulgação automática...") vira
`<h2>Campanhas`, igual ao rótulo da aba, e mantém a descrição e o botão "Nova automação". Assim há um só `<h1>` seja qual
for a aba ativa (Radix desmonta o conteúdo das abas inativas).

### D5. Cores e movimento

Só tokens semânticos de `globals.css`. Estados de falha usam `text-destructive`; ícones usam `bg-primary/10 text-primary`
ou `bg-muted text-muted-foreground`. Sem gradientes, sem `hover:-translate-y-1`/`scale`/`rotate-12`: o cartão deixa de
ser interativo (sem `cursor-pointer`, sem `onMouseEnter`). O visual final do dashboard pertence à
`redesign-site-shadcn-style`; aqui o objetivo é verdade e semântica, não aparência.

### D6. Código morto: só o que nenhuma outra change já remove

Auditoria listou seis arquivos sem importador. Estado verificado por `grep` em `packages/frontend/src`:

| Arquivo | Importador | Quem remove |
|---|---|---|
| `components/settings/social-connections.tsx` | nenhum (só citações em `docs/` do serviço de backend de mesmo nome) | **esta change** (tarefa 7) |
| `app/HeardPage.tsx` | nenhum | `rename-misplaced-frontend-components` (tarefa 3.1): **fora daqui** |
| `components/AuthActions.tsx` | nenhum | idem |
| `components/Avata/page.tsx` | só `AuthActions.tsx` | idem |
| `components/magicui/animated-theme-toggler.tsx` | nenhum | `clarify-design-system-boundary` (tarefa 2.2): **fora daqui** |
| `design-system/example-button.tsx` | nenhum | `clarify-design-system-boundary` (tarefa 2.1, apaga a pasta inteira): **fora daqui** |

Se o dono quiser limpar já e não esperar essas changes, é só uma tarefa de `git rm` por arquivo com o mesmo `grep` de
conferência; decidir isso é dele para evitar conflito de remoção dupla. `social-connections.tsx` usa `window.confirm`;
ao removê-lo, a lista de arquivos com `window.confirm` (achado separado, ver abaixo) cai de 8 para 7.

## Coordenação com changes abertas

- `rename-misplaced-frontend-components`: move `components/Header/page.tsx` para `components/layout/app-header.tsx` e
  troca o import nas 12 páginas, inclusive `app/automations/page.tsx`. Esta change edita o mesmo arquivo em outras
  linhas (abas e `<h1>`) e **não** toca a linha do import. Em qualquer ordem o conflito é de uma linha. O teste da página
  (tarefa 2.3) mocka o cabeçalho pelo caminho que existir no momento (`@/components/Header/page` ou
  `@/components/layout/app-header`).
- `redesign-site-shadcn-style` (tarefas 5.1/5.2 aplicam o visual e os estados vazio/erro/carregamento a `/automations`):
  esta change vem antes; entrega comportamento correto e semântica, e a redesign repagina. Se a redesign já tiver criado o
  componente de estado (tarefa 2.5 dela), usá-lo no lugar do `Alert` da D3.
- `split-large-frontend-components` (PR #246, ainda rascunho): mexe em `automation-wizard.tsx` e
  `connection-form-dialog.tsx`; esta change não toca nenhum dos cinco arquivos dela.
- Issue #142: dona da camada de dados (react-query), de `loading.tsx` e do polling. Fora daqui.
- Issue #151: i18n do app logado. Os textos novos desta change ficam em português fixo, como o resto de
  `components/automations/` (hoje só 16 dos 182 arquivos `.ts/.tsx` fora de testes usam `next-intl`); a extração
  fica com a #151.
- Issue #123: timeline real. Esta change deixa o ponto de entrada (a aba) e o estado vazio.

## O que NÃO está no escopo

- Endpoints novos e a timeline real (#123); histórico, gráficos ou série temporal.
- Migrar o dashboard para react-query, deduplicar requisições e polling (#142).
- Repaginar o dashboard, trocar tipografia ou espaçamento (redesign).
- Traduzir os textos para os 7 idiomas (#151).
- Os outros componentes mortos listados na D6 (outras changes).
- Remover as outras cores literais do app: só os três arquivos desta tela.
- Tornar as abas navegáveis por URL (`?tab=`): não pedido.
- Achados da auditoria que merecem issue própria e **não** entram aqui nem na change irmã de erros e a11y: ver a lista
  em `harden-screen-errors-and-a11y/design.md` (seção "Achados fora do escopo").

## Riscos

- Quem tinha o dashboard fictício como "demo" agora vê zeros se não tem dados: é o comportamento correto, e o estado
  de zero deve ser legível (cenário na spec).
- `GET /analytics/stats` conta cliques com `count` por usuário; para contas muito grandes pode ser lento. Fora do
  escopo; qualquer otimização é do backend.
- Remover uma aba muda o `grid-cols-4` de `TabsList` para 3; conferir a 360 px que as 3 abas cabem sem estourar.
