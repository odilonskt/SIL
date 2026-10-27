## ADDED Requirements

### Requirement: Segredos vazados SHALL ser rotacionados antes de qualquer outra ação
Todo ambiente que usou o `JWT_SECRET` e a credencial de banco presentes no histórico de
`packages/backend/.env.local` SHALL passar a usar valores novos, gerados de forma aleatória e nunca commitados. O
agente SHALL NOT ler, imprimir ou copiar o valor antigo; a verificação usa apenas nomes de variáveis, tamanhos e
códigos de resposta HTTP.

#### Scenario: Valor novo no ambiente
- **WHEN** o dono conclui a rotação em um ambiente e o agente consulta o painel/variáveis só por nome (por exemplo `docker compose -f docker-compose.prod.yml config | grep -c JWT_SECRET`)
- **THEN** a variável existe, e o dono confirma por escrito na task 1.4 que o valor é diferente do histórico

#### Scenario: O arquivo vazado continua fora do índice
- **WHEN** alguém roda `git ls-files packages/backend/.env.local`
- **THEN** a saída é vazia

### Requirement: Token assinado com o segredo antigo SHALL ser rejeitado
Depois da rotação do `JWT_SECRET`, o backend SHALL responder 401 a qualquer requisição autenticada cujo cookie
`access_token` tenha sido assinado com o segredo antigo, mesmo que ele ainda não tenha expirado.

#### Scenario: JWT forjado com o segredo antigo
- **WHEN** um JWT de teste (payload fictício, `exp` futuro) assinado com um segredo diferente do atual é enviado no cookie `access_token` para `GET /api/v1/auth/me`
- **THEN** a resposta é 401, porque `jwt.strategy.ts` rejeita a assinatura inválida antes de consultar `Session`

#### Scenario: Token legítimo emitido antes da rotação
- **WHEN** um usuário que logou antes da rotação repete uma requisição autenticada com o cookie antigo
- **THEN** a resposta é 401 e o usuário precisa fazer login de novo

### Requirement: Sessões existentes SHALL poder ser invalidadas sem migration destrutiva
O procedimento de invalidação de sessões SHALL usar apenas remoção das linhas da tabela `Session` (por exemplo
`prisma.session.deleteMany({})` em script pontual executado por quem tem acesso ao banco), SHALL NOT alterar
`prisma/schema.prisma`, SHALL NOT apagar migrations e SHALL NOT usar `prisma migrate reset`.

#### Scenario: Sessões removidas, esquema intacto
- **WHEN** o procedimento é executado e depois roda `yarn --cwd packages/backend prisma migrate status`
- **THEN** o comando informa que não há migrations pendentes nem divergência, e uma consulta de contagem em `Session` retorna 0 antes de novos logins

#### Scenario: Sessão apagada derruba o token mesmo com o segredo certo
- **WHEN** a linha de `Session` de um usuário é removida e ele repete a requisição com o cookie ainda não expirado
- **THEN** a resposta é 401 ("Sessão inválida ou expirada", `isSessionActive` retorna falso)

### Requirement: A purga do histórico SHALL ser decisão explícita do dono
O repositório SHALL NOT ter o histórico reescrito, nem `git push --force`, por nenhum agente nem script. A decisão
(rotacionar e aceitar o histórico, ou purgar) SHALL ficar registrada em `design.md` com data e responsável antes de
qualquer reescrita.

#### Scenario: Nenhum agente reescreve o histórico
- **WHEN** a change é aplicada pelo agente `devops`
- **THEN** nenhum comando `git filter-repo`, `git filter-branch`, `bfg` ou `git push --force*` aparece nas tasks marcadas como AGENTE

#### Scenario: Purga decidida e verificada
- **WHEN** o dono decide purgar e conclui o procedimento humano
- **THEN** `git log --all --oneline -- packages/backend/.env.local` num clone novo retorna vazio, e a decisão consta em `design.md`
