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

Base legal de todos: consentimento (LGPD art. 7, I). Nenhum leva nome, e-mail ou id de usuário.

| Evento | Quando | Parâmetros | Para quê |
| --- | --- | --- | --- |
| `page_view` | cada navegação, fora de `/admin` e `/staff` | `page_location` e `page_referrer` sem dados pessoais | telas usadas e origem das visitas |
| `sign_up` | cadastro por e-mail concluído | `method` | conversão de cadastro |
| `begin_checkout` | clique em assinar | `value`, `currency` | conversão para pagamento |
| `purchase` | pagamento confirmado pela API, uma vez por transação | `value`, `currency`, `transaction_id` | receita por origem |

Evento novo só entra com uma linha nesta tabela.

Não medido: cadastro por login social e renovações automáticas (não há navegador presente).
