# Proposal

## Why

Três das quatro abas de `/automations` mostram coisas que não existem, e quem usa não tem como perceber (issue #135):

- **Dashboard** (`components/automations/dynamic-dashboard.tsx`) exibe `mockMetrics` (linhas 34-74): "5" campanhas
  ativas, "1,248" links, "8,392" cliques, "3.2%" de taxa de cliques e variações de "+2", "+15%", "+23%", "+0.5%". Os
  valores entram por `useEffect` + `setMetrics(mockMetrics)` (linha 83) sob o rótulo "Atualizado em tempo real" (linha
  102). Quatro "Ações rápidas" são `<button>` sem `onClick` (linhas 219-232), o botão "Visualizar" dos cartões também não
  faz nada (159-166) e o cartão inteiro tem `cursor-pointer` sem ação (115). Ainda há uma "Dica" com horários de pico
  (9h, 15h e 21h) que nenhum dado do sistema sustenta (240-255).
- **Timeline** (`campaign-timeline.tsx`) lista `mockEvents` (30-67: "Campanha de Black Friday", "Produtos em Alta",
  "Erro ao conectar Discord"...), carregados na linha 134, com botões "Pausar" e "Publicar agora" (235-246) sem `onClick`.
- **Criar** (`campaign-flow.tsx`) é um passo a passo só de `useState`: o texto "Conteúdo específico da etapa será
  carregado aqui dinamicamente." está na linha 267-269 e o botão "Criar Campanha" (290-302) só marca a etapa como
  concluída, sem chamar API. O assistente real já existe (`automation-wizard.tsx`, aberto por "Nova automação" na aba
  Campanhas).

Quem sente: o usuário que decide pelo painel (números inventados), e o dono, porque o repo proíbe exibir dado fabricado
como se fosse real. Além disso, `app/automations/page.tsx` não tem `<h1>`: a aba padrão (Dashboard) só tem `<h2>` e o
único `<h1>` ("Automações") vive dentro da aba Campanhas (`automations-page.tsx:163`). Os três arquivos usam cores
literais da paleta do Tailwind (a auditoria contou 19 + 13 + 10 usos; uma busca por ocorrência de classe, com a regex da
tarefa 1.1, dá 32, 12 e 17), contra a regra do `packages/frontend/CLAUDE.md` de usar os tokens semânticos.

Dados reais que a API já entrega e que não estão em uso nesta tela (confirmado no backend):

- `GET /analytics/stats` (`analytics.service.ts:90-114`): `totalLinks`, `totalClicks`, `totalCampaigns`,
  `activeCampaigns`, filtrados por `userId`.
- `GET /automation/pipeline-summary` (`automation-pipeline.service.ts`): `scheduled` (campanhas ativas), `queued` (posts
  `SCHEDULED`), `published` (`SENT`), `failed` (`FAILED`). Já é usado em `dashboard/automation-pipeline-diagram.tsx:70`.

Não existe endpoint de histórico de execuções do usuário (o único log, `/automation/posts/admin/logs`, é de admin):
a timeline real depende da issue #123 (`[backend] workflow: API de histórico de execuções por workflow e por canal`).

Há também um componente morto: `components/settings/social-connections.tsx` (291 linhas) nunca é montado.

## What Changes

- **Aba Dashboard**: passa a mostrar só valores devolvidos por `GET /analytics/stats` e `GET /automation/pipeline-summary`,
  com carregamento (esqueleto), erro com "Tentar novamente" e valor `0` quando a API responde zero. Somem os números
  fixos, as variações percentuais (não há série histórica), a "Taxa de Cliques" (não há dado de impressão), o rótulo
  "Atualizado em tempo real" (não há atualização automática), a "Dica" de horários de pico, o botão "Visualizar" e o
  efeito de cartão clicável. "Ações rápidas" vira dois links reais (`/affiliate-links` e `/reports`).
- **Aba Timeline**: deixa de listar eventos fictícios; mostra um estado vazio honesto dizendo que o histórico de
  execuções ainda não está disponível. Sem chamada de API, sem botões sem ação.
- **Aba Criar**: removida junto com `campaign-flow.tsx`. O único fluxo de criação é o assistente real ("Nova automação",
  aba Campanhas). A lista de abas passa de 4 para 3.
- **Estrutura de títulos**: `app/automations/page.tsx` ganha o único `<h1>` "Automações" acima das abas; o cabeçalho de
  `automations-page.tsx` vira `<h2>` "Campanhas".
- **Cores**: os arquivos reescritos usam só tokens semânticos (`bg-muted`, `text-muted-foreground`, `text-destructive`,
  `bg-primary/10`...), sem classes como `bg-blue-500` ou `text-green-600`.
- **Código morto**: `components/settings/social-connections.tsx` é removido depois de reconferir que nada o importa
  (nome, caminho, import dinâmico e testes).
- **Fora de escopo** (detalhes em `design.md`): endpoint ou timeline real (#123), camada de dados com react-query,
  polling e dedupe (#142), visual novo do dashboard (redesign), i18n (#151) e os componentes mortos que outras changes já
  removem: `Avata/page.tsx`, `AuthActions.tsx`, `app/HeardPage.tsx` (`rename-misplaced-frontend-components`) e
  `magicui/animated-theme-toggler.tsx` e `design-system/example-button.tsx` (`clarify-design-system-boundary`).

## Capabilities

### New Capabilities
- `automations-real-data-tabs`: as abas de `/automations` mostram só dado vindo da API ou estado vazio/erro honesto, sem
  controles sem ação, com um único `<h1>` e cores semânticas.
- `frontend-unused-component-removal`: componente do frontend sem nenhum importador é removido depois de conferido por
  busca de nome e de caminho (neste lote: `settings/social-connections.tsx`).

### Modified Capabilities
(nenhuma: `openspec/specs/` não tem capability de automações nem de código morto do frontend)

## Impact

- Arquivos reescritos: `packages/frontend/src/components/automations/dynamic-dashboard.tsx` e `campaign-timeline.tsx`.
- Arquivos editados: `packages/frontend/src/app/automations/page.tsx` (abas, `<h1>`) e
  `components/automations/automations-page.tsx` (só o título `h1` -> `h2`).
- Arquivos removidos: `components/automations/campaign-flow.tsx` e `components/settings/social-connections.tsx`.
- Novos testes colocados ao lado: `dynamic-dashboard.test.tsx`, `campaign-timeline.test.tsx` e `app/automations/page.test.tsx`.
- Sem backend, banco, variável de ambiente, dependência nova nem mudança em `messages/`. Sem **BREAKING** de API; a
  aba "Criar" some da interface (não há link para ela em outro lugar: busca por `value="create"` só acha a própria página).
- Sobreposição com changes abertas: ver `design.md` ("Coordenação").
- Issue relacionada: #135 (esta change a cumpre; a criação/edição de issues não faz parte desta entrega).
