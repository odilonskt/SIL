# Configurar Bots Telegram e Discord

Guia passo-a-passo para conectar seus bots pessoais de Telegram e Discord ao Feedback Pro.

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

### Passo 3: Conectar no Feedback Pro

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
6. Nomeie como "Feedback Pro"
7. Copie a **URL do Webhook** (formato: `https://discord.com/api/webhooks/123456789/ABCdefg123XYZ...`)

### Passo 2: Permissões do Webhook

Certifique-se de que o webhook tem permissão para:
- ✅ Enviar mensagens
- ✅ Incorporar links (para rich embeds)
- ✅ Anexar arquivos (se necessário)

### Passo 3: Conectar no Feedback Pro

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

## 📚 Referências

- [Documentação Telegram Bot API](https://core.telegram.org/bots/api)
- [Documentação Discord Webhooks](https://discord.com/developers/docs/resources/webhook)
- [Feedback Pro Docs](https://docs.feedbackpro.local)
