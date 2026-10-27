# Design

## Decisão 1: como garantir "conta local verificada" sem fluxo de verificação de e-mail

Hoje nada no sistema prova que o dono de uma conta por senha controla o e-mail. Alternativas:

| Opção | Prós | Contras |
|---|---|---|
| A. Nunca vincular por e-mail; só vínculo feito logado | Mais simples de raciocinar | Exige criar a tela/rota de vincular logado, que não existe |
| B. Fluxo completo de verificação de e-mail no cadastro | Resolve de vez (também a enumeração no registro) | Muda cadastro, e-mail, frontend; é uma change própria |
| **C. `emailVerifiedAt` + regra nas duas pontas, preenchido por OAuth verificado e por redefinição de senha (escolhida)** | Fecha o pré-sequestro agora, uma coluna nullable, sem fluxo novo | Usuários antigos por senha precisam redefinir a senha uma vez para poder usar login social |

Regra de vínculo: `profile.emailVerified === true` **e** `user.emailVerifiedAt != null`. A redefinição de senha prova a posse do e-mail porque o link só chega à caixa de entrada dele. Isso também recupera a vítima de um pré-sequestro: ela pede "esqueci a senha", o atacante perde a senha e as sessões (o `resetPassword` já apaga as sessões) e a conta passa a estar verificada.

Sem backfill: não há como provar retroativamente a posse do e-mail dos usuários atuais; marcar todos como verificados reabriria o buraco. Quem já tem vínculo OAuth não é afetado (entra pelo caminho "conta já vinculada").

## Decisão 2: vínculos OAuth anteriores no primeiro reset

Se a conta foi criada por Microsoft/Meta (e-mail não afirmado) e o dono verdadeiro faz o reset, o vínculo do atacante continuaria valendo e ele manteria acesso. Por isso, quando `emailVerifiedAt` era nulo no reset, os `OAuthAccount` da conta são apagados na mesma `$transaction`. Custo: um usuário legítimo de Microsoft/Meta que redefine a senha perde o vínculo e, como esses provedores nunca afirmam verificação, não consegue revinculá-lo por e-mail (ele entra com a senha nova). Aceito: segurança prevalece nesse caso raro.

## Decisão 3: onde guardar `state` e o verifier do PKCE

`passport-oauth2` 1.8.0 (`lib/strategy.js:105-113`) aceita `options.store` como objeto. O store padrão de `state: true` exige `req.session` e o projeto não tem `express-session`. Alternativas:

- Adicionar `express-session`: um middleware inteiro e outro armazenamento só para isto. Descartado.
- Guardar no Redis por identificador: **não protege contra login CSRF**, porque o atacante também tem um identificador válido para o fluxo dele e o servidor o aceitaria vindo do navegador da vítima. O valor precisa estar ligado ao navegador.
- **Cookie `httpOnly` por provedor (escolhida)**: o store gera `state` aleatório (24 bytes, base64url), grava no cookie `oauth_tx_<provedor>` junto do verifier (quando há PKCE) e, no callback, compara o cookie com o `state` da query em tempo constante (`shared/crypto/timing-safe-equal.ts`) e apaga o cookie. Atributos: `httpOnly`, `secure` em produção, `sameSite: 'lax'` (o callback é uma navegação de topo vinda de outro site; `strict` não enviaria o cookie), `path` `/api/v1/auth`, 10 minutos.

O store grava o cookie por `req.res` (o Express o anexa à requisição); a interface do `passport-oauth2` não entrega o `res` ao store. A interface tem aridade variável: com PKCE, `store(req, verifier, state, meta, cb)` e `verify(req, providedState, cb)`, em que o `verify` devolve o verifier como segundo argumento (`lib/state/pkcesession.js` é a referência); sem PKCE, `store(req, state, meta, cb)` e `verify` devolve `true`. O executor deve ler `lib/strategy.js:218-222` e `289-297` antes de escrever.

Meta fica só com `state` (sem PKCE): não confirmei na documentação oficial que o fluxo da Meta aceite PKCE; sinalizado em vez de contornado.

## Decisão 4: entregar o `pendingToken` no login social

O callback é um redirect; devolver JSON não serve e pôr o token na URL o vazaria em histórico e logs. O `pendingToken` vai em cookie `httpOnly`, `sameSite: 'strict'`, `path` `/api/v1/auth/2fa/login`, 5 minutos, e o `POST /auth/2fa/login` lê do cookie quando o corpo não traz `pendingToken` (`VerifyTwoFactorLoginDto.pendingToken` passa a `@IsOptional()`). O frontend já chama esse endpoint com credenciais, então o cookie segue junto. Ao concluir, o cookie é apagado.

A criação do `pendingToken` hoje está inline em `login` (linhas 78-86). Extrair para um método privado `issueTwoFactorChallenge(userId)` usado por `login` e `oauthLogin`, sem duplicar a regra. `harden-two-factor` (próxima da fila) adiciona `jti` e uso único a esse mesmo método.

## Migration

Uma migration aditiva: `ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3)`. Sem default, sem backfill, sem perda de dado. Gerar com `prisma migrate dev --create-only` e aplicar com `prisma migrate deploy`. Se o Prisma sugerir **reset** por drift, abortar e investigar; nunca aceitar, nunca `migrate reset`, nunca apagar migrations. Reverter: coluna nullable não usada pode ficar; reverter o código basta.

## Riscos

- **Squatting por e-mail não afirmado**: Microsoft/Meta podem criar conta com `emailVerifiedAt` nulo para um e-mail que o atacante apenas declarou. Como nunca se vinculam por e-mail e o reset limpa os vínculos, o dano fica limitado a ocupar o e-mail antes da vítima. Fechar de verdade exige verificação de e-mail (change futura).
- **Redis fora do ar**: não é usado nesta change (o estado vai em cookie).
- **Perfil sem e-mail**: continua recusado (`profile.email` ausente), como hoje.
