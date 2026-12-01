# Cabeçalhos HTTP e CSP

Fontes (lidas em 2026-11-30, via WebFetch = resumo de modelo):
- https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html
- https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP
- https://www.w3.org/TR/CSP3/ (Working Draft de 27 de outubro de 2026; li só os primeiros 100 mil de 317 mil caracteres)

## Valores recomendados (HTTP Headers Cheat Sheet)
| Cabeçalho | Valor da página |
|---|---|
| Strict-Transport-Security | `max-age=63072000; includeSubDomains; preload` |
| X-Content-Type-Options | `nosniff` |
| X-Frame-Options | `DENY` (a página prefere CSP `frame-ancestors`) |
| Referrer-Policy | `strict-origin-when-cross-origin` |
| Permissions-Policy | `geolocation=(), camera=(), microphone=()` (exemplo) |
| Cross-Origin-Opener-Policy | `same-origin` |
| Cross-Origin-Resource-Policy | `same-site` |
| Cross-Origin-Embedder-Policy | `require-corp` (quebra recurso de terceiro sem CORP/CORS) |
| Cache-Control | sem valor fixo: `no-store` em resposta sensível |
| X-Powered-By / Server | remover `X-Powered-By`; `Server` removido ou genérico |
| X-XSS-Protection | não definir, ou `0` |
| CSP | sem valor fixo; desligar JS inline e seguir o Cheat Sheet de CSP |

## CSP estrita (Cheat Sheet e MDN)
- Com nonce: `script-src 'nonce-{RANDOM}' 'strict-dynamic'; object-src 'none'; base-uri 'none';`. Nonce novo por resposta
  HTTP e igual no atributo `nonce` de cada script permitido. Exige HTML gerado no servidor (não serve página estática).
- Com hash: `script-src 'sha256-...' 'strict-dynamic'; ...`. Qualquer mudança no script, até espaço, muda o hash; serve
  página estática. Script externo precisa de `integrity` igual.
- `'strict-dynamic'`: o script confiado por nonce/hash pode carregar outros sem nonce; enfraquece a política se esse script
  criar `<script>` a partir de entrada do usuário. Com nonce ou hash na diretiva, o navegador ignora `'unsafe-inline'`;
  `'unsafe-eval'` continua valendo.
- `frame-ancestors` não herda de `default-src` e é ignorada em `<meta>`; `Content-Security-Policy-Report-Only` não vale em `<meta>`
  (W3C CSP3 confirma os dois).
- `report-to` (com `Reporting-Endpoints`) é o atual; `report-uri` está obsoleto, declare os dois por compatibilidade.
- Report-Only serve para testar antes de impor; os dois cabeçalhos podem ir juntos.
- Trusted Types: `require-trusted-types-for 'script'` faz `innerHTML = string` lançar; a política ainda precisa sanitizar (MDN).
- CSP é camada extra; não substitui codificação de saída (Cheat Sheet de XSS).

## No SIL (conferido no código, 2026-11-30)
- Front, `next.config.ts` (`headers()`, rota `/:path*`): `Permissions-Policy` (camera, microphone, geolocation, payment, usb,
  bluetooth vazios), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`.
  `poweredByHeader: false`. Não há HSTS, COOP nem CORP no `next.config.ts`.
- Front, `proxy.ts` + `lib/csp.ts`: política montada por requisição, enviada como `Content-Security-Policy-Report-Only` (não
  impõe; comentário "não impor sem o aval humano"). Diretivas: `default-src 'self'`; `script-src 'self' 'nonce-...' 'strict-dynamic'`
  (+ `'unsafe-eval'` só em dev); `style-src 'self' 'unsafe-inline'` (shortcut declarado); `img-src 'self' data: blob: https:` (+ API);
  `font-src 'self'`; `connect-src 'self'` (+ origem da API); `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'self'`;
  `form-action 'self'`; `upgrade-insecure-requests` fora do dev. Sem `report-to`/`report-uri`: o Report-Only não tem para onde reportar.
- O matcher do `proxy.ts` exclui `api`, `_next/static`, `_next/image`, favicon, sitemap e robots.
- Back, `main.ts`: `helmet()` com padrões; em produção, CSP `default-src 'none'; frame-ancestors 'none'`; em dev CSP desligada
  (Swagger em `/docs` só fora de produção). `uploadsStaticOptions` põe `nosniff` e `Cross-Origin-Resource-Policy: cross-origin`
  só em `/uploads/`.
- nginx (`nginx.conf`): HSTS `max-age=31536000; includeSubDomains` (sem `preload`), `nosniff`, `X-Frame-Options: SAMEORIGIN`
  (o Next manda `DENY`; qual vence na resposta final não foi medido), `Referrer-Policy`. Os blocos SSL estão comentados no arquivo.
  `nginx.staging.conf` não tem HSTS.
- Lacunas: CSP só em Report-Only e sem endpoint de relatório; `style-src 'unsafe-inline'`; sem COOP/CORP no front;
  HSTS fora do front e sem `preload`; `img-src https:` aceita qualquer imagem https (decisão ligada a imagens de marketplace).

## Não verificado
- A resposta final de um deploy real (nginx + Next juntos): não chamei nenhum site.
- Se `helmet` atual envia HSTS e quais valores: não li a doc do helmet nem o `node_modules`.
- Texto integral do W3C CSP3 (regras de nonce, seções 7.1 e 7.2): fora dos 100 mil caracteres lidos.
