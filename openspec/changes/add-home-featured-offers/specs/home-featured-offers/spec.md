## ADDED Requirements

### Requirement: Endpoint público de ofertas em destaque
O sistema SHALL expor `GET marketplace/featured-offers` sem autenticação, mantendo o limite de taxa por IP padrão (sem pular os dois throttlers), devolvendo `{ offers: [{ id, source, marketplace, title, price, originalPrice?, currency, imageUrl }] }` com `source` em `curated` ou `catalog`, `imageUrl` string https ou `null`, no máximo 9 itens. A resposta SHALL NOT conter `userId`, tag de afiliado, links de afiliado, contagens de views/feedbacks nem credenciais.

#### Scenario: Chamada anônima devolve apenas o formato público
- **WHEN** um cliente sem sessão chama `GET /api/v1/marketplace/featured-offers`
- **THEN** a resposta é 200 com `offers` contendo só as chaves listadas e nenhuma das chaves `userId`, `tag`, `affiliateLinks`, `_count`

#### Scenario: Limite de taxa continua valendo
- **WHEN** o mesmo IP excede o limite padrão de requisições
- **THEN** o endpoint responde 429

### Requirement: Duas fontes atrás de uma interface
O agregador SHALL combinar fontes que implementam `FeaturedOfferSource` (itens curados do Mercado Livre e produtos `APPROVED` do banco), ordenando curados primeiro e depois produtos do banco por `createdAt` decrescente, removendo duplicatas (mesmo marketplace e id do item, ou mesmo título normalizado no mesmo marketplace) e limitando a 9. Falha de uma fonte SHALL NOT impedir a outra de responder.

#### Scenario: Mescla, dedupe e limite
- **WHEN** as fontes juntas devolvem 12 itens, 2 deles duplicados
- **THEN** a resposta tem 9 itens, sem duplicatas, com os curados antes dos do banco

#### Scenario: Uma fonte falha
- **WHEN** a fonte curada lança erro e a fonte do banco devolve 3 produtos
- **THEN** a resposta tem os 3 produtos e o erro não chega ao cliente

#### Scenario: Ambas vazias
- **WHEN** as duas fontes devolvem lista vazia ou falham
- **THEN** a resposta é 200 com `{ offers: [] }`

#### Scenario: Nova fonte sem mexer nas existentes
- **WHEN** uma nova classe que implementa `FeaturedOfferSource` é registrada no módulo
- **THEN** suas ofertas aparecem no resultado sem alteração em outra fonte nem no frontend

### Requirement: Fonte de produtos do banco enxuta
A fonte do banco SHALL consultar só produtos com `status: 'APPROVED'` usando `select` de `id`, `name`, `price`, `originalPrice`, `imageUrl` e `affiliateLinks.marketplace`, sem `userId`, tag nem `_count`.

#### Scenario: Produto pendente não aparece
- **WHEN** existem produtos `PENDING` e `APPROVED`
- **THEN** só os `APPROVED` entram na resposta

### Requirement: Fonte curada do Mercado Livre com token de app
Com `MERCADO_LIVRE_APP_ID` e `MERCADO_LIVRE_SECRET_KEY` configuradas e `FEATURED_OFFER_ITEM_IDS` (lista separada por vírgula, cada id validado pelo padrão do provider), o sistema SHALL obter um token de aplicação pelo fluxo documentado na documentação oficial do Mercado Livre, guardá-lo em Redis (`marketplace:ml:app-token`) com TTL igual a `expires_in` menos 300 s e consultar os itens com `Authorization: Bearer`. Sem credenciais ou sem ids, a fonte curada SHALL ficar desligada.

#### Scenario: Token em cache
- **WHEN** há token válido em Redis e a fonte curada busca itens
- **THEN** nenhuma chamada de emissão de token é feita e a API de itens recebe o Bearer em cache

#### Scenario: Token expirado
- **WHEN** o token do Redis expirou
- **THEN** um novo token é obtido uma única vez mesmo com chamadas concorrentes e regravado com TTL `expires_in - 300`

#### Scenario: Sem credenciais
- **WHEN** `MERCADO_LIVRE_APP_ID` ou `MERCADO_LIVRE_SECRET_KEY` está ausente
- **THEN** a fonte curada devolve lista vazia sem chamar o Mercado Livre e o catálogo do banco continua servindo

#### Scenario: Id inválido na lista
- **WHEN** `FEATURED_OFFER_ITEM_IDS` contém um id fora do padrão
- **THEN** a inicialização falha com erro citando a variável

### Requirement: Segredos do Mercado Livre nunca expostos
O token de app, o app id e a chave secreta SHALL NOT ser logados nem devolvidos em nenhuma resposta.

