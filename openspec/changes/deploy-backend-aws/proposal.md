# Proposal

## Why

O frontend já tem caminho para produção: Cloudflare Workers, com `docs/DEPLOY_CLOUDFLARE.md` e `.github/workflows/deploy.yml`. O backend não tem: os docs dizem só "AWS ou o Docker Compose de DEPLOY.md". Sem a API no ar, o frontend não funciona e o go-live (`docs/GO_LIVE.md` §3-§5) fica parado.

Decisões do dono em 2026-11-09:
- **Uma VM na AWS** rodando o `docker-compose.prod.yml` que já existe (Postgres, Redis, migrate, API).
- Região **São Paulo (`sa-east-1`)**.
- **Cloudflare como DNS e proxy** na frente de `api.<dominio>`, com a AWS aceitando só tráfego vindo da Cloudflare.

## What Changes

- **VM EC2 em `sa-east-1`** (t3.small, Amazon Linux 2023, disco gp3 de 30 GB, swap de 2 GB) com Docker e Compose. **Nenhuma porta de entrada aberta**: o acesso de administração é pelo SSM Session Manager, sem SSH.
- **Cloudflare Tunnel** (`cloudflared`) como novo serviço do compose. Ele abre uma conexão de saída para a Cloudflare e entrega `api.<dominio>` direto ao `backend:3001`. A Cloudflare cuida do TLS e da compressão. Na VM não há certificado, nginx nem lista de IPs da Cloudflare para manter.
- **`docker-compose.aws.yml`** (override) com quatro mudanças: backend e migrate usam a imagem pronta do GHCR (`ghcr.io/odilonskt/sil-backend:<tag>`, já publicada pelo `backend-deploy.yml`) em vez de build na VM; a porta 3001 deixa de ser publicada; `TRUST_PROXY_HOPS=1`; entra o serviço `cloudflared`. O frontend e o nginx não sobem na AWS.
- **Backup diário no S3:** `scripts/db-backup.sh` mais um tar dos uploads, enviados por um papel IAM da instância (sem chave de acesso guardada). O bucket tem versionamento, retenção de 30 dias e acesso público bloqueado.
- **Alarme de recuperação automática:** se a verificação de status do EC2 falhar, a AWS reinicia a instância.
- **Runbook:** uma seção "Caminho escolhido: uma EC2 com compose e Cloudflare Tunnel" no `docs/DEPLOY_AWS.md` que o PR #447 cria (checklist genérico da AWS: variáveis, IMDSv2, `noeviction`, webhooks). Cobre criação da VM, Tunnel, primeiro deploy, deploy de nova versão, rollback e teste de restauração. Depende do merge do #447. O `GO_LIVE.md` passa a apontar para a seção.

## Fora de escopo

- Infra como código (Terraform/CloudFormation). Os passos ficam no runbook com comandos `aws` copiáveis.
  shortcut: uma VM criada à mão; adotar IaC quando houver um segundo ambiente (staging na AWS) ou mais de uma instância.
- Deploy automático do backend pelo GitHub Actions (#55): o deploy de versão nova é manual, como o do frontend.
- Alta disponibilidade, RDS, ElastiCache, uploads no S3, staging na AWS e monitoramento além do alarme de status (fica no `GO_LIVE.md` §6).
- O trabalho em andamento de deploy no Fly.io (`wt-deploy`, `projeto-feedback-prod`, sem commit) fica obsoleto para o backend. Não é apagado aqui.

## Capabilities

### New Capabilities
- `backend-hosting`: como a API roda em produção, como é exposta, como é atualizada e como os dados sobrevivem a uma perda da VM.

## Impact

- **Arquivos novos:** `docker-compose.aws.yml`, `scripts/backup-to-s3.sh`, `deploy/aws/` (unidades systemd).
- **Arquivos alterados:** `docs/DEPLOY_AWS.md` (seção nova, depois do #447), `docs/GO_LIVE.md` (link), `.env.production.example` (bloco no fim com `BACKEND_TAG` e `TUNNEL_TOKEN`; o nome do bucket fica em `/etc/sil/backup.env` na VM).
- **Código da aplicação:** nenhum.
- **Custo estimado** (on-demand em `sa-east-1`, conferir na calculadora da AWS antes de criar): uns US$ 30-40/mês. Instância e disco são quase tudo; o S3 dos backups fica abaixo de US$ 1. Cloudflare Tunnel e DNS são gratuitos. O Workers pode exigir o plano pago de US$ 5/mês se passar de 100 mil requisições/dia.
