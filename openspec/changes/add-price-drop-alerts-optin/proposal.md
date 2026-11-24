## Why

Quem compra quer saber quando um produto que olhou baixa de preço, e o afiliado ganha uma lista própria de pessoas
interessadas. Isso só é permitido com consentimento: nada de lista comprada, scraping ou mensagem para quem não pediu.
No WhatsApp Oficial a mensagem iniciada pela empresa fora da janela de 24 h exige template aprovado pela Meta e
opt-in registrado; sem isso o número é restrito (o que já aconteceu com a conta de teste).

## What Changes

- Modelo de inscrição: quem se inscreve (pelo link rastreado do afiliado ou bot em chat individual) autoriza receber
  aviso de queda de **um** produto, com canal, data e texto do consentimento guardados.
- Job que compara o preço atual (via `validateProductUrl`, falha aberta) com o preço de referência da inscrição e envia
  no máximo um aviso por inscrição, por canal oficial: Telegram/Discord em chat individual, WhatsApp Oficial com
  template aprovado dentro das regras da Meta.
- Toda mensagem traz como sair ("PARAR" ou botão), e o descadastro vale na hora. Sem inscrição ativa, nada é enviado.
- Cota: o aviso conta como publicação do afiliado? **Em aberto, decisão do dono**, junto com o custo de conversa do
  WhatsApp repassado ou não.

## Capabilities

### New Capabilities
- `price-drop-alerts-optin`: inscrição com consentimento, aviso único por queda e descadastro imediato.

### Modified Capabilities
Nenhuma.

## Impact

- Nova tabela de inscrições (migração nova, expand-only), job BullMQ idempotente, templates WhatsApp (criar e enviar
  para aprovação com `templates_*` da Coexy), LGPD em `SECURITY_AND_COMPLIANCE.md`, e tela de gestão de inscritos.
- Depende de um canal WhatsApp Oficial ativo para o caminho do WhatsApp; Telegram/Discord não dependem.
