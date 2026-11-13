# Spec Delta

## Purpose

Definir como a API roda em produção na AWS: exposta só pela Cloudflare, atualizada a partir de uma imagem versionada e com dados recuperáveis depois de perder a VM.

## ADDED Requirements

### Requirement: API exposta só pela Cloudflare
A VM de produção SHALL ter zero regras de entrada no security group. A API SHALL ser acessível publicamente só por `https://api.<dominio>`, via Cloudflare Tunnel, e a porta 3001 SHALL não ser publicada no host.

#### Scenario: Acesso pelo domínio
- **WHEN** alguém faz `GET https://api.<dominio>/api/v1/status`
- **THEN** recebe `200` com o certificado da Cloudflare

#### Scenario: Acesso direto ao IP
- **WHEN** alguém tenta conectar no IP público da instância nas portas 22, 80, 443 ou 3001
- **THEN** a conexão não é aceita

#### Scenario: Compose combinado sem porta publicada
- **WHEN** roda `docker compose -f docker-compose.prod.yml -f docker-compose.aws.yml config`
- **THEN** nenhum serviço tem `ports` publicado e não aparecem os serviços `frontend` nem `nginx`

### Requirement: IP real do cliente
Com o Tunnel na frente, o backend SHALL registrar como IP do cliente o IP que a Cloudflare recebeu, e SHALL ignorar valores de `X-Forwarded-For` mandados pelo cliente.

#### Scenario: Cabeçalho forjado
- **WHEN** um cliente chama `https://api.<dominio>/api/v1/status` mandando `X-Forwarded-For: 1.2.3.4`
- **THEN** o IP registrado pelo backend (log de acesso ou auditoria) é o IP público real desse cliente, não `1.2.3.4`

### Requirement: Deploy por imagem versionada
O backend e a migration SHALL rodar a imagem `ghcr.io/odilonskt/sil-backend:${BACKEND_TAG}`, com o tag obrigatório. Um deploy SHALL rodar a migration até o fim antes de o backend novo subir. Voltar para o tag anterior SHALL ser o procedimento de rollback.

#### Scenario: Tag ausente
- **WHEN** roda o compose combinado sem `BACKEND_TAG`
- **THEN** o compose falha antes de subir qualquer serviço

#### Scenario: Migration falha
- **WHEN** a migration do tag novo falha
- **THEN** o backend não é recriado e a versão anterior continua no ar

#### Scenario: Rollback
- **WHEN** o operador roda o deploy com o `BACKEND_TAG` anterior
- **THEN** o backend volta para aquela imagem sem rebuild

### Requirement: Backup diário recuperável
Uma vez por dia a VM SHALL enviar ao S3 um dump do Postgres e um arquivo dos uploads, usando só o papel IAM da instância, com permissão apenas de gravar no bucket. O bucket SHALL bloquear acesso público e guardar versões por 30 dias.

#### Scenario: Backup do dia
- **WHEN** o timer roda
- **THEN** aparecem `db-<data>.dump` e `uploads-<data>.tar.gz` em `s3://<bucket>/<data>/` e nenhuma cópia fica no disco local

#### Scenario: Restauração testada
- **WHEN** o último dump é restaurado num Postgres descartável com `scripts/db-backup.sh restore`
- **THEN** a contagem de linhas de `User` e de `Subscription` bate com a de produção no horário do backup

#### Scenario: VM não apaga backup
- **WHEN** a VM tenta `aws s3 rm` ou `aws s3 cp` de leitura no bucket
- **THEN** a AWS nega com `AccessDenied`

### Requirement: Webhooks passam pela Cloudflare
As chamadas de Telegram, Discord, Mercado Pago e Stripe às rotas de webhook SHALL chegar ao backend sem desafio da Cloudflare.

#### Scenario: Webhook do Telegram
- **WHEN** o Telegram entrega um update em `https://api.<dominio>/api/v1/telegram-bot/webhook`
- **THEN** o backend recebe a requisição e o `getWebhookInfo` do bot não mostra `last_error_message`

### Requirement: Recuperação automática da VM
A instância SHALL ter um alarme do CloudWatch na verificação de status do sistema com ação de recuperação.

#### Scenario: Falha de hardware
- **WHEN** a métrica `StatusCheckFailed_System` fica em 1 por 2 minutos
- **THEN** a AWS recupera a instância, e os containers voltam sozinhos (`restart: unless-stopped`)
