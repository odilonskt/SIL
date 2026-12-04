# SPF, DKIM, DMARC e alinhamento

Lido em 2026-11-30. Fontes (WebFetch lê só os primeiros 100 mil caracteres de cada RFC):
- SPF: https://www.rfc-editor.org/rfc/rfc7208.html (Proposed Standard; atualizada pelas RFCs 7372, 8553, 8616)
- DKIM: https://www.rfc-editor.org/rfc/rfc6376.html (Internet Standard, STD 76; atualizada pelas 8301, 8463, 8553, 8616) e https://www.rfc-editor.org/rfc/rfc8301.html
- DMARC: https://www.rfc-editor.org/rfc/rfc9989.html (Standards Track; obsoleta a RFC 7489 e a 9091) e https://www.rfc-editor.org/info/rfc7489 (aviso: obsoleta, substituída pelas RFCs 9989, 9990 e 9991)
- Google: https://support.google.com/a/answer/81126 ; Microsoft: https://techcommunity.microsoft.com/blog/microsoftdefenderforoffice365blog/strengthening-email-ecosystem-outlook%E2%80%99s-new-requirements-for-high%E2%80%90volume-senders/4399730

## SPF (RFC 7208)
- Identidades checadas: MAIL FROM (return-path) e HELO. O cabeçalho `From` não é uma identidade do SPF.
- Um registro SPF por nome; mais de um dá `permerror` (seções 3 e 4.5).
- Limite de 10 termos que geram consulta DNS: `include`, `a`, `mx`, `ptr`, `exists`, `redirect` (4.6.4); acima disso `permerror`. Consultas "void" (sem resposta): limite recomendado 2.
- Qualificadores: `+` pass (padrão), `-` fail, `~` softfail, `?` neutro. Sem mecanismo que case e sem `redirect`, o resultado é neutro.
- Encaminhamento e listas de e-mail reescrevem o MAIL FROM e quebram o SPF (2.2).

## DKIM (RFC 6376 e 8301)
- Tags da assinatura: `d=` (domínio), `s=` (seletor), `h=` (cabeçalhos assinados), `bh=` (hash do corpo), `b=` (assinatura), `c=` (canonização, padrão `simple/simple`), `l=` (tamanho do corpo; limitar deixa texto acrescentado passar).
- A chave pública fica em `<seletor>._domainkey.<domínio>` (TXT).
- O cabeçalho `From` DEVE estar em `h=` (5.4).
- `d=` não precisa casar com o `From`; quem exige isso é o DMARC (3.11 da RFC 6376).
- RFC 8301: `rsa-sha1` não pode ser usado para assinar nem verificar; quem assina DEVE usar RSA de pelo menos 1024 bits e DEVERIA usar 2048; verificador deve aceitar de 1024 a 4096. A RFC 6376 original dizia 512 a 2048 no verificador (atualizada).
- Google exige chave de pelo menos 1024 bits e recomenda 2048.

## DMARC (RFC 9989, que substituiu a 7489)
- Registro TXT em `_dmarc.<domínio>`. Procura primeiro o domínio do `From`; sem registro, o domínio organizacional (agora por "DNS Tree Walk", no máximo 8 consultas, no lugar da Public Suffix List).
- Passa se SPF ou DKIM passar com o identificador alinhado ao domínio do `From`. Basta um.
- Alinhamento: relaxado (`r`, padrão) compara o domínio organizacional (`news.exemplo.com.br` alinha com `exemplo.com.br`); estrito (`s`) exige domínio idêntico. `adkim` vale para DKIM (`d=`), `aspf` para SPF (MAIL FROM).
- Tags atuais (4.7): `v`, `p` (`none`, `quarantine`, `reject`), `sp`, `np` (subdomínio inexistente, novo), `adkim`, `aspf`, `rua`, `ruf`, `t` (`y`/`n`, modo de teste; não afeta os relatórios), `psd`, `fo`. Tag desconhecida é ignorada.
- `pct` saiu na RFC 9989 (o Apêndice A.6 se chama "Removal of the pct tag"; o corpo não foi lido). Receptores antigos podem ainda aplicar `pct`.
- Relatórios: agregados (`rua`) na RFC 9990, por mensagem (`ruf`) na RFC 9991. Se o endereço de relatório for de outro domínio, a verificação é pelo registro `<domínio>._report._dmarc.<host>` (regra da RFC 7489, seção 7.1; a 9989 não foi relida nesse ponto).

## Requisitos de grandes remetentes
- Google (fonte 81126): mais de 5.000 mensagens por dia para contas Gmail pessoais (desde 1º/fev/2024). Todos: SPF ou DKIM, PTR direto e reverso, TLS, formato RFC 5322, taxa de spam abaixo de 0,3% (meta 0,10%). Em massa: SPF e DKIM, DMARC (pode ser `p=none`), `From` alinhado ao domínio do SPF ou do DKIM. O volume conta no domínio primário, subdomínios somados, e a condição de remetente em massa é permanente (FAQ https://support.google.com/a/answer/14229414).
- Microsoft (Outlook.com: hotmail.com, live.com, outlook.com): mais de 5.000 e-mails por dia; SPF e DKIM devem passar; DMARC no mínimo `p=none` e alinhado a SPF ou DKIM (de preferência os dois). Após 5/mai/2025 mensagens fora do padrão vão para o lixo eletrônico; a rejeição (`550 5.7.515`) está prevista, sem data.

## Não verificado
- Corpo do Apêndice A.6 e o Apêndice C da RFC 9989 (a mudança de `pct` para `t` é inferência da lista de tags, não leitura do apêndice) e a seção de relatório externo na 9989.
- Se o provedor de envio escolhido (issue #161) assina DKIM com o domínio do `From` e usa return-path alinhado; sem isso o DMARC pode falhar mesmo com SPF e DKIM "pass".
- Parte final das RFCs 7208, 6376 e 9989 (acima de 100 mil caracteres) não lida; forwarding e ARC (RFC 8617) não lidos.
