# Bots da plataforma, bot próprio por plano e verificação de usuário

## Why

Hoje o cliente conecta o Telegram com o **próprio bot** (`botToken` + `chatId`) e o Discord com o **próprio webhook**. O
produto prometido é outro: o cliente cadastra só as chaves de API dos marketplaces e o SIL faz o resto com as
automações, publicando pelos **bots do SIL**. O bot do SIL já existe (`modules/telegram-bot`, `modules/discord-bot`), mas
só vincula conta e responde comandos: não publica no grupo do cliente, não mostra link de acesso no produto e não
explica a quem não tem cadastro como entrar. Além disso, o texto do site diz que os links de afiliado são "gerados pelas
APIs oficiais das lojas", o que é falso para a maioria dos providers (a maioria só monta a URL com a tag do usuário).

## O que muda

1. **Padrão = bot do SIL.** O cliente adiciona o bot ao grupo/canal e prova que é admin dele; o backend publica com o
   token da plataforma. Nenhum token do cliente é pedido.
2. **Bot próprio só por plano.** Flag `Plan.allowOwnBot` (padrão `false`). Sem a flag, `botToken`/`webhookUrl` próprios
   são recusados (403) em conexões novas. Conexões próprias já existentes continuam funcionando.
3. **O bot sabe quem tem cadastro.** Quem fala com o bot sem conta vinculada recebe o caminho de cadastro/vínculo e nada
   mais; ações em nome do usuário exigem conta vinculada e e-mail verificado.
4. **Links dos bots no produto.** `/bots/telegram` e `/bots/discord` mostram o link do bot e como adicioná-lo; o
   o WhatsApp já funciona pelo sistema e **não é alterado** (decisão do dono).
5. **Texto verdadeiro sobre links de afiliado.** "Facilitamos o processo de criar o link com as integrações oficiais de
   cada loja; você cadastra suas chaves/tag." Sem promessa de venda nem de comissão.

## O que NÃO muda

- Regras do WhatsApp em grupos (BR-CHAN-016/017/018) e o envio assistido (BR-CHAN-014).
- Providers de marketplace e a geração do link (só o texto).
- Valores comerciais dos planos: a spec cria a flag; **qual plano a recebe é do dono**.

## Segurança (riscos tratados)

- Publicar com o token da plataforma em chat arbitrário seria abuso do bot: a conexão só nasce depois de o usuário
  vinculado provar ser **admin** do chat (`getChatMember` no Telegram; permissão de gerenciar servidor no Discord).
- Um chat só pode ser vinculado a um usuário (índice único); o bot removido do chat revoga a conexão (`my_chat_member`).
- O código de conexão é de uso único, curto (15 min), amarrado ao usuário que o gerou (mesmo padrão do BR-CHAN-001).
- Resposta a não cadastrado não devolve nenhum dado de conta (anti-enumeração) e tem limite de taxa.
- O token da plataforma nunca é gravado na conexão nem devolvido pela API.

## Capabilities

`platform-bot-channels`, `own-bot-plan-gate`, `bot-user-verification`, `bot-links-in-ui`, `affiliate-copy-truthfulness`.

## Impact

Backend (`telegram-bot`, `discord-bot`, `automation`, `shared/plan-access`, schema + migration aditiva), frontend
(`components/bots`, `components/automations`, `messages/*.json`), docs (`SOCIAL_CHANNELS.md`, catálogo). BR novas:
BR-CHAN-019 a BR-CHAN-023.

## Decisões do dono (padrão adotado até resposta)

1. Qual plano recebe `allowOwnBot`: **nenhum** (flag só no schema; o dono liga por plano no painel/seed).
2. Conexões próprias existentes: **mantidas** (grandfathering); só as novas são bloqueadas.
3. Discord publica por REST com o token do bot do SIL; o webhook próprio só com a flag.
4. E-mail não verificado vincula o bot: **não**.
5. Plano FREE: vincula a conta no bot, mas não conecta chat (403 do plano, BR-CHAN-015).
6. Convite do Discord: usa `DISCORD_INVITE_URL`; se vazia, monta o OAuth2 com `DISCORD_APPLICATION_ID`.
