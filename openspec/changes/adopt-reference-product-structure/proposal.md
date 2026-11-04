## Why

Um concorrente (DivulgaNinja) organiza o produto de um jeito que converte e ajuda a navegar: landing com problema/solução e FAQ amplo, planos comparáveis por matriz de recursos, menu agrupado por tarefa (Divulgar, Encontrar ofertas, Minha operação, Conta, Ajuda). Queremos a **estrutura funcional**, adaptada ao nosso produto, sem copiar texto, marca, imagens, preços, métricas ou depoimentos, e sem as funções deles que dependem de API não oficial.

Cruzamos a lista de candidatas com o código e com o backlog aberto (#185 mapa do concorrente, #148, #149, #153, #156, #178, #182, #189, #191, #192, #193, #194, #197, #289...). **Quase tudo já existe ou já tem issue.** Esta change cobre só as lacunas reais, para quem avalia o produto (visitante da landing) e quem opera (usuário logado, que hoje tem menu plano de 9 itens com textos fixos em português e sem noção de plano).

## What Changes

- Landing: bloco problema/solução (sem números) e FAQ ampliado de 6 para 10 perguntas, nos 7 idiomas, com respostas verdadeiras para nosso produto e limites vindos da API de planos (nunca digitados).
- Planos: matriz de recursos incluído/não incluído (riscado, com texto acessível), selo "Recomendado" editorial e CTA por plano, dentro da rota de preços já planejada na #149; a matriz lê `GET /payments/plans`.
- Backend: o modo automático de campanha (`approvalMode = AUTOMATIC`) passa a ser liberado por plano via `PlanAccessService` (nova coluna `Plan.automaticModeEnabled`, migração nova e aditiva).
- Backend: `GET /content/generations` lista o histórico de gerações de IA do próprio usuário (sem guardar texto novo).
- Frontend: menu lateral agrupado (Divulgar, Encontrar ofertas, Minha operação, Conta, Ajuda) com rótulos i18n, só com rotas que existem; seletor de tema e idioma no shell logado; tela de histórico de gerações; banner de opt-in de push (consome a #192).
- Registro dos limites (sem tarefa): monitor de grupos de WhatsApp e publicação em grupos comuns de WhatsApp ficam bloqueados por regra (sem API oficial; ver #176, #189). Telegram segue pela Bot API oficial, já existente.
- Fora de escopo: vitrine de ofertas da home (#288/#289), feed de ofertas (#189/#156), cupons (#182), indicação (#178), código de resgate (#191), push no backend (#192), templates com marca (#194), imagens de fundo (#193), afiliações (#197), vídeo demo (sem asset próprio), preços e valores de limite, e as telas dessas funções (dependem das issues citadas e de decisão do dono).

## Capabilities

### New Capabilities
- `landing-faq-problem-solution`: bloco problema/solução e FAQ de 10 perguntas, com guarda contra cópia e alegação falsa.
- `plans-feature-matrix`: matriz de recursos por plano, selo e CTA, alimentada pela API de planos.
- `app-navigation-groups`: menu agrupado, tema/idioma e banner de push no shell logado.
- `automatic-mode-plan-gate`: liberação do modo automático por plano.
- `generation-history`: listagem do histórico de gerações de IA do usuário.

### Modified Capabilities
- Nenhuma (nenhuma spec existente cobre estes comportamentos).

## Impact

- Backend: `prisma/schema.prisma` + migração nova (`Plan.automaticModeEnabled`), `prisma/seed.ts`, `modules/shared/plan-access/plan-access.service.ts`, `modules/campaigns/campaigns.service.ts`, `modules/content/` (controller/service da listagem).
- Frontend: `components/home/faq-section.tsx`, novo bloco em `components/home/`, `components/layout/app-sidebar.tsx`, tela de histórico, banner de push, `messages/*.json` (7 idiomas), rota de preços (#149).
- Sem variável de ambiente nova. Migração: `prisma migrate dev --create-only` e depois `migrate deploy`; nunca reset.
