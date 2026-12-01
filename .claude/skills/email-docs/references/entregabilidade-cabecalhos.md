# Cabeçalhos de descadastro e regras de entregabilidade

Lido em 2026-11-30. Fontes:
- https://www.rfc-editor.org/rfc/rfc2369.html (List-Unsubscribe)
- https://www.rfc-editor.org/rfc/rfc8058.html (One-Click)
- https://support.google.com/a/answer/81126 e https://support.google.com/a/answer/14229414 (Google)
- https://techcommunity.microsoft.com/blog/microsoftdefenderforoffice365blog/strengthening-email-ecosystem-outlook%E2%80%99s-new-requirements-for-high%E2%80%90volume-senders/4399730
- https://nodemailer.com/message/list-headers

## List-Unsubscribe (RFC 2369)
- Valor: uma ou mais URLs entre `<` e `>`, separadas por vírgula; a URL mais à esquerda que o cliente suporta é a preferida. Exemplo da RFC: `<http://host/list.cgi?cmd=unsub&lst=list>, <mailto:list-request@host.com?subject=unsubscribe>`.
- Os campos `List-*` "só devem ser gerados por listas de e-mail, não por usuários finais" (seção 3).
- A RFC exige que o usuário possa confirmar a ação antes de executada (seção 5).

## One-Click (RFC 8058)
- Exatamente um `List-Unsubscribe` e um `List-Unsubscribe-Post`; o segundo contém só `List-Unsubscribe=One-Click`.
- O `List-Unsubscribe` deve ter um URI HTTPS (pode ter também mailto). O URI identifica destinatário e lista, para concluir sem intervenção.
- A mensagem DEVE ter assinatura DKIM válida e os dois cabeçalhos em `h=`.
- O remetente não deve responder o POST com redirecionamento HTTPS e deve ter infraestrutura para tratar o POST.
- O receptor envia POST HTTPS com `List-Unsubscribe=One-Click` no corpo (`multipart/form-data` de preferência; `application/x-www-form-urlencoded` também), sem cookies nem autorização, e não faz isso sem consentimento do usuário.
- Segurança: o URI deve ter componente opaco e difícil de forjar, verificado pelo servidor.

## Google (remetente em massa: mais de 5.000 por dia para Gmail pessoal)
- Marketing e promocional exigem one-click (os dois cabeçalhos) e link de descadastro visível no corpo.
- Mensagem transacional (reset de senha, confirmação de reserva, confirmação de formulário) fica fora da exigência de one-click.
- Honrar o pedido em até 48 horas. mailto e link comum "não atendem" a exigência de one-click.
- O URL do `List-Unsubscribe` deve ser HTTPS (um).
- Sem one-click, o Gmail não rejeita só por isso, mas a mensagem fica mais sujeita a denúncia; spam acima de 0,3%, DMARC ausente e descadastro não honrado tiram o suporte de entrega.
- Postmaster Tools mostra taxa de spam, autenticação e reputação.

## Microsoft (Outlook.com, mais de 5.000 por dia)
- Recomenda: `From` ou `Reply-To` válido e que aceite resposta; marketing com link de descadastro funcional; remover endereços inválidos com regularidade; assunto fiel e cabeçalhos não enganosos; destinatários que consentiram.

## Texto alternativo
- As páginas lidas do Google e da Microsoft não exigem parte `text/plain`; exigem formato RFC 5322 (Google). Mandar `text` e `html` juntos é prática do SIL, não regra citada nestas fontes.

## Não verificado
- Que "parte texto" melhore entrega: nenhuma fonte oficial lida afirma isso.
- Se o Gmail trata aviso de status por inscrição confirmada como "subscribed message" (a página 81126 diz "marketing e mensagens assinadas"; a FAQ 14229414 diz só "marketing e promocional"). As duas páginas divergem; decisão de classificar o aviso de status fica com o dono.
- Prazo de 48 h: a página 81126 não traz o prazo; ele vem da FAQ e aparece como recomendação e, na tabela de aplicação, como requisito.
- Outras caixas (Yahoo, UOL, Terra, Locaweb) não foram lidas.
