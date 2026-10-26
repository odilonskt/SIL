# telegram-bot

Bot oficial da plataforma no Telegram. Dois conjuntos de capacidade:

1. **Vínculo de conta + utilitários** (`telegram-bot.service.ts`): `/vincular`, `/confirmar`, `/desvincular`, `/gerarlink`, `/stats`, e detecção automática de link em grupo — já existiam antes desta mudança.
2. **Assistente conversacional** (`telegram-product-wizard.service.ts`, classe separada por SRP): `/montarproduto` e `/divulgar` — um fluxo de várias mensagens, com estado guardado em `TelegramConversationState` (uma linha por usuário, upsert).

## Por que uma classe separada pro assistente

`TelegramBotService` cuida de roteamento de comando e vínculo de conta — um motivo de mudar. O assistente conversacional é uma máquina de estados com regra própria (sugestão de produto, divulgação) — outro motivo de mudar. Separar evita que `TelegramBotService` vire um "god service" conforme mais assistentes forem adicionados no futuro.

## `/montarproduto` — sugerir um produto novo

Produtos são um **catálogo compartilhado** (sem dono) — `ProductsService.create()` é ação de admin e já nasce `APPROVED`. `/montarproduto` chama `ProductsService.suggest()` (mesma validação, service único — sem duplicar a regra), que sempre cria com `status: PENDING` e `suggestedByUserId`, pendente de aprovação de um admin (RN04 continua valendo, nenhuma via de bypass nova).

Passos (um por mensagem, qualquer um cancelável com `/cancelar`):
1. Nome do produto
2. Descrição
3. Categoria (nome exato, lista mostrada antes)
4. URL do produto — se o marketplace for reconhecido pelo host (mesma lista de padrões do fluxo de grupo), pula direto pra criação; senão pergunta o marketplace por nome

Ao final: cria o `Product` (PENDING) e, em seguida, o `AffiliateLink` via `AffiliateLinksService.create()` (mesmo service do painel e do `/gerarlink` — reaproveitado, não duplicado). Falha ao gerar o link não desfaz o produto já criado; o usuário recebe a mensagem de erro real (via `telegramFriendlyErrorMessage`, não um texto genérico) e pode tentar de novo com `/gerarlink` depois de aprovado.

Quando um admin aprova ou rejeita (`ProductsService.approve`/`reject`), quem sugeriu recebe uma `Notification` in-app (`PRODUCT_APPROVED`/`PRODUCT_REJECTED`) — não um push proativo no Telegram; o usuário confere rodando `/divulgar` quando quiser.

## `/divulgar` — publicar um post de divulgação

1. Lista os `AffiliateLink` do usuário cujo produto já está `APPROVED` (se nenhum, orienta a usar `/montarproduto` ou `/gerarlink` primeiro)
2. Lista as `SocialConnection` ativas do usuário (se nenhuma, orienta a conectar um canal no painel)
3. Pede o texto da mensagem
4. Chama `SalesPostsService.create()` — **o mesmo service do painel**, que já revalida tudo de novo (posse do link, produto aprovado, posse e status das conexões) antes de criar o post. O wizard só coleta a escolha do usuário; nenhuma regra de autorização é decidida aqui, só no service.

## Segurança

- Todo comando do assistente exige conta vinculada (`requireLinkedUser`) — a identidade de quem fala com o bot vem de `User.telegramChatId` lido do banco, nunca de uma claim do próprio update do Telegram.
- Texto livre só é interpretado pelo assistente quando existe uma `TelegramConversationState` pra aquele usuário — sem estado ativo, mensagem solta em chat privado é ignorada (mesmo comportamento silencioso já usado no fluxo de grupo).
- `suggest()` não aceita `status` do chamador (vem fixo em `PENDING`) — um usuário não pode se autoaprovar pelo bot.
- `/divulgar` não reimplementa nenhuma checagem de posse — reaproveita `SalesPostsService.create()`, que já é testado e usado pelo painel.

## Testado em

`telegram-product-wizard.service.spec.ts` — fluxo completo de `/montarproduto` (nome→descrição→categoria→URL reconhecida, e o caminho de marketplace manual), categoria não encontrada, `/divulgar` sem link aprovado, fluxo completo de `/divulgar`, e escolha de número fora da faixa.
