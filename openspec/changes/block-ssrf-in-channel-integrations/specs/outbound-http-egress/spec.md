## ADDED Requirements

### Requirement: Toda requisição de saída a pedido do usuário passa por um único cliente
Os publishers de `automation/publishers/` e o teste de conexão de `social-connections` SHALL fazer suas requisições HTTP exclusivamente pelo `OutboundHttpService` (`shared/http`), e SHALL NOT chamar `fetch`, `http.request` ou `https.request` diretamente. Cada chamada SHALL informar a lista de hosts permitidos do canal.

#### Scenario: Nenhum publisher chama fetch
- **WHEN** se executa `grep -rn "fetch(" packages/backend/src/modules/automation/publishers --include=*.ts --exclude=*.spec.ts`
- **THEN** não há resultado

#### Scenario: Chamada sem lista de hosts
- **WHEN** `OutboundHttpService.request` é chamado sem `allowedHosts`
- **THEN** lança erro de configuração e nenhuma conexão é aberta (a ausência de lista nunca significa "tudo permitido"; Postiz self-hosted usa a opção explícita `allowAnyPublicHost: true`)

### Requirement: Só https e só hosts permitidos do canal
O cliente SHALL recusar qualquer URL que não use `https`, que contenha usuário ou senha, ou cujo `hostname` não esteja na lista do canal, comparando por rótulo inteiro (o host é igual ao permitido ou termina em `.` + permitido). Para o Discord, a lista SHALL ser `discord.com` e `discordapp.com` com caminho iniciado em `/api/webhooks/`. A recusa SHALL ocorrer antes de qualquer resolução de DNS ou conexão e SHALL lançar `EgressBlockedError`.

#### Scenario: Esquema http
- **WHEN** o Discord recebe `http://discord.com/api/webhooks/1/x`
- **THEN** `EgressBlockedError` e nenhuma conexão

#### Scenario: Host parecido
- **WHEN** a URL é `https://discord.com.evil.example/api/webhooks/1/x` ou `https://evildiscord.com/api/webhooks/1/x`
- **THEN** `EgressBlockedError`

#### Scenario: Credenciais embutidas
- **WHEN** a URL é `https://discord.com@10.0.0.5/api/webhooks/1/x`
- **THEN** `EgressBlockedError`

#### Scenario: Caminho fora do webhook
- **WHEN** a URL é `https://discord.com/api/v10/users/@me`
- **THEN** `EgressBlockedError` para o canal Discord

#### Scenario: Host permitido
- **WHEN** a URL é `https://discord.com/api/webhooks/1/x` e o DNS resolve para um IP público
- **THEN** a requisição é feita

### Requirement: IP privado, loopback, link-local e metadata são bloqueados depois da resolução de DNS
O cliente SHALL validar o endereço IP **efetivamente usado na conexão** (hook `lookup` do `https.request`) e recusar as faixas reservadas listadas em `design.md` (IPv4 privado, loopback, link-local com o metadata `169.254.169.254`, CGNAT, multicast, e IPv6 `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`, `64:ff9b::/96` e IPv4 mapeado). Se um nome resolver para vários endereços, todos SHALL passar; a checagem SHALL valer também para hosts da lista de permitidos e para IP literal na URL.

#### Scenario: Nome que resolve para metadata
- **WHEN** um host permitido resolve (resolvedor falso) para `169.254.169.254`
- **THEN** `EgressBlockedError` e nenhum byte é enviado

#### Scenario: Nome que resolve para loopback ou rede privada
- **WHEN** o DNS devolve `127.0.0.1`, `10.1.2.3`, `192.168.0.10`, `172.20.0.4`, `::1` ou `::ffff:10.0.0.1`
- **THEN** cada caso lança `EgressBlockedError`

#### Scenario: Resposta DNS mista
- **WHEN** o DNS devolve um IP público e um IP privado para o mesmo nome
- **THEN** `EgressBlockedError`

#### Scenario: DNS rebinding
- **WHEN** a primeira resolução devolve IP público e a segunda (a da conexão) devolve `127.0.0.1`
- **THEN** a conexão é recusada, porque a validação ocorre no `lookup` usado pelo `connect` e não numa consulta anterior

#### Scenario: IP público
- **WHEN** o DNS devolve `203.0.113.10` (ou outro IP público)
- **THEN** a requisição segue

### Requirement: Redirecionamento, tempo e tamanho são limitados
O cliente SHALL NOT seguir redirecionamento (resposta 3xx é tratada como falha de destino não permitido), SHALL abortar a requisição após 10 segundos no total, e SHALL abortar a leitura do corpo ao passar de 1 MiB (ou do limite informado pelo chamador, 5 MiB no máximo), sem acumular o excedente em memória.

#### Scenario: Redirecionamento para host interno
- **WHEN** o destino responde `302` com `Location: http://127.0.0.1/admin`
- **THEN** o cliente não faz a segunda requisição e o resultado é falha com a mensagem fixa de destino não permitido

#### Scenario: Servidor que não responde
- **WHEN** o destino aceita a conexão e nunca responde
- **THEN** a requisição é abortada em 10 s e o resultado é falha de tempo esgotado

#### Scenario: Corpo grande demais
- **WHEN** o destino devolve mais de 1 MiB
- **THEN** a leitura é abortada ao ultrapassar o limite e o resultado é falha, sem lançar `OutOfMemory`

### Requirement: O Weibo só busca imagem pública por https
`WeiboPublisher` SHALL buscar `imageUrl` somente pelo cliente de saída, em `https`, com IP público, resposta com `Content-Type` iniciado em `image/` e tamanho de até 5 MiB; em qualquer outro caso SHALL publicar sem imagem e SHALL NOT anexar o conteúdo recebido. O corpo baixado SHALL NOT ser devolvido ao cliente em nenhuma resposta nem mensagem de erro.

#### Scenario: Imagem aponta para serviço interno
- **WHEN** o post tem `imageUrl = "https://interno.example/dados"` e o DNS resolve para `10.0.0.8`
- **THEN** o `FormData` enviado ao Weibo não tem o campo `pic` e o resultado do post é decidido só pela chamada ao Weibo

#### Scenario: Conteúdo que não é imagem
- **WHEN** a URL pública responde `text/html`
- **THEN** o campo `pic` não é enviado

#### Scenario: Imagem válida
- **WHEN** a URL pública responde `image/png` com 200 KiB
- **THEN** o campo `pic` é enviado com esse conteúdo

### Requirement: Postiz aceita só a nuvem oficial ou um host público
`PostizPublisher` SHALL usar `api.postiz.com` quando `baseUrl` não vier na credencial, e, quando vier, SHALL aceitar somente `https` com host que resolva exclusivamente para IP público (opção `allowAnyPublicHost`), sob as mesmas regras de redirecionamento, tempo e tamanho.

#### Scenario: baseUrl interna
- **WHEN** a credencial traz `baseUrl = "https://postiz.interno/public/v1"` e o DNS resolve para `10.0.0.9`
- **THEN** o publisher retorna falha com a mensagem fixa de destino não permitido e nenhuma requisição é enviada

#### Scenario: baseUrl em http
- **WHEN** a credencial traz `baseUrl = "http://postiz.example.com/public/v1"`
- **THEN** falha de destino não permitido, sem requisição

#### Scenario: Nuvem oficial
- **WHEN** a credencial não tem `baseUrl`
- **THEN** a requisição vai para `https://api.postiz.com/public/v1/posts`
