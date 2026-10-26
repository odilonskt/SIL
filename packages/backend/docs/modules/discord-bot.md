# discord-bot

Bot oficial da plataforma no Discord — distinto do `DiscordPublisher` (`modules/automation/publishers/discord.publisher.ts`), que só publica em um canal via webhook recebido do usuário. Este módulo é o bot de verdade: recebe interações (slash commands) do Discord e responde.

## Por que estrutura em domain/application/infrastructure/presentation

O módulo não tem um agregado com invariantes complexas (vincular conta é uma escrita simples, e ler logs é uma consulta) — por isso não há `AggregateRoot`/repositório por agregado aqui (ver critério em `references/ddd.md` da skill `nestjs-seguranca-solid`: "CRUD puro... DDD tático em CRUD só gera cerimônia"). A separação em camadas existe mesmo assim porque:

- `domain/automation-log-access.policy.ts` — regra pura (quem pode ler logs via bot), sem Nest nem Prisma, reafirmando a mesma regra que `@Roles('ADMIN', 'ANALYST')` já aplica nos controllers REST. Reafirmada aqui porque o bot não passa pelo `RolesGuard` (a identidade vem do Discord, não de um JWT).
- `infrastructure/` — Anti-Corruption Layer pro Discord: verificação de assinatura (`discord-signature.verifier.ts`) e o client REST pra registrar slash commands (`discord-rest.client.ts`). Nada do formato de payload do Discord vaza pra fora daqui além da interface mínima em `interfaces/discord-interaction.interface.ts`.
- `application/discord-bot.service.ts` — orquestra: vincular conta, desvincular, responder `/logs` e `/vincular`.
- `presentation/discord-bot.controller.ts` — HTTP: webhook público de interações + endpoints autenticados de vínculo (espelha `telegram-bot.controller.ts`).

## Como configurar (discord.com/developers/applications)

1. New Application → aba **Bot** → gera o token (`DISCORD_BOT_TOKEN`).
2. Aba **General Information** → `Application ID` (`DISCORD_APPLICATION_ID`) e `Public Key` (`DISCORD_PUBLIC_KEY`).
3. **Interactions Endpoint URL** → `https://<seu-domínio>/api/v1/discord-bot/interactions`. O Discord manda um `PING` nesse endpoint ao salvar; sem `DISCORD_PUBLIC_KEY` configurado a assinatura nunca verifica e o Discord recusa salvar a URL.
4. Convide o bot pro servidor com o escopo `applications.commands` (e `bot` se for publicar via bot também).

Com as três variáveis configuradas, os slash commands (`/logs`, `/vincular`) são registrados automaticamente no boot (`DiscordBotService.onModuleInit` → `DiscordRestClient.registerCommands`) — não precisa de script manual.

## Slash commands

| Comando | Quem pode usar | O que faz |
|---|---|---|
| `/vincular codigo:<código>` | Qualquer um (o código em si é a autorização) | Vincula o Discord de quem roda o comando à conta que gerou o código em Configurações → Bot do Discord. Código de uso único, expira em 15 min (mesmo padrão do `TelegramLinkCode`). |
| `/logs` | Só quem está vinculado a uma conta com papel `ADMIN` ou `ANALYST` | Mostra um resumo dos últimos disparos de automação (contagem por status + os 10 mais recentes), reaproveitando `SalesPostsService.findAllLogsForAdmin()` — o mesmo dado que `GET /automation/posts/admin/logs` expõe. |

Quem não vinculou conta, ou vinculou mas não tem o papel certo, recebe a mesma mensagem genérica em `/logs` — não revela se existe uma conta vinculada àquele Discord nem qual papel ela tem.

## Segurança

- Toda interação chega assinada (Ed25519, `X-Signature-Ed25519` + `X-Signature-Timestamp`) sobre o corpo bruto da requisição — verificada em `DiscordSignatureVerifier` usando `req.rawBody` (habilitado globalmente em `main.ts` com `rawBody: true`, sem afetar o parsing normal de JSON nas demais rotas). Sem assinatura válida, 403.
- O endpoint de interações é público (`@Public()`) por natureza — é o Discord chamando, não um usuário logado — e fora do rate limit por IP pelo mesmo motivo do webhook do Telegram/Mercado Pago (IPs compartilhados entre bots).
- O papel de quem usa `/logs` é lido do banco no momento do comando (`User.role` via `discordUserId`), nunca de algo que o Discord informe sobre o usuário.

## Testado em

`domain/automation-log-access.policy.spec.ts`, `infrastructure/discord-signature.verifier.spec.ts` (assinatura real com par de chaves Ed25519 gerado no teste), `application/discord-bot.service.spec.ts` (vincular com sucesso/código inválido/conflito de conta; `/logs` negado sem vínculo, negado com papel errado, resumo correto com papel certo).
