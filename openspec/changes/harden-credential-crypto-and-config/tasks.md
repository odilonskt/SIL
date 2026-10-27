Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); a partir do WSL use `cmd.exe /c "cd /d <caminho> && yarn ..."`.
Em toda correção a ordem é: teste que reproduz a falha e **falha**, depois a correção, depois `security-review`.
Nenhum valor de chave, senha ou token entra em teste, log, PR ou documentação: use valores sintéticos gerados no teste.
Ordem entre changes: os grupos 1 a 3 (backend) não dependem das outras; o grupo 4 (devops) vem **depois** de
`fix-prod-compose-runtime` e dos grupos 1-3 de `harden-compose-network-exposure`, que editam o mesmo `backend.environment`.

## 1. Serviço de cifra (backend)

- [ ] 1.1 Criar (ou estender, se `add-specs-for-untested-modules` já o criou) `shared/crypto/credential-crypto.service.spec.ts` com os cenários de `credential-encryption`: derivação única (espiões em `scryptSync` e `hkdfSync` antes e depois de 100 chamadas), `v1:` com IV de 12 bytes, ida e volta, leitura de fixture no formato antigo (gerada no próprio teste com `scryptSync` e o salt antigo), adulteração, rotação com chave anterior, chave desconhecida, boot sem chave em desenvolvimento. Verificar com `yarn --cwd packages/backend test --testPathPattern=credential-crypto` e **confirmar que derivação única, `v1:` e rotação FALHAM** contra o código atual
- [ ] 1.2 Reescrever `credential-crypto.service.ts`: `onModuleInit` deriva uma vez (HKDF-SHA256 com rótulo `feedback-pro:credential:v1` para `v1`; scrypt com o salt antigo só para ler o formato antigo) para a chave atual e para `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS`; `encrypt` emite `v1:<iv>:<tag>:<dados>` com a atual; `decrypt` distingue pelo prefixo, tenta a atual e depois a anterior, e falha se nenhuma servir; sem chave continua lançando `InternalServerErrorException`; manter AES-256-GCM e IV aleatório de 12 bytes. Verificar com `yarn --cwd packages/backend test --testPathPattern="credential-crypto|two-factor|marketplace-tags|social-connections|sales-posts"` passando e `yarn --cwd packages/backend type-check`
- [ ] 1.3 Rodar `security-review` sobre o diff do grupo 1 (foco: nenhum caminho decifra sem autenticar a etiqueta GCM; nenhuma chave ou texto decifrado em log ou mensagem de erro). Verificar com o relatório sem achado de severidade média ou alta em aberto

## 2. Schema Zod e CORS (backend)

- [ ] 2.1 Criar `config/env.schema.spec.ts` com os cenários de `credential-encryption` (chave ausente, curta, longa, desenvolvimento) e de `production-config-consistency` (obrigatórias em produção listadas de uma vez, conjunto completo, desenvolvimento e teste intactos, `CORS_ORIGINS` com lista, com `*`, `CORS_ORIGIN` antigo sem o novo, mensagens sem valores). Verificar com `yarn --cwd packages/backend test --testPathPattern=env.schema` e **confirmar que os cenários de produção FALHAM** contra o schema atual
- [ ] 2.2 Em `config/env.schema.ts`: declarar `CORS_ORIGINS` e `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` (opcional, sem tamanho mínimo), e um `superRefine` para `NODE_ENV=production` que exige `CREDENTIAL_ENCRYPTION_KEY` (32+ bytes), `REDIS_URL`, `FRONTEND_URL`, `API_BASE_URL` e `CORS_ORIGINS`, recusa `*` e trata `CORS_ORIGIN` legado; mensagens só com nomes. Verificar com `yarn --cwd packages/backend test --testPathPattern=env.schema && yarn --cwd packages/backend type-check`
- [ ] 2.3 Em `main.ts` (`enableCors`, linha 66), trocar `FRONTEND_URL` pela lista de `CORS_ORIGINS` (padrão `http://localhost:3000` fora de produção). Verificar com `yarn --cwd packages/backend type-check` e, subindo `yarn dev:backend` com `CORS_ORIGINS=http://localhost:3000`, `curl -s -D - -o /dev/null -H "Origin: http://localhost:3000" http://127.0.0.1:3001/api/v1/status` mostrando `access-control-allow-origin: http://localhost:3000` e o mesmo comando com `Origin: https://outro.example` sem esse cabeçalho

## 3. Script de reencriptação (backend)

