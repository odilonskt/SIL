# Arquitetura do MVP (v1)

Desenho enxuto para lançar a v1 (label `mvp`, [MVP_BACKLOG.md](MVP_BACKLOG.md)) com segurança e custo baixo. É a visão
**lógica e de decisões**; a topologia de produção em detalhe está em [ARQUITETURA.md](ARQUITETURA.md) e os passos de
montagem em [DEPLOY_AWS.md](DEPLOY_AWS.md). Onde este documento e [ARQUITETURA_AWS.md](ARQUITETURA_AWS.md) divergem, vale
este e o `ARQUITETURA.md` (o outro é a proposta inicial).

Estado em 2026-12-16. O que **não foi verificado** está marcado como tal.

## Princípio

**Uma tarefa, um banco, uma fila.** O MVP prefere o desenho mais simples que não perde dado nem cobra errado. Tudo que
exige mais de uma tarefa do backend (autoscaling, Multi-AZ, réplicas) fica para depois, com gatilho explícito
([abaixo](#o-que-fica-de-fora-do-mvp-e-quando-entra)).

## Componentes

```mermaid
flowchart LR
  user([Usuário])
  subgraph edge[Cloudflare]
    web["Worker sil<br/>Next.js: site, painel, /canvas, chat"]
  end
  subgraph aws[AWS us-east-2]
    alb["WAF + ALB<br/>health: /api/v1/status/live"]
    subgraph task["1 tarefa ECS Fargate"]
      api["Backend NestJS<br/>API REST + SSE do chat"]
      jobs["Workers BullMQ<br/>publicar, campanhas, rollup, e-mail"]
      wa["Sessões Baileys<br/>1 por usuário"]
    end
    pg[("RDS Postgres<br/>dados, pagamentos, planos")]
    rd[("Redis<br/>filas, cotas, limites")]
    efs[("EFS<br/>avatares e artes do canvas")]
    sm[Secrets Manager]
    cw["CloudWatch<br/>painel sil-producao + alarmes"]
  end
  ext["Mercado Pago · Gemini · SMTP<br/>marketplaces · Telegram · Discord · WhatsApp"]

  user --> web -->|"/api/v1 e /uploads"| alb --> api
  api --> pg
  api --> rd
  api --> efs
  jobs --> rd
  jobs --> pg
  jobs --> ext
  wa --> ext
  api --> ext
  ext -.->|webhooks| alb
  sm -.-> api
  api -.-> cw
  alb -.-> cw
```

| Peça | Papel no MVP |
|---|---|
| Next.js no Worker da Cloudflare | Site público, painel, editor `/canvas` e janela do chat. Só ele fala com o navegador (cookie `sameSite=strict`). |
| Backend NestJS (1 tarefa) | API, SSE do chat, workers BullMQ e sessões Baileys **no mesmo processo**. Por isso não há segunda tarefa (duas abririam duas sessões do mesmo número). |
| Postgres (RDS) | Fonte da verdade: usuários, planos e cotas, pagamentos, artes, conversas do chat. |
| Redis | Filas, tetos técnicos e cotas do chat, limites de envio. `noeviction`: nunca apagar job. |
| EFS | Avatares e imagens do canvas; sem ele as artes se perdem a cada deploy. |
| Secrets Manager | Todos os segredos; nada na imagem. |
| CloudWatch + SNS | Painel, alarmes por e-mail, orçamento. |

## Fluxos principais

| Fluxo | Caminho | Garantia que importa |
|---|---|---|
| Link de afiliado e clique | Cadastro do produto → link oficial do marketplace → `/r/...` redireciona e conta o clique | Nunca promete venda nem comissão. |
| Publicar | Compositor → fila BullMQ → publisher do canal (WhatsApp grupo, Telegram, Discord) → registro | Retry seguro, limites anti-ban por usuário, cota do plano pelo `PlanAccessService`. |
| Assinar um plano | `/settings/billing` → Checkout Pro do Mercado Pago (avulso, BRL) → webhook assinado → plano ATIVO | Valor vem do banco, webhook idempotente, reconciliação consulta o Mercado Pago antes de expirar um pendente. |
| Chat do painel | Janela → `POST /chatbot/messages` (SSE) → loop de ferramentas → ação pendente → usuário confirma | Agendar só depois de confirmar; cota mensal do plano e teto diário de custo. |
| Canvas | `/canvas` → API de artes, upload, exportação → EFS | Dono validado no servidor; link de exportação só `https`. |

## Decisões do MVP

- **Pagamento avulso, não assinatura recorrente.** Cada pagamento libera um período; o plano expira e cai para FREE. Renovação
  automática não faz parte da v1.
- **Frontend na Cloudflare, backend na AWS.** Escala do front sem servidor; o Worker repassa `/api/v1` para ficar numa origem só.
- **Saída pela internet, sem NAT Gateway** (a tarefa tem IP público e o security group só aceita o ALB). Poupa custo; é um atalho
  assumido na infra (`infra/terraform/sil-aws/ecs.tf`).
- **Health check do ALB só de liveness** (`/status/live`): uma queda do Redis não mata a única tarefa. `/status` fica para
  readiness e alarmes.
- **WhatsApp, monitor de ofertas e leitura de páginas** só com opt-in, termo de risco e limites (aprovado pelo dono em 2026-11-18).

## O que fica de fora do MVP e quando entra

| Fora da v1 | Entra quando |
|---|---|
| Autoscaling e 2+ tarefas | Separar workers e sessões Baileys em serviços próprios. |
| RDS Multi-AZ e réplica de Redis | Houver receita que pague o custo e um teste de restauração feito. |
| Métricas do app (`/metrics`, fila, requisições) | Depois do painel de infra; hoje só existem as métricas da AWS. |
| Assinatura recorrente | Decisão do dono sobre cobrança e cancelamento. |
| Outras moedas | Hoje só BRL. |
| IA do canvas e modelos salvos na tela | Depois do seletor de produto; a API já existe. |

## Antes de chamar de lançado

1. **Mercado Pago em produção:** criar a aplicação, o webhook e fazer uma compra real (docs/PAYMENTS.md).
2. **Segredos** `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `PAYMENT_ALERT_EMAIL` e `GEMINI_API_KEY` em `sil/prod/app` (sem eles a tarefa ou o chat falham).
3. **Roteiros manuais** de pagamento ([PAYMENTS.md](PAYMENTS.md)) e do chat, rodados uma vez em teste. Nada disso foi executado
   contra o Mercado Pago ou o Gemini reais.
4. **Canvas:** nunca aberto num navegador (contraste, RTL, 360 px); upload e exportação só testados com mock.
5. **Restauração do banco** ainda não testada.
6. **Chat → Canvas** (`abrir_no_canvas`) e os cartões de funil/"Divulgar" não existem no backend.

Custo estimado da AWS: US$ 90 a 100 por mês. É uma conta feita a partir de preços públicos, **não** é fatura.
