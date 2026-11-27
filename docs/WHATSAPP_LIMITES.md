# WhatsApp: o que a API oficial permite e o modo assistido

Verificado em 2026-11-14. Regra do projeto (`CLAUDE.md`): toda integração usa API oficial; quando a API não
alcança o caso, registramos o limite em vez de construir um contorno. Este é o registro do WhatsApp (issue #176,
change OpenSpec `whatsapp-modo-assistido`).

## Pode, não pode, depende

| Caso                                                           | Situação                                                                                                                                                                                                                                                   | Fonte                                                                                                                                              |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mensagem para **um número** que optou por receber (Cloud API)  | Pode. É o `WhatsAppPublisher` (plataforma `WHATSAPP`)                                                                                                                                                                                                      | Cloud API, `POST /<PHONE_NUMBER_ID>/messages`                                                                                                      |
| Postar nos **grupos que o afiliado já tem**                    | Não pode. A Groups API não entra em grupo existente                                                                                                                                                                                                        | [Groups API](https://developers.facebook.com/documentation/business-messaging/whatsapp/groups)                                                     |
| Grupos **criados pela empresa** via Groups API                 | Depende. Exige conta Official Business Account (OBA); no máximo 8 participantes por grupo; entrada só por link de convite; até 10.000 grupos por número; aceita texto e mídia; sem mensagens interativas; não funciona com número do app WhatsApp Business | [Groups API](https://developers.facebook.com/documentation/business-messaging/whatsapp/groups)                                                     |
| Postar em **canais** do WhatsApp                               | Não encontrei documentação oficial de publicação em canais. A documentação oficial que achei é só de leitura, pela Content Library (ferramenta de pesquisa, sem envio). Os serviços que oferecem publicação em canais automatizam o WhatsApp Web           | [Content Library, atualização de canal](https://developers.facebook.com/docs/content-library-and-api/content-library-api/guides/wa-channel-update) |
| Mensagem pronta pelo **link "clique para conversa"** (`wa.me`) | Pode. `https://wa.me/?text=<texto codificado em URL>` abre o WhatsApp do usuário com a lista de conversas para ele escolher o grupo e enviar. Leva só texto                                                                                                | [Central de Ajuda do WhatsApp](https://faq.whatsapp.com/5913398998672934)                                                                          |

Conclusão: grupos de divulgação costumam ter centenas de membros e já existem, então a Groups API (8 participantes,
grupos criados pela empresa) não serve a esse caso. O caminho permitido para grupos que o afiliado já administra é o
modo assistido. A frase sobre canais é "não encontrei documentação oficial de publicação", não "não existe API":
se a Meta publicar uma, esta página muda.

## Modo assistido

Plataforma `WHATSAPP_ASSISTED` ("WhatsApp (envio assistido)"). A conexão tem só um rótulo (ex.: "Grupo Ofertas Tech")
e nenhuma credencial (o backend grava `{}` criptografado). O publisher dela não chama API nenhuma.

1. Ao disparar um post, o destino assistido não vira `SENT`: vira `ASSISTED`, e o post fica `ASSISTED` enquanto
   houver destino assistido pendente.
2. O detalhe do post (`GET /automation/posts/:id`) traz, nesse destino, `assisted: { text, waMeUrl }`: o texto final
   (com o link rastreável do destino) e o deep link `https://wa.me/?text=<texto codificado>`.
3. O usuário abre o link, escolhe o grupo no próprio WhatsApp e envia.
4. `POST /automation/posts/:id/targets/:targetId/confirm-sent` move o destino para `SENT`. Com todos os destinos
   `SENT`, o post fecha `SENT`.

Limites do modo assistido:

- **`wa.me?text=` só leva texto.** A imagem do post não vai pelo link. A tela deve oferecer copiar ou baixar a
  imagem para o usuário anexar (issue de frontend).
- **"Enviado" é declaração do usuário.** O sistema não sabe se a mensagem chegou ao grupo; `SENT` num destino
  assistido significa "o dono confirmou". Relatórios e a interface devem dizer isso.
- URLs perto de 4096 caracteres podem ser truncadas por alguns navegadores de desktop; a tela também oferece "Copiar".
- Não há "descartar": um destino assistido sem confirmação fica `ASSISTED`.
- Conta na cota de publicações do plano como qualquer outro destino (BR-CHAN-014).

## Baileys (QR Code): grupos que o afiliado já tem (exceção opt-in, 2026-11-18; provedor trocado em 2026-11-27)

O modo assistido não publica sozinho. Para quem quer automação em **grupos existentes**, o dono decidiu abrir **uma
exceção**: WhatsApp por QR Code com a biblioteca Baileys (não oficial), rodando no backend, uma sessão por usuário. Só
por opt-in com termo de risco, só em grupo onde o número é administrador e **só administradores falam**
(**declarado pelo cliente**: o sistema não consegue conferir), e com limites anti-banimento. Tudo em
[ZAPI_WHATSAPP_GRUPOS.md](ZAPI_WHATSAPP_GRUPOS.md). O risco de banimento do número é do cliente e está nos termos
(`/terms`, seção 13).

## Continua fora do projeto, por regra

Nenhuma biblioteca ou serviço de automação não oficial do WhatsApp entra **por conta própria** no projeto:
whatsapp-web.js, venom-bot, WPPConnect, WAHA, Whapi e afins. A **única** exceção é o Baileys dentro do módulo
`modules/zapi`, atrás do aceite do termo de risco; em nenhum outro lugar do código ele pode ser importado. **Ler ou
monitorar conversas de grupos** (o "monitor de grupos" de concorrentes) segue proibido, com ou sem o Baileys.
Verificação (o Baileys aparece no `package.json` do backend, só para o módulo `zapi`):

```bash
grep -rniE "whatsapp-web|venom-bot|wppconnect|waha|whapi" packages/*/package.json
grep -rln "from 'baileys'" packages/backend/src   # só packages/backend/src/modules/zapi/
```

A saída tem de ser vazia.