- [ ] 3.1 Escrever o teste do script (`scripts/reencrypt-credentials.spec.ts`, com Prisma e serviço de cifra falsos): simulação não grava, `--apply` regrava as três colunas em `v1:`, segunda execução reporta 0, saída sem texto decifrado nem chave. Verificar com `yarn --cwd packages/backend test --testPathPattern=reencrypt-credentials` falhando por o script não existir
- [ ] 3.2 Implementar `scripts/reencrypt-credentials.ts` (contexto Nest sem HTTP, lotes por `id`, escrita linha a linha por `updateMany` com `where: { id }` e a coluna lida, só com `--apply`) e a entrada `reencrypt:credentials` em `packages/backend/package.json`. Verificar com `yarn --cwd packages/backend test --testPathPattern=reencrypt-credentials && yarn --cwd packages/backend type-check`
- [ ] 3.3 Rodar `security-review` sobre os diffs dos grupos 2 e 3. Verificar com o relatório sem achado de severidade média ou alta em aberto

## 4. Compose, exemplos e documentação (devops)

- [ ] 4.1 Em `docker-compose.prod.yml` (`backend.environment`), acrescentar `CREDENTIAL_ENCRYPTION_KEY`, `FRONTEND_URL`, `API_BASE_URL` e `CORS_ORIGINS` como `${VAR:?mensagem}` (sem valor padrão), e remover `CORS_ORIGIN`; não tocar em `ports`, senhas nem `REDIS_URL` (outras changes). Verificar com `docker compose -f docker-compose.prod.yml config` sem as variáveis saindo com erro que cita a variável, e com um `.env` temporário de teste (valores sintéticos, fora do Git) imprimindo as quatro em `services.backend.environment`
- [ ] 4.2 Acrescentar às quatro listas `.env.example`, `.env.production.example`, `packages/backend/.env.example` e `packages/backend/.env.docker.example` os cinco nomes (`CREDENTIAL_ENCRYPTION_KEY` vazia com `openssl rand -hex 32` em comentário; `FRONTEND_URL`, `API_BASE_URL`, `CORS_ORIGINS` e `REDIS_URL` com exemplos locais), trocando `CORS_ORIGIN` por `CORS_ORIGINS`. Verificar com `for f in .env.example .env.production.example packages/backend/.env.example packages/backend/.env.docker.example; do grep -c -E "^(CREDENTIAL_ENCRYPTION_KEY|FRONTEND_URL|API_BASE_URL|CORS_ORIGINS|REDIS_URL)=" $f; done` imprimindo 5 quatro vezes
- [ ] 4.3 Atualizar `docs/DEPLOY.md`, `docs/ENVIRONMENT_VARIABLES.md`, `docs/PRODUCTION_SETUP.md` e `SECURITY.md`: nome `CORS_ORIGINS`, as cinco variáveis exigidas em produção, e o procedimento de rotação da chave de cifra (gerar chave nova, mover a antiga para `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS`, `yarn --cwd packages/backend reencrypt:credentials` em simulação e depois com `--apply`, remover a anterior). Verificar com `grep -rnE "CORS_ORIGIN\b" docker-compose.yml docker-compose.prod.yml .env.example .env.production.example packages/backend/.env.example packages/backend/.env.docker.example docs SECURITY.md` sem resultado
- [ ] 4.4 Prova integrada com valores sintéticos: subir o backend com `NODE_ENV=production` e a chave curta (deve falhar no boot citando só o nome), depois com chave de 64 caracteres e as demais variáveis (deve subir e responder 200 em `/api/v1/status`). Verificar com a saída do boot anexada ao PR, sem nenhum valor de variável

## 5. Fechamento

- [ ] 5.1 [backend] Rodar a suíte inteira, tipos e lint sem `--fix`. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 5.2 [devops] Conferir em cada ambiente real (humano) se a `CREDENTIAL_ENCRYPTION_KEY` atual tem 32+ bytes; se não tiver, seguir o procedimento de rotação da 4.3 **antes** do deploy desta change. Verificar com o registro, por ambiente, de "chave conforme" ou "rotacionada" (sem o valor)

## Workflow follow-up

`qa` repete 2.3 e 4.4 e confirma que 2FA e publicação continuam funcionando com dados antigos e novos; `devops` analisa a ordem de aplicação com `fix-prod-compose-runtime` e `harden-compose-network-exposure` e o plano de rotação por ambiente; arquivar a change só depois da revisão (`openspec archive`).
