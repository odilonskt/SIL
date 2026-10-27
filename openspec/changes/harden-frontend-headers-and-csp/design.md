## Context

O frontend é Next 16 (App Router) com `next-intl`, `next-themes`, `motion`, `recharts` e Tailwind. O `src/proxy.ts`
(substituto do antigo `middleware`) já roda em toda página e hoje só decide idioma. Não há script de terceiros
carregado: as fontes vêm de `next/font/google` (empacotadas no build, servidas do próprio domínio) e as URLs `https://`
no código são links de texto, não recursos. O único recurso externo carregado em runtime é a imagem de produto e a API.

## Decisions

### D1. Nonce no `proxy.ts`, não `'unsafe-inline'` num `headers()` estático
- Escolhido: gerar o nonce em `src/proxy.ts` (`crypto.randomUUID()` em base64), montar a CSP com `buildCsp(nonce, env)`,
  enviar o nonce na requisição (`x-nonce`) e a CSP na resposta. O Next lê o header de CSP da requisição e aplica o nonce
  nos scripts que ele mesmo injeta; `next-themes` e outros `<script>` inline próprios devem receber o nonce (ler com
  `headers()` no layout e passar como prop, se houver script inline nosso).
- Descartado: CSP fixa no `next.config.ts` com `script-src 'self' 'unsafe-inline'`. Não protege contra XSS refletido
  nem armazenado, que é o objetivo.
- Descartado: SRI experimental do Next (hash em vez de nonce). Funciona sem renderização dinâmica, mas é recurso
  experimental; reavaliar quando estabilizar.
- Custo: nonce exige renderização dinâmica. O layout raiz já lê cookies/headers (`getLocale()`), então as páginas já são
  dinâmicas; conferir no `next build` que nenhuma rota perde o marcador estático que tinha antes.
- A CSP fica fora do nginx (o nonce muda por requisição). O nginx só pode repetir headers estáticos, idênticos aos do Next.

### D2. Os demais headers vão em `headers()`, não no `proxy.ts`
São estáticos e valem também para arquivos de `_next/static` (que o `matcher` do proxy exclui). `headers()` roda no
servidor Next em qualquer ambiente (dev, Docker, produção sem nginx).

### D3. `style-src 'self' 'unsafe-inline'`
`motion`, `recharts` (o `<style>` do `chart.tsx`) e atributos `style=` do React/Tailwind precisam de estilo inline; nonce
não cobre atributo `style`. Risco aceito: injeção de CSS é bem menos grave que injeção de script e `script-src` segue
estrito. Reavaliar com `style-src-elem` com nonce quando a lib de gráfico permitir.

### D4. `img-src` com `https:` genérico (risco residual aceito)
O catálogo vem de marketplaces diferentes (hosts de CDN que mudam), então uma lista de hosts permitidos não é mantível
sem um registro de CDNs por provedor (a spec `marketplace-provider-registry` não define hosts de imagem). `https:`
sem `http:` elimina conteúdo misto e esquemas perigosos, mas **não** impede um pixel de rastreio em servidor `https`
escolhido por quem cadastrou o produto. Mitigações dentro do escopo: `referrerPolicy="no-referrer"` (não vaza a URL da
aplicação), validação `https` no cliente e no servidor, e `safeImageUrl` na renderização (cobre registros antigos).
- Alternativa descartada: proxy de imagens no backend (cache e re-hospedagem). Resolve o rastreio, mas traz SSRF, custo de
  banda e armazenamento; é candidato a change própria.
- **Decisão do dono (humano):** aceitar o risco residual ou abrir a change de proxy/allowlist.

### D5. `TRUST_PROXY_HEADERS` em vez de detectar o proxy
O Next não expõe o IP do socket no `proxy.ts` (o `NextRequest.ip` foi removido), então não dá para distinguir "veio do
nginx" de "veio do cliente" pelo conteúdo. O sinal é de implantação: a variável fica `true` só onde há nginx na frente
(serviço `frontend` de `docker-compose.prod.yml`) e ausente em dev, onde a porta 3000 é publicada direto. Sem a variável
o idioma cai no `Accept-Language`, que já é o fallback de `i18n/request.ts`.
- Alternativa descartada: segredo compartilhado entre nginx e Next (`X-Proxy-Secret`). Mais seguro, mas é segredo novo a
  rotacionar para proteger só o cookie de idioma.

### D6. Primeiro `Report-Only`, depois imposto
A CSP estrita pode bloquear algo que o código não mostra (script de extensão do navegador não conta; script de
componente de terceiros, sim). O smoke test (task 5.2) roda com `Content-Security-Policy-Report-Only` e o console aberto
nas páginas listadas na spec; só depois o header muda para imposto, na mesma change, num commit separado.

## Risks / Trade-offs

- Fumadocs (`/docs`) e `next-themes` injetam script e estilo inline: cobertos no smoke; se algum exigir
  `'unsafe-inline'` de script, parar e registrar aqui em vez de afrouxar a política.
- Atrás do nginx com TLS, o `upgrade-insecure-requests` e o HSTS dependem do TLS ativo (`harden-containers-and-nginx`).
- `X-Frame-Options: DENY` impede embutir o app em iframe próprio; não há iframe no código (`grep "<iframe"` vazio).

## Migration Plan

1. Testes (`csp`, `image-url`, `proxy`, `errors`, DTO) antes do código.
2. `headers()` e `safeImageUrl` (baixo risco).
3. CSP em `Report-Only`, smoke test humano, depois imposta.
4. Remover `packages/frontend/proxy.ts` e ligar `TRUST_PROXY_HEADERS` em produção.
5. Rollback: remover o header de CSP do `proxy.ts` (um commit) sem afetar o restante.
