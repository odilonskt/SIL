# Arquitetura de produção

Frontend na **Cloudflare** (Worker `sil`), backend e dados na **AWS** (`us-east-2`). Runbooks: [DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md)
e [DEPLOY_AWS.md](DEPLOY_AWS.md). Infra da AWS como código: `infra/terraform/sil-aws`.

## Visão geral

```mermaid
flowchart LR
  user([Navegador])

  subgraph cf[Cloudflare]
    worker["Worker sil<br/>Next.js (OpenNext)<br/>SSR + estáticos"]
  end

  subgraph aws[AWS us-east-2]
    r53[Route 53<br/>api.sil.odilon.luciano.sh]
    waf[WAF<br/>regras gerenciadas + rate limit]
    alb["ALB :443<br/>TLS 1.3 + ACM"]
    subgraph ecs[ECS Fargate]
      api["backend NestJS :3001<br/>API + filas BullMQ + Baileys"]
    end
    rds[(RDS Postgres 15<br/>criptografado)]
    redis[(ElastiCache Redis<br/>TLS + AUTH)]
    efs[(EFS<br/>avatares e artes do canvas)]
    sm[Secrets Manager<br/>sil/prod/app]
    ecr[ECR<br/>sil-backend]
    cw[CloudWatch<br/>logs + alarmes]
    sns[SNS<br/>e-mail de alerta]
    bud[Budgets +<br/>Cost Anomaly]
  end

  ext["Serviços externos<br/>Mercado Pago · SMTP · marketplaces<br/>Telegram · Discord · WhatsApp"]

  user -->|"HTTPS (páginas e /api/v1)"| worker
  worker -->|"proxy /api/v1 e /uploads"| r53
  r53 --> waf --> alb --> api
  api --> rds
  api --> redis
  api --> efs
  sm -.->|secrets na task| api
  ecr -.->|imagem| api
  api -->|saída| ext
  ext -->|"webhooks (Mercado Pago, Telegram, Discord)"| r53
  api -.-> cw
  alb -.-> cw
  rds -.-> cw
  cw --> sns
  bud --> sns
```

Por que o navegador só fala com o Worker: o cookie de login é `sameSite=strict` e o Worker (`*.workers.dev`) e a API
(`luciano.sh`) são sites diferentes. O Worker repassa `/api/v1` e `/uploads` para a API (`rewrites` em
`packages/frontend/next.config.ts`), então para o navegador é tudo uma origem só. Webhooks entram direto pelo domínio da API.

## Pipeline de deploy (com aprovação)

```mermaid
flowchart LR
  dev[feature/*] -->|PR + CI verde| develop --> rel[release/*] -->|merge| main
  main --> gha[GitHub Actions<br/>Deploy]

  gha --> ap1{{"Aprovação<br/>environment production"}}
  ap1 --> be["Backend<br/>build da imagem → ECR<br/>snapshot RDS → migrate<br/>ECS update + rollback automático"]
  be -->|OIDC, sem chave fixa| aws[(AWS)]

  be --> ap2{{"Aprovação<br/>environment production-frontend"}}
  ap2 --> fe["Frontend<br/>OpenNext build<br/>wrangler deploy"]
  fe -->|token só deste environment| cf[(Cloudflare Worker sil)]

  fe --> smoke[Fumaça<br/>páginas públicas do Worker]
```

- Dois environments, dois revisores: aprovar o back não aprova o front.
- Backend primeiro (migração e ECS estável); o frontend só roda se o backend deu certo ou foi pulado.
- Interruptor: variável de repositório `DEPLOY_ENABLED`. Manual: Actions → Deploy → escolher `all`, `backend` ou `frontend`.

## Segurança em camadas

| Camada | O que protege |
| --- | --- |
| Cloudflare | TLS, DDoS e cache de estáticos no edge; headers de segurança e CSP vêm do Next |
| WAF no ALB | regras gerenciadas da AWS (comuns, entradas ruins conhecidas, reputação de IP) e limite de requisições por IP |
| ALB | só TLS 1.2+/1.3, descarta cabeçalhos inválidos, porta 80 só redireciona |
| Rede | só o ALB alcança a task (security group); RDS, Redis e EFS só aceitam a task |
| Dados | RDS, Redis e EFS criptografados; Redis com TLS e AUTH; RDS com snapshot antes de cada migração |
| Segredos | Secrets Manager, injetados na task; nada na imagem nem nas variáveis do GitHub |
| CI/CD | OIDC (role de curta duração, só o environment `production`); token da Cloudflare só no environment do front |
| Aplicação | guards globais, throttler, cookie `httpOnly` + `sameSite=strict`, CORS só para o front |

## Escalabilidade e limites

- **Frontend:** escala sozinho no edge da Cloudflare (sem servidor para dimensionar).
- **Backend:** hoje **1 tarefa fixa**. Não coloque autoscaling horizontal ainda: as sessões do Baileys (WhatsApp) e os workers do
  BullMQ vivem no mesmo processo, e duas tarefas abririam duas sessões do mesmo número. Escale na vertical (CPU/memória da task,
  classe do RDS) até separar worker e sessões em serviços próprios.
- **Custo:** AWS Budgets e alerta de anomalia avisam por e-mail antes de estourar.
