# SSRF, upload de arquivo e redirecionamento

Fontes (lidas em 2026-11-30, via WebFetch = resumo de modelo):
- https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html

## SSRF (Cheat Sheet)
- Alvos conhecidos: allowlist de hosts; montar a requisição a partir da entrada da lista, com esquema, porta e caminho fixos; não aceitar
  URL inteira do usuário; comparar domínio como texto exato; desligar redirect.
- Alvos desconhecidos (blocklist, último recurso, fácil de contornar): bloquear loopback, RFC 1918, link-local, multicast e faixas
  especiais; normalizar o endereço (IPv4 mapeado em IPv6 e NAT64 voltam para IPv4) antes de checar; resolver o nome e checar todo A e AAAA;
  evitar rebinding de DNS (TOCTOU): conectar no IP já validado, mantendo o nome em Host/SNI/certificado; mesma checagem em retry e
  fallback; revalidar o destino a cada redirect; só `http`/`https` (fora `file://`, `gopher://`, `dict://`).
- IPv6: `::1/128`, `fc00::/7`, `fe80::/10`, `::ffff:0:0/96`, `64:ff9b::/96`, `ff00::/8`.
- Metadados de nuvem: `169.254.169.254`, `metadata.google.internal`, `fd00:ec2::254`; o link-local cobre também ECS
  (`169.254.170.2`) e EKS Pod Identity (`169.254.170.23`); na AWS, IMDSv2 e IMDSv1 desligado.
- Webhook de saída: exigir token aleatório que o alvo devolve; só POST. A página não detalha o tratamento da resposta.

## Upload (Cheat Sheet)
- Allowlist de extensão (depois de decodificar; recusar dupla extensão, byte nulo, `:` do NTFS); `Content-Type` não é confiável;
  conferir assinatura (magic bytes) sem depender só disso; renomear no servidor (UUID); guardar fora da raiz web ou em outro host;
  limite de tamanho (e de tamanho descompactado); antivírus/CDR quando couber; exigir autenticação e autorização; recodificar imagem
  (remove metadado); evitar ZIP; proteger o endpoint de upload contra CSRF; permissão mínima no diretório.
- A página não trata SVG.

## Redirecionamento (Cheat Sheet)
- Evitar redirecionar; não deixar o usuário fornecer o destino; mapear id/token curto para URL no servidor; para retorno local, usar
  helper que recusa destino não local; para externo, allowlist por esquema, host canônico e porta, rejeitando userinfo; sem
  comparação por prefixo/sufixo de texto; usar parser de URL mantido; página intermediária com confirmação.
- A página só nomeia userinfo e hostname enganoso; `//`, barra invertida e esquema não aparecem nela (não confirmado ali).

## No SIL (conferido no código, 2026-11-30)
- SSRF, `shared/http/egress-guard.ts` (`assertSafeEgressUrl`): só `https:`; recusa usuário/senha na URL; com `allowedHosts`, comparação
  exata de host e porta padrão, sem DNS; sem lista, resolve o nome (`dns.lookup all`) e recusa se algum endereço cair numa
  `BlockList` (IPv4: 0/8, 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.0.0/24, 192.0.2/24, 192.168/16, 198.18/15, 198.51.100/24,
  203.0.113/24, 224/4, 240/4; IPv6: `::`, `::1`, `64:ff9b::/96`, `100::/64`, `2001:db8::/32`, `fc00::/7`, `fe80::/10`, `ff00::/8`).
  A faixa 169.254/16 cobre metadados e ECS. Webhook do Discord: `isDiscordWebhookUrl` (host `discord.com`/`discordapp.com`, caminho
  `/api/webhooks/`).
- Chamadores: publishers do Discord, Postiz e Weibo, `social-connections`, `offer-monitor` (resolvedor de link curto, `monitor-management`)
  e `polite-fetch.ts`; todos com `redirect: 'manual'` onde o grep achou `fetch`, e o resolvedor/`polite-fetch` revalidam cada salto.
- Lacunas confirmadas no código: (1) o próprio arquivo declara o `shortcut` de rebinding: o DNS é checado antes do `fetch`, que resolve de
  novo; (2) `::ffff:0:0/96` (IPv4 mapeado) não está na lista e não há normalização antes do `check` (se o `BlockList` do Node trata o
  mapeado como IPv4 não verifiquei); (3) sem restrição de porta quando não há `allowedHosts`; (4) `fd00:ec2::254` só é coberto por
  `fc00::/7`; (5) nada limita o tamanho da resposta lida (não conferi cada chamador).
- Upload, único endpoint: avatar em `auth.controller.ts` (`FileInterceptor('avatar')` com `memoryStorage`, limite 5 MB, rota com
  `@Throttle` 10/min e JWT global); `detectImageType` confere magic bytes (JPEG, PNG, WEBP) e não confia no `mimetype`;
  `avatar-storage.service.ts` grava `uploads/avatars/<randomUUID><extensão do tipo detectado>`; servido por `useStaticAssets` com `nosniff`
  e CORP `cross-origin`. Lacunas: a imagem não é recodificada (metadado EXIF fica); sem antivírus; o diretório fica no disco do contêiner
  (`process.cwd()/uploads`), não em armazenamento de objeto; CSRF coberto só por `SameSite=Strict`.
- Redirecionamento: front com `safeRedirect`/`safeExternalRedirect` (ver front-end-navegador.md). Back: `auth.controller.ts` redireciona só
  para `FRONTEND_URL` (configuração) + caminho fixo (`/login?...`, `/dashboard`); nenhum destino vem da requisição.
  `safeExternalRedirect` aceita qualquer `https:`: o destino vem da resposta do backend (OAuth, checkout), não do usuário.

## Não verificado
- Comportamento do `BlockList` do Node com `::ffff:127.0.0.1`.
- Todas as rotas que recebem URL do usuário além das listadas (busquei só por `assertSafeEgressUrl`/`isDiscordWebhookUrl`).
- Fluxos de upload em outros módulos (o grep achou só `FileInterceptor` no auth).
