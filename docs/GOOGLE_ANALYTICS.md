# Google Analytics 4

Regra: BR-SEC-019. Código: `packages/frontend/src/lib/ga.ts`.

## Ligar

1. Crie a propriedade GA4 e um fluxo de dados Web; copie o ID da métrica (`G-...`).
2. No GitHub, crie a variável de repositório `GA_ID` com esse valor (o deploy a usa como `NEXT_PUBLIC_GA_ID`).
3. Publique o frontend. Sem a variável, nada do GA é carregado.

## Pelo Google Tag Manager

Variável de repositório `GTM_ID` (`GTM-...`). Com ela o GA4 direto é ignorado, e o contêiner precisa de, no painel:

1. **Etiqueta do Google** com o `G-...`, parâmetro `send_page_view = false`.
2. **Evento do GA4** disparado por **evento personalizado** `page_view`, `sign_up`, `begin_checkout` e `purchase`, com os
   parâmetros da tabela abaixo lidos da camada de dados (em especial `page_location`, que já vem sem dados pessoais).
3. **Enviar/Publicar** o contêiner. Sem publicar, nada é medido.

O aviso de cookies só cita o Google Analytics: não acrescente no contêiner etiquetas de outra finalidade (anúncios,
outras ferramentas) sem mudar o aviso e a política. HTML personalizado é bloqueado pela CSP do site.

## Ajustes na propriedade (feitos no painel do GA, não no código)

- Fluxo de dados → **Medição otimizada: desligar**. Ligada, ela envia sozinha cliques de saída (com o link completo) e
  trocas de página, além dos eventos abaixo.
- Coleta de dados → **Google Signals: desligado**.
- Coleta de dados (e na etiqueta do Google) → **dados fornecidos pelo usuário: desligado**. Com a coleta automática
  ligada, a etiqueta lê e-mail, telefone e endereço das telas, o que o aviso de cookies diz que não acontece.
- Retenção de dados → **2 meses** (ou até 14, se precisar de comparação anual).
- Administrador → aceitar os **Termos de Processamento de Dados**.

## Eventos

Registro dos eventos. Base legal de todos: consentimento (LGPD art. 7, I). Retenção: a da propriedade (2 meses).
Responsável: o dono. Nenhum leva nome, e-mail, id de usuário, texto escrito pela pessoa ou link de produto. Todos levam
`page_location`, `page_referrer` e `is_ai_referred`.

| Evento | Quando | Parâmetros | Para quê |
| --- | --- | --- | --- |
| `page_view` | cada navegação, fora de `/admin` e `/staff` | — | telas usadas e origem das visitas |
| `sign_up` | cadastro por e-mail concluído | `method` | conversão de cadastro |
| `begin_checkout` | clique em assinar | `value`, `currency`, `items` (plano e preço) | conversão para pagamento |
| `purchase` | pagamento confirmado pela API, uma vez por transação | `value`, `currency`, `transaction_id` | receita por origem |
| `generate_promotion` | promoção gerada | — | ativação |
| `publish_post` | publicação aceita pela API | — | uso |
| `schedule_post` | agendamento aceito pela API | — | uso |
| `connect_channel` | canal conectado | `channel_type` | ativação |
| `connect_marketplace` | ID ou chaves de loja salvos | `marketplace` | ativação |
| `ai_chat_message` | mensagem aceita pelo assistente | — | uso |

A lista no código (`GA_EVENTS` em `lib/ga.ts`) é a única que pode sair; parâmetro fora dela é descartado.

Não medido: cadastro por login social e renovações automáticas (não há navegador), `view_item` e `add_to_cart` (não há
carrinho; a visita a `/precos` já é um `page_view`), plano do usuário e modelo usado (identificariam a conta).
Telegram e Discord só contam se a tela de Bots for fechada depois de a conexão aparecer. `purchase` não leva o plano.

## No painel (o código não faz)

- **Conversões (eventos principais):** `sign_up`, `generate_promotion`, `purchase`.
- **Grupo de canais "Indicação de IA":** origem que corresponda a
  `chatgpt\.com|chat\.openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com`, acima de
  "Referral". Orgânico, pago, social e direto vêm do padrão.
- **Referências a ignorar:** `mercadopago.com.br` e `mercadopago.com`, para a volta do pagamento não virar origem.
- **Search Console:** verificar o domínio e vincular à propriedade.
- **Relatórios:** aquisição por grupo de canais, páginas de entrada com conversão, funil de `page_view` a `purchase`,
  e um alerta de queda de tráfego orgânico e de `sign_up`. Painéis só com acesso por pessoa, sem link público.