#### Scenario: Segredo fora dos logs
- **WHEN** a emissão do token falha
- **THEN** o log e a resposta não contêm o token, o app id nem a chave secreta

### Requirement: Cache do endpoint
O sistema SHALL guardar o resultado agregado em Redis na chave `marketplace:featured-offers:v1` por 15 minutos, e por 60 segundos quando o resultado for vazio ou alguma fonte tiver falhado.

#### Scenario: Segunda chamada vem do cache
- **WHEN** o endpoint é chamado duas vezes em seguida com resultado não vazio
- **THEN** a segunda não consulta o banco nem o Mercado Livre

#### Scenario: Resultado vazio expira rápido
- **WHEN** o resultado é vazio
- **THEN** a chave é gravada com TTL de 60 s

### Requirement: Imagens só de hosts permitidos
O backend SHALL devolver `imageUrl` apenas quando for `https` e o host estiver na allowlist (`mlstatic.com` e hosts dos marketplaces suportados); caso contrário `imageUrl` SHALL ser `null`. O frontend SHALL declarar `images.remotePatterns` somente para esses hosts, sem curinga `**` e sem `unoptimized`.

#### Scenario: Host fora da allowlist
- **WHEN** um produto tem `imageUrl` `http://exemplo.test/a.png`
- **THEN** a oferta sai com `imageUrl: null`

### Requirement: Seção única de ofertas na home
A home SHALL exibir uma única seção de ofertas (`offers-section.tsx`) no lugar de `ShowcaseSection`, sem alterar a contagem de seções de `app/page.tsx`. Os dados SHALL ser buscados no servidor por `getFeaturedOffers()` com `next: { revalidate: 900 }`, retornando `[]` em qualquer erro. Se a lista for vazia, a seção SHALL NOT ser renderizada. A home SHALL NOT exibir selo "Exemplo" nem números inventados, e o hero SHALL deixar de listar `DEMO_OFFERS`.

#### Scenario: Dados reais renderizados
- **WHEN** `getFeaturedOffers()` devolve 3 ofertas
- **THEN** a seção renderiza 3 cards, cada um com o logo do marketplace (texto alternativo com o nome) e o título

#### Scenario: Lista vazia esconde a seção
- **WHEN** `getFeaturedOffers()` devolve `[]` ou o backend está fora
- **THEN** a seção não renderiza nada e o restante da home continua íntegro

#### Scenario: Sem conteúdo fictício
- **WHEN** a home é renderizada
- **THEN** o texto "Exemplo", "Loja de exemplo", "Milhares por mês" e desconto inventado não aparecem

### Requirement: Preço e desconto só com dado real
Cada card SHALL formatar o preço com `Intl.NumberFormat` usando a moeda do item; preço riscado e percentual de desconto SHALL aparecer somente quando a oferta trouxer `originalPrice` maior que `price`. Sem `imageUrl`, o card SHALL mostrar só o logo do marketplace, sem `next/image` remoto.

#### Scenario: Desconto com preço original
- **WHEN** uma oferta tem `price` 80, `originalPrice` 100, `currency` BRL
- **THEN** o card mostra o preço formatado em BRL, o 100 riscado e "-20%"

#### Scenario: Sem preço original
- **WHEN** a oferta não tem `originalPrice`
- **THEN** o card não mostra preço riscado nem percentual

#### Scenario: Sem imagem
- **WHEN** `imageUrl` é `null`
- **THEN** o card mostra só o logo do marketplace e nenhuma imagem remota

### Requirement: Caminho para conversão
Cada card SHALL ter o link "Gerar meu link" para `/register?from=offers`, sem expor tag de afiliado; a seção SHALL terminar com um CTA primário para o mesmo destino e uma linha informando que os dados vêm da API oficial do marketplace e que os links usam programas oficiais de afiliados.

#### Scenario: Destino do CTA
- **WHEN** a seção é renderizada com ao menos uma oferta
- **THEN** todo link "Gerar meu link" e o CTA final têm `href` `/register?from=offers`

### Requirement: Guarda visual e i18n preservados
A seção SHALL respeitar `minimal-ui-source.test.ts` sem alterar seus tetos (sem gradiente, sombra md+, cores numeradas, hex, `backdrop-blur`, `hover:scale`, `text-[]`, `font-bold`, borda de seção), usar `motion-safe:` para animação e ter textos em `ar, en, es, ja, ko, pt, zh`. As chaves de copy ainda usadas pelo card da página de produtos SHALL ser mantidas.

#### Scenario: Guarda continua verde
- **WHEN** roda `yarn --cwd packages/frontend test minimal-ui-source`
- **THEN** passa sem mudança nos limites do teste

#### Scenario: Idiomas completos
- **WHEN** os 7 arquivos `messages/*.json` são comparados
- **THEN** todos têm as mesmas chaves da seção de ofertas
