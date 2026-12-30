# Arquitetura de hospedagem na AWS

> **Proposta inicial.** A produção real (frontend na Cloudflare, sem NAT Gateway, 1 tarefa de backend) está em
> [ARQUITETURA.md](ARQUITETURA.md) e [ARQUITETURA_MVP.md](ARQUITETURA_MVP.md). Este desenho (frontend no ECS, NAT) não foi o implantado.

Desenho da produção (backend e frontend no ECS Fargate). Os passos para montar estão em [DEPLOY_AWS.md](DEPLOY_AWS.md) e nas issues #894 a #902; as variáveis de ambiente, na tabela de `DEPLOY_AWS.md`.
Este é o desenho proposto, não um ambiente já criado. Custos, tamanhos de instância e o `docker build` não foram verificados.

![Arquitetura do SIL na AWS](img/arquitetura-aws.svg)

Versão em texto, que o GitHub desenha sozinha (os ícones acima seguem as cores das categorias da AWS, mas são desenhos simples, não os ícones oficiais):

```mermaid
flowchart LR
  U([Usuário]) -->|1. resolve| DNS[DNS<br/>Cloudflare → Route 53]
  U ==>|2. HTTPS 443| ALB

  subgraph AWS[VPC · 2 zonas de disponibilidade]
    subgraph PUB[Sub-redes públicas]
      ALB[WAF + ALB<br/>certificado ACM]
      NAT[NAT Gateway<br/>só saída]
    end
    subgraph PRIV[Sub-redes privadas]
      FE[ECS Fargate<br/>frontend Next.js :3000]
      BE[ECS Fargate<br/>backend NestJS :3001]
    end
    subgraph DATA[Sub-redes de dados · sem internet]
      RDS[(RDS PostgreSQL<br/>TLS · backup)]
      REDIS[(ElastiCache Redis<br/>noeviction)]
      EFS[(EFS<br/>avatares)]
    end
    ALB -->|/| FE
    ALB -->|/api e webhooks| BE
    FE -->|SSR → API| BE
    BE -->|SQL com TLS| RDS
    BE -->|filas, limites| REDIS
    BE -->|uploads| EFS
    BE -->|saída| NAT
  end

  NAT -->|HTTPS| EXT[Mercado Pago · Google OAuth2 · Gemini<br/>Telegram · Discord · WhatsApp · SMTP]
  EXT -.->|webhooks| ALB
  SM[Secrets Manager] -.->|segredos| BE
  BE -.->|logs| CW[CloudWatch]
  GH[GitHub Actions] -->|push · OIDC| ECR[ECR]
  ECR -.->|pull| BE
  ECR -.->|pull| FE
```

## Regras do desenho

- Só o ALB aceita tráfego da internet. Frontend, backend, banco, Redis e EFS ficam sem entrada pública; a única saída é o NAT Gateway.
- O TLS termina no ALB (ACM). O bloco TLS do `nginx.conf` fica comentado.
- Atrás do ALB use `TRUST_PROXY_HOPS=1` e mantenha a porta 3001 fechada ao público; sem isso o bloqueio de login por IP lê o IP errado.
- O Redis usa `maxmemory-policy noeviction` para não apagar jobs de fila.
- Segredos só no Secrets Manager. `LOG_PII_HMAC_KEY` e `CREDENTIAL_ENCRYPTION_KEY` (32+ caracteres) são obrigatórias em produção.
- O deploy automático fica desligado até existir a variável `DEPLOY_ENABLED` no GitHub.
- O WhatsApp por Baileys guarda uma sessão por usuário dentro do backend. Comece com uma tarefa do backend e só aumente depois de confirmar como a sessão é guardada (não verificado).

## Ordem de montagem

| Etapa | O que sobe | Issue |
|---|---|---|
| 0 | Preparação e portões | #895 |
| 1 | Código em `main` | #896 |
| 2 | ECR, OIDC e variáveis do GitHub | #897 |
| 3 | Rede (VPC, sub-redes, NAT) e dados | #898 |
| 4 | ECS, ALB, ACM e WAF | #899 |
| 5 | Segredos | #900 |
| 6 | Primeiro deploy pelo DNS do ALB, sem DNS público | #901 |
| 7 | Virada de DNS, webhooks e monitoramento | #902 |
