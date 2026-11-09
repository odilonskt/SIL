# Tasks

**[HUMANO]** = só o dono executa (conta, credenciais, painéis, segredos). As demais tarefas o agente `devops` executa no repositório. Nenhuma tarefa pede para colar segredo no chat.

## 0. Pré-requisitos

- [ ] 0.1 **[HUMANO]** Responder às perguntas em aberto do `design.md` (domínio, conta AWS, perda de até 24 h). Verificar: respostas anotadas no `design.md`
- [ ] 0.2 **[HUMANO]** Cobrança do GitHub Actions resolvida (`GO_LIVE.md` §2) e uma imagem `ghcr.io/odilonskt/sil-backend` publicada a partir da `develop` com o #422. Verificar com `docker manifest inspect ghcr.io/odilonskt/sil-backend:<tag>` (após `docker login ghcr.io`)

## 1. Repositório (devops)

- [x] 1.1 `docker-compose.aws.yml`: `image:` com `${BACKEND_TAG:?}` em `backend` e `migrate`; `ports: !reset []` no backend; `TRUST_PROXY_HOPS: 1`; serviço `cloudflared` (imagem com versão fixa, `tunnel --no-autoupdate run`, `TUNNEL_TOKEN` do ambiente, `depends_on: backend` saudável, `restart: unless-stopped`); `frontend` fora (perfil). Verificar com `docker compose -f docker-compose.prod.yml -f docker-compose.aws.yml --env-file .env.production.example config` (sem `ports`, sem `frontend`/`nginx`) e o mesmo comando sem `BACKEND_TAG` falhando
- [x] 1.2 `scripts/backup-to-s3.sh` (usa `db-backup.sh` por `docker exec`, tar dos uploads de dentro do container do backend, `aws s3 cp`, apaga local, sai com erro se qualquer passo falhar) e as unidades `systemd` (service + timer) em `deploy/aws/`, com o bucket em `/etc/sil/backup.env`. Verificar com `bash -n` e com `docker`/`aws` falsos no `PATH` (sucesso, falha do `aws`, bucket ausente)
- [x] 1.3 `.env.production.example`: bloco no fim com `BACKEND_TAG` e `TUNNEL_TOKEN` vazios (`TRUST_PROXY_HOPS=1` fica fixo no override). Verificar lendo o diff
- [ ] 1.4 Depois do merge do PR #447, seção "Caminho escolhido: uma EC2 com compose e Cloudflare Tunnel" no `docs/DEPLOY_AWS.md` dele (sem repetir o checklist geral que ele já tem): criação da VM (comandos `aws`: security group sem entrada, papel IAM com `AmazonSSMManagedInstanceCore` + política de `PutObject` no bucket, EC2 t3.small AL2023 gp3 30 GB com IMDSv2 obrigatório, alarme de recuperação), bucket (bloqueio público, versionamento, retenção de 30 dias), Docker + swap, Tunnel e WAF na Cloudflare, primeiro deploy, deploy de versão nova, rollback e teste de restauração. Link a partir do `GO_LIVE.md` (o índice `docs/README.md` já vem do #447). Verificar: revisão do dono

## 2. AWS (**[HUMANO]**, seguindo o runbook)

- [ ] 2.1 Bucket S3 de backup e papel IAM da instância. Verificar com `aws s3api get-public-access-block` e `get-bucket-versioning`
- [ ] 2.2 Security group sem regra de entrada, EC2 em `sa-east-1` com o papel, alarme de recuperação. Verificar com `aws ec2 describe-security-groups` (sem `IpPermissions`) e `aws ssm start-session` entrando na VM
- [ ] 2.3 Na VM: Docker, Compose, swap de 2 GB, clone do repositório (deploy key só de leitura), `docker login ghcr.io` (token só de leitura de pacotes), `.env.production` com `chmod 600`. Verificar com `docker compose version` e `swapon --show`

## 3. Cloudflare (**[HUMANO]**)

- [ ] 3.1 Tunnel criado no painel (Zero Trust > Networks > Tunnels), hostname público `api.<dominio>` → `http://backend:3001`; token só no `.env.production` da VM
- [ ] 3.2 Bot Fight Mode desligado e regra de WAF pulando desafios para as rotas de webhook (`design.md`, Decisão 6)

## 4. Primeiro deploy e aceite

- [ ] 4.1 **[HUMANO]** Backup inicial vazio e `docker compose ... pull && ... up -d --no-build`. Verificar com `docker compose ... ps` (migrate `exited (0)`, backend e cloudflared `healthy`/`running`)
- [ ] 4.2 Cenário "Acesso pelo domínio" e "Acesso direto ao IP". Verificar com `curl -i https://api.<dominio>/api/v1/status` e `nc -zv -w 3 <ip> 22 80 443 3001` (todas recusadas ou em timeout)
- [ ] 4.3 Cenário "Cabeçalho forjado". Verificar com `curl -H 'X-Forwarded-For: 1.2.3.4' ...` e o IP no log do backend
- [ ] 4.4 Cenário "Webhook do Telegram" (e um teste de webhook do Mercado Pago pelo painel dele). Verificar com `getWebhookInfo`
- [ ] 4.5 Rodar o timer de backup na mão, conferir os objetos no S3, o `AccessDenied` ao tentar ler e apagar a partir da VM, e a restauração num Postgres descartável. Verificar como nos cenários de backup
- [ ] 4.6 Apontar o frontend: variável `NEXT_PUBLIC_API_URL=https://api.<dominio>` no environment `production` e rodar o workflow **Deploy Frontend (Cloudflare)**. Verificar com login completo em `https://app.<dominio>`
- [ ] 4.7 Marcar no `GO_LIVE.md` os itens §3-§5 cobertos e registrar o tag implantado
