# Design

```
navegador ──HTTPS──> Cloudflare ─┬─> Workers (app.<dominio>, Next/OpenNext)
                                 └─> Tunnel (api.<dominio>) ──conexão de saída── EC2 sa-east-1
                                                                     cloudflared ─> backend:3001
                                                                                     ├─ postgres (volume)
                                                                                     └─ redis (AOF, volume)
                                     backup diário ──> S3 (papel IAM da instância)
```

## Decisão 1: Cloudflare Tunnel em vez de origem pública com certificado

| | Tunnel | Porta 443 aberta só para os IPs da Cloudflare |
|---|---|---|
| Portas de entrada | nenhuma | 443 |
| TLS na VM | não precisa | certificado de origem + nginx |
| Manutenção | token do Tunnel | atualizar a lista de IPs da Cloudflare no security group |
| Componentes | `cloudflared` | nginx + certificado + regras |

O Tunnel é a forma mais simples de cumprir "a AWS só aceita tráfego da Cloudflare". O `cloudflared` entrega direto ao `backend:3001` pela rede do compose, e o nginx (`profiles: ['nginx-optional']`) continua desligado. Compressão (M9), cache e TLS ficam na Cloudflare, e os headers de segurança já vêm do helmet no Nest.

## Decisão 2: IP real do cliente

Caminho: cliente → borda da Cloudflare → `cloudflared` → backend. A Cloudflare **acrescenta** o IP do cliente ao `X-Forwarded-For` que ele mandou, e o backend vê o `cloudflared` como endereço remoto. Com a porta 3001 despublicada, `TRUST_PROXY_HOPS=1` faz o `req.ip` ser a última entrada do `X-Forwarded-For`, que é o IP que a Cloudflare viu. Um valor forjado pelo cliente fica à esquerda e é ignorado. Isso precisa ser **conferido** no primeiro deploy (tarefa 4.3) antes de confiar no throttler e na auditoria.

## Decisão 3: imagem do GHCR, sem build na VM

Construir a imagem do backend (yarn install, tsc, prisma generate) numa VM de 2 GB arrisca falta de memória e deixa o deploy lento. O `backend-deploy.yml` já publica `ghcr.io/odilonskt/sil-backend`. O override usa `image: ghcr.io/odilonskt/sil-backend:${BACKEND_TAG:?}` no `backend` e no `migrate`, e o deploy roda `docker compose pull` e depois `up -d --no-build`. Como o pacote é privado, a VM faz `docker login ghcr.io` com um token só de leitura de pacotes.

**Dependência:** o CI do GitHub está parado por cobrança (`GO_LIVE.md` §2). Enquanto não voltar, não há imagem nova no GHCR. Saída temporária: build manual em outra máquina e `docker push`. Fazer isso no PC de desenvolvimento é arriscado: ele desliga com toolchains pesadas.

## Decisão 4: EC2 t3.small com SSM, não Lightsail

- **EC2:** papel IAM na instância, então o backup no S3 não usa chave guardada; SSM Session Manager, então não há porta 22 aberta; alarme de recuperação automática.
- **Lightsail:** sai por cerca de metade do preço com 4 GB, mas não tem papel IAM (o backup exigiria uma chave de acesso de longa duração) e o SSH dele precisa da porta 22.

Memória (limites do compose): backend até 1 GB, Redis 512 MB, Postgres sem limite. O uso real esperado no lançamento é de ~1,2-1,6 GB, com 2 GB de swap como folga.
shortcut: começa em t3.small; subir para t3.medium (para, troca o tipo, liga: poucos minutos fora do ar) se a memória usada passar de 80% por mais de um dia.

## Decisão 5: backup

Cron diário na VM (`systemd timer`), às 06:00 UTC:
1. `scripts/db-backup.sh backup /var/backups/sil/db-<data>.dump`
2. `tar` do volume `backend_uploads`
3. `aws s3 cp` dos dois arquivos para `s3://<bucket>/<data>/`, depois apaga a cópia local.

O papel da instância tem só `s3:PutObject` em `arn:aws:s3:::<bucket>/*`. Uma VM invadida pode gravar backups, mas não ler nem apagar os anteriores. O versionamento do bucket com retenção de 30 dias cobre sobrescrita. O teste de restauração usa um Postgres descartável, como o `db-backup.sh` já documenta.

## Decisão 6: Cloudflare na frente de webhooks

Telegram (`/api/v1/telegram-bot/webhook`), Discord (`/api/v1/discord-bot/interactions`), Mercado Pago e Stripe (`/api/v1/payments/webhooks/*`) chamam a API sem navegador. Bot Fight Mode e desafios de JavaScript bloqueariam essas chamadas. O runbook manda deixar o Bot Fight Mode **desligado** na zona e criar uma regra de WAF que **pula** desafios para `/api/v1/*/webhook*` e `/api/v1/discord-bot/interactions`. As assinaturas que o backend já valida continuam sendo a proteção desses endpoints.

## Riscos

- **A VM é ponto único de falha.** Uma perda do disco faz voltar ao último backup, ou seja, até 24 h de dados perdidos. Aceito para o lançamento. Se não for, o próximo passo é RDS com restauração por ponto no tempo.
- **Tempo limite da Cloudflare** (100 s por requisição no plano grátis): o que for lento já vai para a fila BullMQ (M6).
- **CI parado por cobrança** bloqueia imagens novas (Decisão 3).

## Perguntas em aberto

1. **Domínio:** qual é, e ele já está na Cloudflare? O runbook usa `<dominio>`. Não bloqueia o código (tarefa 0.1).
2. **Conta AWS:** já existe, com faturamento e MFA no root? Quem cria a VM é a dona (eu não tenho nem peço credenciais). Não bloqueia o código.
3. ~~Perder até 24 h de dados numa falha total da VM é aceitável?~~ **Aceito pela dona em 2026-11-09** (spec aprovada com as recomendações). Revisitar com RDS quando houver clientes pagantes.

## Variáveis de produção (#34)

A #34 (`harden-credential-crypto-and-config`, em andamento) muda os nomes. O runbook deve usar os nomes finais: `CORS_ORIGINS` (lista separada por vírgula, no lugar de `CORS_ORIGIN`), e em produção são obrigatórios `CREDENTIAL_ENCRYPTION_KEY` (32+ bytes), `REDIS_URL`, `FRONTEND_URL`, `API_BASE_URL` e `CORS_ORIGINS`. Este override não mexe no `environment` do compose base para não conflitar com a #34.

## Execução

- **Quem faz o quê:** tudo marcado **[HUMANO]** no `tasks.md` (conta, IAM, EC2, Tunnel, DNS, segredos, deploy) é seu. Eu escrevo o override, o script de backup e o runbook (via agente `devops`) e reviso com você cada passo do runbook.
- **Comandos de validação:** `docker compose -f docker-compose.prod.yml -f docker-compose.aws.yml config` (sem segredos reais: rodar com um `.env` de exemplo); `bash -n scripts/backup-to-s3.sh`; `bash scripts/check-compose-exposure.sh` aplicado ao compose combinado.
- **Sempre:** nenhum valor de segredo no repositório nem no chat; imagens com versão fixa (`cloudflared` e as do compose); todo comando do runbook copiável.
- **Perguntar antes:** qualquer recurso pago além de EC2, EBS e S3; mudar o `docker-compose.prod.yml` base (outros ambientes usam).
- **Nunca:** abrir porta de entrada no security group, guardar chave de acesso da AWS na VM ou no repositório, `restore` contra o banco de produção sem `CONFIRM_RESTORE=yes` e backup novo.
