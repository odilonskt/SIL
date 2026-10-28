# Tasks

Rodar `yarn` e `jest` com Node no Windows (PowerShell; `node_modules` é instalado por ele, ver `docs/DEVELOPMENT.md`). A
partir da raiz do repositório: `yarn --cwd packages/frontend <script>`. No frontend `yarn lint` não corrige arquivos.
Executor de todos os grupos: `frontend`. Testes sempre antes do código que cobrem. Sem dependência nova (`yarn.lock` é
bloqueado). Textos novos em português fixo (ver `design.md`, coordenação com a #151). Issue relacionada: #135.

## 1. Linha de base e fatos

- [x] 1.1 Anotar a linha de base: `type-check`, `test` e `build` do frontend, com o total de testes. Verificar com `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend test && yarn --cwd packages/frontend build` (saída 0; o total é a referência da tarefa 8.1) e conferir os fatos do proposal com `grep -n "mockMetrics\|mockEvents\|Conteúdo específico" packages/frontend/src/components/automations/*.tsx`
- [x] 1.2 Reconferir que os dois endpoints existem e devolvem os campos usados. Verificar com `grep -n "totalLinks\|totalClicks\|activeCampaigns" packages/backend/src/modules/analytics/analytics.service.ts` e `grep -n "scheduled\|queued\|published\|failed" packages/backend/src/modules/automation/automation-pipeline.service.ts` (campos presentes; nenhuma edição no backend)

## 2. Testes primeiro (devem falhar contra o código atual)

- [x] 2.1 Escrever `packages/frontend/src/components/automations/dynamic-dashboard.test.tsx`, mockando `@/lib/api` (`default: { get: jest.fn() }`) como em `components/layout/dashboard-shell.test.tsx`. Cenários da spec: valores reais (stats `{ totalLinks: 10, totalClicks: 25, totalCampaigns: 3, activeCampaigns: 2 }` e pipeline `{ scheduled: 2, queued: 4, published: 7, failed: 1 }`), zero visível, esqueleto enquanto carrega, falha nas duas (`role="alert"` + "Tentar novamente"), retry que chama as duas rotas de novo, falha parcial, nenhum `<button>` sem ação e os links `/affiliate-links` e `/reports`. Verificar com `yarn --cwd packages/frontend test --testPathPattern=dynamic-dashboard` falhando contra o código atual
- [x] 2.2 Escrever `components/automations/campaign-timeline.test.tsx`: texto de histórico indisponível, nenhum botão "Pausar"/"Publicar agora"/"Detalhes", nenhuma chamada a `api`. Verificar com `yarn --cwd packages/frontend test --testPathPattern=campaign-timeline` falhando contra o código atual
- [x] 2.3 Escrever `packages/frontend/src/app/automations/page.test.tsx`: mockar o cabeçalho (`@/components/Header/page` ou, se `rename-misplaced-frontend-components` já rodou, `@/components/layout/app-header`), `DynamicDashboard`, `CampaignTimeline` e `AutomationsPage`; afirmar as 3 abas na ordem Dashboard/Timeline/Campanhas, ausência de "Criar" e exatamente um heading de nível 1 "Automações". Verificar com `yarn --cwd packages/frontend test --testPathPattern=automations/page` falhando contra o código atual

## 3. Aba Dashboard com dado real

- [x] 3.1 Reescrever `dynamic-dashboard.tsx`: `Promise.allSettled` de `api.get<UserStats>("/analytics/stats")` e `api.get<AutomationPipelineSummary>("/automation/pipeline-summary")` (reaproveitar os tipos `UserStats` de `hooks/useAnalytics.ts` por `import type`; declarar o tipo do pipeline localmente como em `dashboard/automation-pipeline-diagram.tsx`, sem criar módulo novo), estado independente por fonte (`loading | ok | error`), `Skeleton` de `ui/skeleton` no carregamento, `Alert` + `Button` de `ui/` no erro com "Tentar novamente" (mensagem fixa, nunca texto do servidor), números com `toLocaleString("pt-BR")`. Remover `mockMetrics`, variações, "Taxa de Cliques", "Atualizado em tempo real", o botão "Visualizar", a "Dica" e todo `onMouseEnter`/`cursor-pointer`/gradiente. "Ações rápidas" vira dois `Link` do `next/link` (`/affiliate-links`, `/reports`). Só tokens semânticos. Verificar com `yarn --cwd packages/frontend test --testPathPattern=dynamic-dashboard` passando e `grep -nE "1,248|8,392|3\.2%|mockMetrics|tempo real|cursor-pointer|horários de pico" packages/frontend/src/components/automations/dynamic-dashboard.tsx` sem saída

## 4. Aba Timeline honesta

- [x] 4.1 Reescrever `campaign-timeline.tsx` como estado vazio (sem `useEffect`, sem estado, sem `api`): `Card` com título "Timeline de Campanhas" (`<h2>`) e o texto de que o histórico de execuções ainda não está disponível, apontando a aba Campanhas para acompanhar posts pendentes e status; sem botões. Se o dono escolheu esconder a aba (D1 do `design.md`), em vez disso remover a aba e o arquivo e ajustar os testes 2.2 e 2.3. Verificar com `yarn --cwd packages/frontend test --testPathPattern=campaign-timeline` passando e `grep -nE "mockEvents|Black Friday|Pausar|Publicar agora|@/lib/api" packages/frontend/src/components/automations/campaign-timeline.tsx` sem saída

## 5. Aba Criar removida e títulos

- [x] 5.1 Em `app/automations/page.tsx`: remover o `TabsTrigger`/`TabsContent` "create" e o import de `CampaignFlow`, trocar `grid-cols-4` por `grid-cols-3` e adicionar `<h1 className="text-3xl font-semibold tracking-tight">Automações</h1>` acima de `Tabs`. Não alterar a linha do import do cabeçalho (pertence a `rename-misplaced-frontend-components`). Verificar com `yarn --cwd packages/frontend test --testPathPattern=automations/page` passando
- [x] 5.2 Em `components/automations/automations-page.tsx` trocar o `<h1>Automações</h1>` por `<h2>Campanhas</h2>` (mesmas classes; descrição e botão "Nova automação" intactos). Verificar com `grep -n "<h1" packages/frontend/src/components/automations/automations-page.tsx` sem saída
- [x] 5.3 `git rm packages/frontend/src/components/automations/campaign-flow.tsx` depois de reconferir importadores. Verificar com `grep -rn "campaign-flow\|CampaignFlow" packages/frontend/src` sem saída e `yarn --cwd packages/frontend type-check` com saída 0

## 6. Cores semânticas

- [x] 6.1 Conferir que nada de paleta literal sobrou nos dois arquivos reescritos. Verificar com `grep -nE "(bg|text|border|from|to|via|ring)-(gray|slate|zinc|neutral|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]+" packages/frontend/src/components/automations/dynamic-dashboard.tsx packages/frontend/src/components/automations/campaign-timeline.tsx` sem saída

## 7. Código morto: `social-connections.tsx`

- [ ] 7.1 Reconferir que não há importador, sem confiar na busca anterior: `grep -rnE "social-connections|SocialConnections" packages/frontend/src`, `grep -rn "settings/social" packages/frontend/src`, `grep -rnE "import\(" packages/frontend/src | grep -i social` e a busca nos testes (`find packages/frontend/src -name "*.test.*" | xargs grep -il "SocialConnections"`). Verificar com todas as buscas devolvendo só o próprio arquivo (ou nada); se algum importador aparecer, parar e registrar no PR em vez de apagar
- [ ] 7.2 `git rm packages/frontend/src/components/settings/social-connections.tsx`. Verificar com `grep -rnE "social-connections|SocialConnections" packages/frontend/src` sem saída e `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend build` com saída 0
- [ ] 7.3 Confirmar que os cinco arquivos de outras changes não foram tocados. Verificar com `git diff --name-only origin/main...HEAD` sem `Avata/page.tsx`, `AuthActions.tsx`, `HeardPage.tsx`, `animated-theme-toggler.tsx`, `design-system/` e sem os cinco arquivos de `split-large-frontend-components`

## 8. Verificação integrada

- [ ] 8.1 Rodar a suíte completa. Verificar com `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend test && yarn --cwd packages/frontend lint && yarn --cwd packages/frontend build` (saída 0; total de testes igual ao da 1.1 mais os novos) e `git diff --stat origin/main...HEAD -- packages/frontend/messages packages/backend packages/frontend/package.json yarn.lock` vazio
- [ ] 8.2 Conferir no navegador, em `http://localhost:3000/automations` logado (roteiro em `docs/FRONTEND_UI.md`, `playwright-cli`): as 3 abas cabem a 360 px sem rolagem horizontal, navegação por Tab percorre abas e links com foco visível, e a aba Dashboard mostra os números iguais aos de `GET /analytics/stats` (comparar com `curl` autenticado ou aba Network). Verificar com as capturas a 360 e 1280 px nos dois temas anexadas ao PR

## Workflow follow-up

- `qa` abre `/automations` logado com conta sem dados (zeros) e com dados, e com o backend parado (erro e "Tentar novamente"), e confere um único `<h1>` por aba.
- Análise do `devops`: nenhuma mudança de CI, Docker ou variável de ambiente esperada; confirmar que `frontend.yml` segue verde. Depois da revisão, arquivar a change.
- Quando a #123 existir, abrir a change da timeline real sobre o estado vazio deixado aqui; quando a #142 chegar, trocar os dois `api.get` por `useQuery`.
