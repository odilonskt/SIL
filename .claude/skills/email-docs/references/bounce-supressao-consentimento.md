# Bounce, reclamação, supressão, consentimento e LGPD

Lido em 2026-11-30. Fontes:
- https://www.rfc-editor.org/rfc/rfc3463.html (códigos de status estendidos)
- https://nodemailer.com/errors
- https://docs.aws.amazon.com/ses/latest/dg/send-email-concepts-deliverability.html e https://docs.aws.amazon.com/ses/latest/dg/sending-email-suppression-list.html (doc do fornecedor Amazon SES, usada só como exemplo de prática; o SIL ainda não escolheu o provedor, issue #161)
- https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm (LGPD)

## Códigos de status (RFC 3463)
- Formato `classe.assunto.detalhe`. Classe 2 sucesso; 4 falha transitória persistente (pode dar certo depois); 5 falha permanente ("não deve ser resolvida reenviando do mesmo jeito").
- `X.1.1` endereço de destino inexistente (só permanente); `X.2.2` caixa cheia (tratar como transitória); `X.7.x` política ou segurança (X.7.1 remetente não autorizado).
- No nodemailer: `err.responseCode`, `err.response`, `err.permanent` (ver nodemailer-smtp.md).

## Bounce e reclamação (conceitos, doc do Amazon SES)
- Bounce duro: falha persistente (caixa não existe). Não repetir envio a esse endereço. Bounce mole: temporário (caixa cheia, limite de conexões, timeout); o provedor tenta de novo.
- Bounce pode ser síncrono (resposta durante a conversa SMTP) ou assíncrono (aceito e depois devolvido). O SIL só vê o síncrono, porque o erro volta do `sendMail`.
- Reclamação: o destinatário marca como spam; o provedor de caixa devolve por feedback loop (se existir) e o remetente não deve reenviar. O Gmail não repassa reclamações ao SES (nota da página de supressão).
- Só bounce duro conta na taxa de bounce do SES. Taxa de spam do Gmail: abaixo de 0,10%, nunca 0,30% (Google, ver entregabilidade-cabecalhos.md).

## Lista de supressão (exemplo SES)
- Entram na lista de conta os endereços com bounce duro e, se configurado, reclamação; envio a endereço suprimido é aceito mas não entregue. Fica até alguém remover.
- A lista do SES diferencia maiúsculas: use a chave exata (no SIL, `normalizeEmail` do backend deixa tudo minúsculo; use-a ao gravar e ao consultar).
- O SIL precisa de lista própria: descadastro e supressão por bounce duro devem ser checados antes de enfileirar, em qualquer provedor.

## LGPD (Lei 13.709/2018) para e-mail de marketing
- Art. 5, XII: consentimento é "manifestação livre, informada e inequívoca" para finalidade determinada.
- Art. 6, I a III: finalidade (propósitos específicos e informados), adequação e necessidade (mínimo necessário).
- Art. 7: o tratamento só pode ocorrer nas hipóteses listadas: I consentimento; II obrigação legal; V execução de contrato a pedido do titular; IX legítimo interesse do controlador ou de terceiro, exceto onde prevalecerem direitos e liberdades do titular; entre outras (III, IV, VI, VII, VIII, X). Os §§ 1 e 2 aparecem revogados. §5: quem obteve consentimento e precisa compartilhar dados com outros controladores deve obter consentimento específico para isso.
- O artigo 7 não diz "e-mail de marketing exige consentimento" nem proíbe o legítimo interesse para marketing: ele lista as bases. Escolher a base de cada envio (e documentar) é decisão do controlador e do encarregado; confirmar com advogado.
- Art. 8: consentimento "por escrito ou outro meio que demonstre a manifestação de vontade"; ônus da prova é do controlador (§2); revogável a qualquer momento, "por procedimento gratuito e facilitado" (§5). Art. 18, IX dá o direito de revogação.
- Art. 9, §1: consentimento é nulo se a informação for enganosa, abusiva ou não apresentada de forma clara e prévia. Art. 9: finalidade, identificação e contato do controlador e direitos do art. 18 devem ser informados.
- Art. 10: legítimo interesse só para "finalidades legítimas, a partir de situações concretas"; só dados "estritamente necessários" (§1); transparência (§2); a ANPD pode pedir relatório de impacto (§3). Inclui "apoio e promoção de atividades do controlador" (I).
- Art. 18, §2: o titular pode se opor a tratamento feito sem consentimento, em caso de descumprimento da lei.
- Mais em `lgpd-docs`.

## Não verificado
- Regulamentação da ANPD sobre marketing e prazo de atender descadastro: não lida. O texto do art. 7 não fixa prazo para descadastro.
- Se o provedor do SIL entrega eventos de bounce e reclamação (webhook, SNS, API) e em qual formato: depende da issue #161.
- Limiares de bounce e reclamação do SES (nesta leitura a página não trouxe números); limiares do provedor escolhido ficam a medir.
- RFC 5965 (formato ARF de relatório de abuso) e RFC 3464 (DSN) não foram lidas.
- A segunda metade do texto da LGPD (acima de 100 mil caracteres, a partir do art. 18 mais adiante) não foi lida.
