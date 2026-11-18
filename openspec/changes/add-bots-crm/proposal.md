## Why

O admin precisa entregar bots aos usuários e cada usuário precisa administrar o próprio bot. Hoje (lido no código):

- `SocialConnection` (`schema.prisma:764`) é a entidade do bot/canal: `userId`, `platform`, `label`, `credential`
  (criptografada por `CredentialCryptoService`), `isActive`. Não há como saber **quem cadastrou** o bot nem se ele foi
  entregue pelo admin.
- `GET /automation/connections/admin` (`social-connections.controller.ts:33`, `@Roles('ADMIN')`) e a tela
  `/admin/bots` (`components/bots/bots-admin-page.tsx`) só **listam** os bots e o log de publicações. O admin não cria,
  não atribui, não pausa e não revoga.
- O dono do bot pode trocar a credencial (`PUT /automation/connections/:id`) e apagar o bot
  (`DELETE`, bloqueado só se houver envio agendado ou campanha ativa). Para um bot entregue pelo admin isso quebraria o
  acordo: o usuário nunca vê o token, então também não pode trocá-lo nem removê-lo.
- O `UpdateSocialConnectionDto` aceita `credential`, e o `PlanFeatureGuard` exige plano com automação para o usuário
  usar as rotas de conexão.

## What Changes

CRM de bots em duas pontas, com **duas formas de entrega** (decisão do dono, 2026-11-18):

1. **Admin cria e atribui**: o admin cadastra o bot (plataforma, rótulo, credencial) já vinculado a um usuário. A
   credencial é criptografada ao gravar e **nunca** volta em resposta nenhuma, nem para o admin depois do cadastro.
2. **Admin libera uma vaga, usuário conecta**: o admin cria uma vaga (`BotSlot`) para um usuário e uma plataforma; o
   usuário conecta a **própria** credencial pelo fluxo que já existe (Z-API para WhatsApp, webhook do Discord, token do
   Telegram) e a vaga vira uma `SocialConnection` dele.

Operações do admin sobre qualquer bot: listar com filtros (usuário, plataforma, status, origem), criar/atribuir,
reatribuir, pausar e retomar, trocar credencial, revogar. Toda ação gera `AuditLog`.

Operações do usuário sobre o **seu** bot: ver (sem credencial), renomear, pausar e retomar, ver status e os logs do
próprio bot, conectar a vaga recebida. Sobre bot **entregue pelo admin** o usuário **não** troca credencial nem apaga.

Sem mudança no publisher, na fila de dispatch nem nos bots Telegram/Discord: o CRM só cria e gerencia
`SocialConnection`, que o dispatch já consome e já pula quando `isActive=false`.

**Fora de escopo**: cobrança do bot; novo canal ou publisher; bot sem usuário (bot "da plataforma"); transferir
histórico de posts entre usuários; envio em massa; qualquer integração não oficial além da Z-API, que já é decisão do
dono em PR #564.

**Relação com outras changes**:
- `add-admin-operations-panel` (fase 1, "Serviço e bots"): lê saúde e erros por canal; esta change **escreve**. Mesma
  tela `/admin/bots`, sem duplicar a leitura.
- `fix-cross-user-data-exposure`: toda resposta nova usa `select` explícito (sem `credential`).
- PR #564 (módulo Z-API): a vaga de WhatsApp só fecha quando a Z-API estiver mergeada; até lá a vaga de WhatsApp fica
  indisponível.

## Perguntas abertas (decisão do dono, não do agente)

1. **Teto de bots por plano**: bot entregue pelo admin conta no limite de `PlanAccessService` do usuário? Proposta:
   **não conta** (o admin decidiu entregar), mas bot conectado pelo usuário em vaga conta. Valores de teto são
   comerciais: não mudo sem o dono.
2. **Quem paga/mantém** a instância Z-API de um bot criado pelo admin: a plataforma ou o usuário?
3. **Revogar bot em uso** (envio agendado ou campanha ativa): bloquear com 409 (como hoje) ou cancelar os envios
   pendentes? Proposta: 409, igual ao fluxo atual.
4. **Plano**: `PlanFeatureGuard` só libera as rotas de conexão para os planos Profissional e Agência com assinatura
   ativa. Usuário sem esse plano que recebe bot do admin: vê e administra mesmo assim (proposta: rotas do CRM usam só
   `assertUserActive`, não o guard) ou o admin só atribui a quem tem o plano?
5. **Papéis**: `SUPPORT` e `ANALYST` só leem (proposta). Confirmar.
