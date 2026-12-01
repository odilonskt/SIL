# Front end: regras de navegador x regras de servidor

Fontes (lidas em 2026-11-30, via WebFetch = resumo de modelo, não HTML bruto):
- https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/DOM_based_XSS_Prevention_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie
- https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage

## Regra de navegador (o navegador impõe; o código só declara)
- CSP com nonce ou hash, Trusted Types, atributos de cookie (`Secure`, `HttpOnly`, `SameSite`, prefixos `__Host-`),
  `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy`, `Permissions-Policy`. Detalhe de CSP: cabecalhos-csp.md.
- Cookie (MDN): `HttpOnly` bloqueia `document.cookie`, mas o cookie ainda vai em `fetch()`; `Secure` só em HTTPS
  (localhost é isento); `SameSite=Lax` é o padrão de alguns navegadores, `Strict` só envia em requisição do mesmo site;
  `SameSite=None` exige `Secure`; sem `Domain` o cookie é só do host; `__Host-` exige `Secure`, sem `Domain`, `Path=/`.
  `Max-Age` vence `Expires`.
- `postMessage` (MDN): `targetOrigin` exato, nunca `"*"`; conferir `event.origin` (e `event.source`) em todo recebimento;
  tratar `event.data` como não confiável; não inserir no DOM com `innerHTML`. Não ouvir `message` se não espera mensagem.
- XSS (Cheat Sheet): o auto-escape do framework cobre o que é renderizado; auditar as saídas de emergência
  (`dangerouslySetInnerHTML` no React). O React 19 bloqueia `javascript:` em `src`/`href`, mas a página diz que ainda
  é preciso validar URL na aplicação. HTML do usuário só passa por sanitizador mantido (DOMPurify), sem editar a saída.
- DOM XSS: sinks perigosos são `innerHTML`, `outerHTML`, `document.write`, `eval`, `setTimeout`/`setInterval` com
  string, `location`/`href` com `javascript:`. Troque pelo sink seguro (`textContent`, `createElement`, `JSON.parse`).
- CSRF (Cheat Sheet): `SameSite` é defesa em profundidade, não substitui token; XSS derrota toda defesa de CSRF;
  GET/HEAD/OPTIONS não mudam estado; Fetch Metadata (`Sec-Fetch-Site`) recusa POST/PUT/PATCH/DELETE entre sites;
  conferir `Origin` com a origem inteira; CORS sem curinga com credenciais.

## Regra de servidor (o servidor decide; o navegador não prova nada)
- Autenticação, autorização, ownership, validação, limite de taxa, emissão e revogação de sessão: nunca confiar no
  que o front validou ou escondeu. Ver back-end-entrada-e-sessao.md.
- Cabeçalhos e cookies são emitidos pelo servidor (Next `headers()`/`proxy.ts`, Nest/helmet, nginx). O navegador só obedece.
- Redirecionamento de retorno (`next`): o front filtra para UX, mas o destino que o servidor monta vem de configuração
  (Cheat Sheet de redirects). Ver ssrf-upload-redirect.md.

## No SIL (conferido no código, 2026-11-30)
- `packages/frontend/src/proxy.ts` gera nonce por requisição (`Buffer.from(crypto.randomUUID()).toString("base64")`),
  grava no header `x-nonce` e no `content-security-policy` da requisição (o Next marca seus scripts); `layout.tsx`
  lê `x-nonce` e passa ao `Providers`. A política sai só como `Content-Security-Policy-Report-Only`.
- Único cookie escrito pelo front: o de idioma (`localeCookieName`) em `proxy.ts`: `path=/`, `maxAge` 1 ano,
  `sameSite: "lax"`, `secure` só em produção, sem `httpOnly` (o front pode ler o idioma). Não é cookie de sessão.
- A sessão é o cookie `access_token` emitido pelo backend: `httpOnly`, `sameSite: 'strict'`, `secure` só em produção,
  sem `path` nem `domain` (host-only), sem prefixo `__Host-`; `maxAge` = `JWT_EXPIRATION` (padrão 7d).
- Sem token em `localStorage`: o `localStorage` só guarda o tema (`next-themes` e `animated-theme-toggler.tsx`).
- Um uso de `dangerouslySetInnerHTML` em dado: `home-json-ld.tsx` (JSON-LD com `<` trocado por `<`); outro em
  `ui/chart.tsx` injeta CSS montado de `config` do gráfico (cores vindas de código, não de usuário, até onde o grep mostra).
- Nenhum `postMessage` e nenhum DOMPurify no front (grep em `src`, sem testes).
- Navegação: `lib/safe-redirect.ts` (`safeRedirect` só caminho interno com um `/`, recusa `//`, `\`, controles, `%0d/%0a/%5c`;
  `safeExternalRedirect` só `https:`). Usado em `auth-provider.tsx` (`next`) e nos 3 `window.location.href`.
- CSRF: não há token nem checagem de `Origin`/`Sec-Fetch-Site` no código (grep `csrf`: só comentários de login CSRF do OAuth).
  A defesa é `SameSite=Strict` + CORS com origem única (main.ts). Lacuna de defesa em profundidade, não falha provada.

## Não verificado
- Não li a doc do Next 16 sobre nonce em `node_modules/next/dist/docs/`; o fluxo acima vem do código do SIL.
- Não testei no navegador se a CSP quebra alguma página (está em Report-Only).
