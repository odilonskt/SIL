## Context

`confirmCode` recebe só o código e o `telegramId` de quem escreveu (`message.from.id`, autenticado pelo Telegram e pelo
`TELEGRAM_WEBHOOK_SECRET`). Hoje a posse do e-mail é provada apenas por acertar um número de 6 dígitos, e nada limita
as tentativas. A rota do webhook é isenta de throttler por IP de propósito (IPs compartilhados do Telegram), então
qualquer limite precisa viver no serviço, chaveado pelo `telegramId`.

## Decisions

- **Ligar o código ao solicitante não basta; o conjunto fecha o ataque.** Se o atacante for o solicitante, o código
  dele fica ligado a ele e o chute passaria. Por isso valem juntos: (a) um código pendente por `telegramId`, de modo que
  o atacante só tem **um** alvo para chutar, não N; (b) 8 caracteres em alfabeto de 32 símbolos (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, sem `I`, `O`, `0`, `1`; 32^8 ≈ 1,1 x 10^12);
  (c) 5 erros por `telegramId` em 15 min e bloqueio de 1 h; (d) 3 `/vincular` por hora por `telegramId` e por e-mail.
  Com isso, mesmo com milhares de contas de Telegram descartáveis, a probabilidade de acerto fica desprezível.
  A ligação (a), por sua vez, impede que um terceiro use o código pendente de uma vítima real que pediu o vínculo.
- **Onde guardar o `telegramId`: coluna nova em `TelegramLinkCode`, não Redis.** O código já vive na tabela
  (`codeHash`, `expiresAt`, `usedAt`), a transação de `storeLinkCode` já apaga e cria no mesmo passo, e uma coluna
  `telegramId String?` permite a consulta `where: { codeHash, OR: [{ telegramId: null }, { telegramId }] }`.
  `null` é o código do link do painel (`createDeepLinkCode`), que o usuário logado entrega a si mesmo e não conhece o
  `telegramId` ainda. Alternativa rejeitada: guardar `{codeHash -> telegramId}` no Redis, que perderia a ligação num
  flush do Redis e duplicaria o estado do código em dois armazenamentos.
- **Código do painel continua sem ligação.** Tem 128 bits e vida de 15 min; o `telegramId` só é conhecido quando o
  usuário clica no link. Ele passa pelo mesmo limite de tentativas (um `/start <chute>` conta como erro).
- **Contadores no Redis com `INCR` + `EXPIRE`.** Chaves: `tg:attempts:<telegramId>` (TTL 15 min), `tg:lock:<telegramId>`
  (TTL 1 h), `tg:vincular:tid:<telegramId>` e `tg:vincular:email:<sha256(e-mail em minúsculas)>` (TTL 1 h) e
  `tg:update:<update_id>` (TTL 24 h). O e-mail nunca entra em chave nem em log em texto puro.
- **Falha fechada no limite, aberta no replay.** Se o Redis estiver fora, `/vincular` e `/confirmar` respondem com uma
  mensagem de indisponibilidade e não fazem nada (contador de segurança que falha aberto equivale a sem limite). O
  descarte de `update_id` repetido falha aberto: sem Redis o update é processado e o erro vai para o log, porque o
  `TELEGRAM_WEBHOOK_SECRET` continua sendo a barreira principal e parar o bot inteiro por causa de uma deduplicação
  seria pior.
- **Janela do Discord de 5 min, sem estado.** O Discord assina `timestamp + corpo`; basta comparar o `timestamp`
  (segundos Unix, texto) com o relógio do servidor, nos dois sentidos. Não há dedupe por `id` de interação: dentro dos
  5 min um replay é possível, e o comando de slash do Discord é idempotente o suficiente para aceitar esse resíduo.
- **Cliente Redis compartilhado em `shared/redis`.** Hoje só `health.service.ts` cria um cliente `ioredis` (efêmero, só
  para `ping`); `app.module.ts` e `campaigns.module.ts` usam `REDIS_URL` por conta própria para throttler e BullMQ. Esta
  change cria o módulo; `harden-api-keys-and-pii-retention` o reutiliza (se ela for aplicada antes, quem chegar depois
  só importa o módulo existente).

## Risks / Trade-offs

- [Usuário legítimo erra o código 5 vezes e fica 1 h sem conseguir vincular] -> a mensagem informa o bloqueio; o painel
  (`POST /telegram-bot/link-code`) continua funcionando e gera um link que não depende do contador de e-mail.
- [Quem já tem um `/vincular` pendente no deploy perde o código] -> a migration apaga códigos não usados; o TTL já era de
  10 a 15 min, o usuário pede outro.
- [Redis indisponível bloqueia novos vínculos] -> aceito: vínculo novo é raro e o estado seguro é negar.
- [Um e-mail alvo de abuso fica sem receber códigos por 1 h] -> é o preço do limite por e-mail; o dono da conta ainda
  pode usar o link do painel, que não envia e-mail.
