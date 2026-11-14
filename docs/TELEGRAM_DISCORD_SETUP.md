# Configurar Bots Telegram e Discord

Guia passo-a-passo para conectar seus bots pessoais de Telegram e Discord ao SIL.

## 📱 Telegram Bot

### Passo 1: Criar o Bot no BotFather

1. Abra o Telegram e procure por **@BotFather**
2. Clique em `/start` e siga as instruções
3. Digite `/newbot`
4. Escolha um nome para o bot (ex: "Meu Bot de Afiliados")
5. Escolha um nome único (username) acabado em `bot` (ex: `meu_bot_afiliado_bot`)
6. Copie o **token** fornecido (formato: `123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11`)

### Passo 2: Encontrar o Chat ID

Para publicar em um grupo ou canal:

**Para grupo privado:**
1. Crie um grupo privado ou use um existente
2. Adicione seu bot ao grupo
3. Configure o bot como administrador
4. Envie uma mensagem qualquer no grupo
5. Acesse: `https://api.telegram.org/bot<SEU_TOKEN>/getUpdates`
6. Procure o `chat_id` na resposta (começará com `-100...`)

**Para grupo público:**
- Use o nome do grupo com `@` como chat_id (ex: `@meu_canal_de_afiliados`)

**Link automático no grupo (liga/desliga):** com o bot no grupo, quem tem conta vinculada e cola a URL de um produto suportado recebe o link de afiliado. Só o **dono ou administrador do grupo** controla isso, escrevendo no grupo `/linkauto desligar`, `/linkauto ligar` ou `/linkauto status`. A confirmação chega no **privado** do administrador (abra antes uma conversa com o bot e envie `/start`). Padrão: ligado.

### Passo 3: Conectar no SIL

1. Acesse **Configurações → Conexões Sociais**
2. Clique em **+ Adicionar Conexão**
3. Selecione **Telegram**
4. Preencha:
   - **Bot Token:** `123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11`
   - **Chat ID:** `-100123456789` ou `@seu_canal`
5. Clique em **Testar Conexão**
6. Se bem-sucedido, clique em **Salvar**

✅ Seu bot está pronto! Agora pode criar campanhas automáticas para Telegram.

---

## 🎮 Discord Webhook

### Passo 1: Criar Webhook no Discord

1. Abra seu servidor Discord
2. Selecione o canal onde deseja publicar
3. Clique em ⚙️ (Configurações do canal)
4. Vá em **Integrações → Webhooks**
5. Clique em **Criar Webhook**
6. Nomeie como "SIL"
7. Copie a **URL do Webhook** (formato: `https://discord.com/api/webhooks/123456789/ABCdefg123XYZ...`)

### Passo 2: Permissões do Webhook

Certifique-se de que o webhook tem permissão para:
- ✅ Enviar mensagens
- ✅ Incorporar links (para rich embeds)
- ✅ Anexar arquivos (se necessário)

### Passo 3: Conectar no SIL

1. Acesse **Configurações → Conexões Sociais**
2. Clique em **+ Adicionar Conexão**
3. Selecione **Discord**
4. Cole a **URL do Webhook**
5. Clique em **Testar Conexão**
6. Se bem-sucedido, clique em **Salvar**

✅ Seu webhook está pronto! Agora pode criar campanhas automáticas para Discord.

---

## 🔒 Segurança

- ✅ Os tokens e webhooks são **criptografados** no banco de dados
- ✅ Nunca são exibidos após o salvamento (apenas o prefixo)
- ✅ Podem ser **revogados** a qualquer momento em Configurações
- ✅ Registrados em **Audit Logs** para compliance

---

## 🚀 Usando em Campanhas

Após conectar bots/webhooks, ao criar uma campanha:

1. Vá em **Campanhas → Nova Campanha**
2. Preencha os detalhes (nome, produtos, etc.)
3. Na seção **Canais**, selecione:
   - ☑️ Telegram (se conectado)
   - ☑️ Discord (se conectado)
4. Configure o agendamento (intervalo, horários)
5. Clique em **Criar Campanha**
6. Ative a campanha com o botão **Ativar**

✅ Suas publicações serão enviadas automaticamente para Telegram e Discord!

---

## ❌ Solução de Problemas

### "Erro: Token de Telegram inválido"
- Verifique se copiou o token **completo** (sem espaços)
- Certifique-se de que o bot foi criado no @BotFather (não é um usuário normal)

### "Erro: Chat ID não encontrado"
- Verifique se o bot é administrador do grupo/canal
- Tente adicionar o bot novamente
- Use `https://api.telegram.org/bot<TOKEN>/getMe` para testar o token

### "Erro: Webhook do Discord inválido"
- Certifique-se de que a URL começa com `https://discord.com/api/webhooks/`
- Verifique se o webhook ainda existe (não foi deletado do Discord)
- Regenere o webhook se necessário

### "Mensagens não estão sendo enviadas"
- Verifique se a **campanha está ativada** (status = ACTIVE)
- Confirme que os **produtos estão aprovados**
- Verifique os **Logs** para ver mensagens de erro específicas

---

## 🤖 Bot de comandos: webhooks de entrada

Além de publicar, o SIL recebe comandos do Telegram (`/vincular`, `/gerarlink`, `/divulgar`...) e do Discord
(`/vincular`, `/logs`). Os endpoints são públicos, mas só aceitam chamadas autenticadas pela própria plataforma.

### Telegram

1. Defina `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` e `TELEGRAM_WEBHOOK_SECRET` (`openssl rand -hex 32`; o
   Telegram só aceita os caracteres `A-Z a-z 0-9 _ -`, de 1 a 256).
2. Registre o webhook com o **mesmo** segredo e receba só mensagens (o SIL só trata `message`):

   ```bash
   curl -sS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
     --data-urlencode "url=https://SEU_DOMINIO/api/v1/telegram-bot/webhook" \
     --data-urlencode "secret_token=${TELEGRAM_WEBHOOK_SECRET}" \
     --data-urlencode 'allowed_updates=["message"]'
   ```

3. Sem o cabeçalho `X-Telegram-Bot-Api-Secret-Token` igual ao segredo, o SIL responde 403 (e 429 depois de 10
   tentativas inválidas do mesmo IP em 15 min).
4. O Telegram repete o update quando a resposta não é 2xx. O SIL ignora a repetição do mesmo `update_id` por 24 h.
5. Webhook e `getUpdates` não funcionam juntos: com o webhook ativo o Telegram não entrega por `getUpdates`.

### Discord

1. No Developer Portal, copie a **Public Key** para `DISCORD_PUBLIC_KEY` e defina `DISCORD_BOT_TOKEN` e
   `DISCORD_APPLICATION_ID` (o SIL registra os comandos ao iniciar).
2. Em **Interactions Endpoint URL**, informe `https://SEU_DOMINIO/api/v1/discord-bot/interactions`.
3. O Discord envia um PING e também assinaturas inválidas de propósito. O SIL responde `PONG` ao PING e **401** à
   assinatura inválida, como a documentação exige; se o endpoint falhar nessas checagens, o Discord remove a URL e
   avisa por e-mail.
4. A resposta inicial a cada interação precisa sair em até 3 segundos.

---

## 📚 Referências

- [Documentação Telegram Bot API](https://core.telegram.org/bots/api)
- [Documentação Discord Webhooks](https://discord.com/developers/docs/resources/webhook)
- [Feedback Pro Docs](https://docs.feedbackpro.local)
