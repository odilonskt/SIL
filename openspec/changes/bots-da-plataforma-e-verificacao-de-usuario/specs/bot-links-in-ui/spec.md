## ADDED Requirements

### Requirement: Links dos bots visíveis no produto (BR-CHAN-022)

O sistema SHALL mostrar o link de acesso de cada bot da plataforma onde o usuário conecta canais. O backend SHALL montar
os links a partir do ambiente (`TELEGRAM_BOT_USERNAME`; `DISCORD_INVITE_URL` ou OAuth2 com `DISCORD_APPLICATION_ID`) e o
frontend SHALL só exibir o que a API devolver.

#### Scenario: Telegram configurado
- **WHEN** `TELEGRAM_BOT_USERNAME` está definido
- **THEN** `/bots/telegram` mostra `https://t.me/<username>` e os passos: adicionar ao grupo como admin e enviar `/conectar CÓDIGO`

#### Scenario: Discord com convite configurado
- **WHEN** `DISCORD_INVITE_URL` está definida
- **THEN** `/bots/discord` mostra esse link e os passos de conexão

#### Scenario: bot não configurado
- **WHEN** a instância não tem o bot configurado
- **THEN** a tela diz que o bot ainda não está disponível, sem link quebrado

#### Scenario: plano com bot próprio
- **WHEN** o plano do usuário tem `allowOwnBot=true`
- **THEN** o formulário de token/webhook próprio aparece como opção avançada; sem a flag ele não aparece
