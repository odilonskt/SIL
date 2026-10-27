## ADDED Requirements

### Requirement: A chave de cifra é obrigatória e forte em produção
`validateEnv` (`config/env.schema.ts`) SHALL recusar `NODE_ENV=production` quando `CREDENTIAL_ENCRYPTION_KEY` estiver ausente ou tiver menos de 32 bytes em UTF-8, lançando erro que cita apenas o **nome** da variável. Fora de produção a variável SHALL continuar opcional, e `CredentialCryptoService` SHALL continuar lançando `InternalServerErrorException` ao operar sem chave.

#### Scenario: Produção sem chave
- **WHEN** `validateEnv` recebe `NODE_ENV=production` sem `CREDENTIAL_ENCRYPTION_KEY`
- **THEN** lança erro com `CREDENTIAL_ENCRYPTION_KEY` na mensagem

#### Scenario: Produção com chave curta
- **WHEN** `validateEnv` recebe `NODE_ENV=production` e uma chave de 16 caracteres
- **THEN** lança erro citando o tamanho mínimo, e a mensagem não contém o valor informado

#### Scenario: Produção com chave de 64 caracteres hexadecimais
- **WHEN** `validateEnv` recebe uma chave de 64 caracteres
- **THEN** a validação passa

#### Scenario: Desenvolvimento sem chave
- **WHEN** `validateEnv` recebe `NODE_ENV=development` sem a chave
- **THEN** passa; e `encrypt('x')` lança `InternalServerErrorException` citando a variável ausente, sem expor valor algum

### Requirement: A chave é derivada uma única vez, no boot
`CredentialCryptoService` SHALL derivar as chaves em `onModuleInit` e SHALL NOT chamar `scryptSync`, `hkdfSync` nem outro KDF dentro de `encrypt` ou `decrypt`.

#### Scenario: Custo fora do caminho quente
- **WHEN** `onModuleInit` roda e em seguida são feitas 100 chamadas a `encrypt` e 100 a `decrypt`
- **THEN** o espião sobre `scryptSync` e `hkdfSync` registra o mesmo número de chamadas medido logo após `onModuleInit`

#### Scenario: Boot sem chave em desenvolvimento
- **WHEN** `onModuleInit` roda sem `CREDENTIAL_ENCRYPTION_KEY` e `NODE_ENV=development`
- **THEN** não lança; a falha continua a acontecer só no primeiro `encrypt`/`decrypt`

### Requirement: O formato é versionado e preserva o algoritmo atual
`encrypt` SHALL produzir `v1:<iv>:<tag>:<dados>` (hexadecimal) com AES-256-GCM e IV aleatório de 12 bytes por operação, e `decrypt` SHALL devolver o texto original, SHALL ler também o formato antigo `iv:tag:dados` e SHALL falhar para dado adulterado ou malformado.

#### Scenario: Ida e volta no formato novo
- **WHEN** um texto é cifrado e decifrado com a mesma chave
- **THEN** o resultado é idêntico e o valor cifrado começa com `v1:`

#### Scenario: IV aleatório de 12 bytes
- **WHEN** o mesmo texto é cifrado duas vezes
- **THEN** os valores diferem e o primeiro campo hexadecimal de cada um tem 24 caracteres (12 bytes)

#### Scenario: Leitura do formato antigo
- **WHEN** `decrypt` recebe um valor `iv:tag:dados` produzido pelo algoritmo anterior (fixture gerada com `scryptSync` e o salt antigo) com a mesma chave
- **THEN** devolve o texto original

#### Scenario: Adulteração
- **WHEN** um byte de `dados` ou de `tag` é alterado, ou faltam partes
- **THEN** `decrypt` lança erro e não devolve texto parcial

### Requirement: A chave pode ser rotacionada sem perder dados
Com `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` definida, `decrypt` SHALL aceitar valores gravados com a chave anterior (nos dois formatos) e `encrypt` SHALL usar sempre a chave atual. A chave anterior SHALL NOT estar sujeita ao tamanho mínimo nem ser obrigatória.

#### Scenario: Valor da chave anterior
- **WHEN** um valor foi cifrado com a chave A e o serviço é iniciado com atual = B e anterior = A
- **THEN** `decrypt` devolve o texto original, e um `encrypt` novo só é decifrável com B

#### Scenario: Chave nenhuma serve
- **WHEN** o valor foi cifrado com uma chave C desconhecida
- **THEN** `decrypt` lança erro

### Requirement: Um script reencripta os dados existentes com segurança
O script `reencrypt-credentials` SHALL regravar `User.twoFactorSecret`, `SocialConnection.credential` e `MarketplaceTag.affiliateTag` em `v1:` com a chave atual, em modo de simulação por padrão (só grava com `--apply`), de forma idempotente e sem imprimir valor decifrado nem chave.

#### Scenario: Script em simulação
- **WHEN** o script roda sem `--apply` com 3 linhas em formato antigo e 2 em `v1:` com a chave atual
- **THEN** reporta 3 a regravar e 2 já atualizadas, e nenhuma linha é escrita

#### Scenario: Script aplicado
- **WHEN** o script roda com `--apply`
- **THEN** as 3 linhas passam a começar com `v1:`, decifram com a chave atual, e uma segunda execução reporta 0 a regravar

#### Scenario: Script não vaza segredo
- **WHEN** se captura a saída padrão e de erro do script
- **THEN** não contém nenhum valor decifrado nem o valor de nenhuma chave
