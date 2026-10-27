## Context

`CredentialCryptoService` cifra três colunas: `User.twoFactorSecret`, `SocialConnection.credential` e
`MarketplaceTag.affiliateTag`. Todas usam o mesmo formato `iv:tag:dados` e a mesma chave derivada por `scryptSync` a
cada chamada. O que está **correto e deve ser preservado**: AES-256-GCM (cifra autenticada) e IV aleatório de 12 bytes
por operação, e a falha ao decifrar dado adulterado.

## Decisions

- **Formato `v1:<iv>:<tag>:<dados>` (hex).** O prefixo `v1` não é hexadecimal, então nunca é confundido com o formato
  antigo (`iv:tag:dados` começa com 24 caracteres hex). `decrypt` olha o prefixo: `v1:` segue o caminho novo; o resto
  segue o caminho antigo. `encrypt` só emite `v1:`. Alternativa rejeitada: coluna de versão no banco (migration em três
  tabelas e acoplamento do schema a um detalhe de cifra).
- **Duas derivações, uma vez no boot.** Para o formato `v1`, a chave de 32 bytes vem de HKDF-SHA256
  (`crypto.hkdfSync`) sobre o segredo, com rótulo `feedback-pro:credential:v1`: o segredo agora é exigido com 32+ bytes
  de entropia (é uma chave, não uma senha), então um KDF lento não agrega e o salt fixo deixa de importar. Para ler o
  formato antigo, a chave legada continua `scryptSync(segredo, salt antigo, 32)`, calculada **uma vez** em
  `onModuleInit` por chave configurada (atual e anterior) e guardada em memória. `encrypt` e `decrypt` não chamam KDF.
  Alternativa rejeitada: manter scrypt também no `v1`, só cacheando: funciona, mas conserva uma dependência de salt fixo
  sem motivo e deixa o custo de CPU no boot.
- **Rotação por chave anterior, sem identificador de chave no texto.** `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` (opcional)
  entra na lista de chaves de leitura. `decrypt` tenta a atual e, se a etiqueta GCM falhar, a anterior; só falha se
  nenhuma servir. `encrypt` usa sempre a atual. Com no máximo duas chaves, tentar em ordem é mais simples que gravar um
  `kid` em cada valor, e a falha de autenticação do GCM é determinística. A chave anterior **não** passa pela checagem
  de tamanho mínimo (precisa aceitar a chave curta legada durante a migração) e **não** é obrigatória.
- **Reencriptação por script, não por migration.** `scripts/reencrypt-credentials.ts` (Nest `createApplicationContext`,
  sem HTTP) percorre as três colunas em lotes, decifra com qualquer chave conhecida e regrava em `v1:` com a atual;
  roda em **modo de simulação por padrão** (só conta e reporta quantas linhas mudariam) e só grava com `--apply`. É
  idempotente: linhas que já são `v1:` com a chave atual são puladas (detecção por tentar decifrar com a chave atual).
  Não imprime valor decifrado nem chave. Fica fora de `prisma migrate` porque precisa das chaves de ambiente e não deve
  rodar sozinha num `migrate deploy`.
- **Obrigatoriedade em produção no Zod, com `superRefine`.** `NODE_ENV === 'production'` exige:
  `CREDENTIAL_ENCRYPTION_KEY` (32+ bytes em UTF-8; a recomendação é `openssl rand -hex 32`, 64 caracteres),
  `REDIS_URL`, `FRONTEND_URL`, `API_BASE_URL` e `CORS_ORIGINS`. Fora de produção nada passa a ser obrigatório, para não
  quebrar `yarn dev` nem os testes. A mensagem de erro cita o **nome** da variável, nunca o valor.
- **Um nome só para CORS: `CORS_ORIGINS`.** É o plural porque a variável é uma lista (produção com painel e,
  eventualmente, um segundo domínio) e porque já é o nome de três exemplos e do guia de endurecimento do repositório
  (`.claude/skills/nestjs-seguranca-solid`). Alternativas rejeitadas: manter `FRONTEND_URL` como origem de CORS (mistura
  "para onde apontam os links" com "quem pode chamar a API") e manter `CORS_ORIGIN` (singular, exigiria mudar três
  exemplos e o `main.ts` do mesmo jeito). Em produção, `CORS_ORIGIN` definido sem `CORS_ORIGINS` falha no boot com
  mensagem de renomeação, para ninguém achar que restringiu a origem. `main.ts` lê a lista (cada item deve ser uma URL
  `http(s)` sem caminho; `*` é recusado porque o CORS usa `credentials: true`). Fora de produção o padrão continua
  `http://localhost:3000`.

## Risks / Trade-offs

- [Deploy com chave de cifra curta deixa de subir] -> intencional (era um estado inseguro silencioso). O caminho de
  migração com `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` está no `proposal.md` e na documentação, e dá para executá-lo sem
  perder dado.
- [Perder a chave atual e a anterior = perder os dados cifrados] -> inerente à cifra em repouso; o procedimento exige
  guardar a chave num cofre antes de rotacionar. Nenhuma recuperação automática é prometida.
- [Reencriptação interrompida no meio] -> segura: cada linha é regravada isoladamente, o `decrypt` lê ambos os formatos
  e as duas chaves, e o script pode ser rodado de novo.
- [`CORS_ORIGINS` obrigatório em produção pode derrubar um deploy que "funcionava" com o padrão `localhost`] -> o
  padrão `localhost` em produção só funcionava para quem acessava o painel de `localhost`; falhar no boot com mensagem
  clara é melhor que um CORS que não restringe o que o operador acha que restringe.
- [Ordem com as outras changes de Compose] -> o compose é editado por três changes; aplicar a deste na ordem descrita
  no `proposal.md` evita conflito. O Zod e o serviço de cifra (grupos 1-3) não dependem dessa ordem.
