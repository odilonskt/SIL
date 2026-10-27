# Tasks

Legenda: **[HUMANO]** só o dono executa (credenciais, force-push, painéis); **[AGENTE]** o agente `devops` executa.
Nenhum passo imprime, cola ou commita valor de segredo. Nunca `prisma migrate reset`, `down -v` nem `prune`.

## 1. Rotação (HUMANO) — vem antes de tudo

- [ ] 1.1 [HUMANO] Listar os ambientes que usaram o `JWT_SECRET`/`DATABASE_URL` do histórico (dev compartilhado, staging, produção, CI) e anotar a lista na descrição do PR desta change, sem valores. Verificar com a lista presente na descrição do PR
- [ ] 1.2 [HUMANO] Inventariar só os **nomes** das variáveis que o arquivo tinha no histórico, no próprio terminal: `git show 492a687:packages/backend/.env.local | cut -d= -f1`. Não colar a saída com valores em lugar nenhum; rotacionar também cada item sensível além dos dois conhecidos. Verificar com a lista de nomes rotacionados registrada no PR
- [ ] 1.3 [HUMANO] Gerar `JWT_SECRET` novo (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) e nova senha do usuário do banco (`ALTER USER ... PASSWORD ...` no Postgres do ambiente); atualizar `JWT_SECRET` e `DATABASE_URL` em cada ambiente no mesmo momento. Verificar com `docker compose -f docker-compose.prod.yml config | grep -c -E "JWT_SECRET|DATABASE_URL"` retornando 2 ou mais, sem imprimir os valores
- [ ] 1.4 [HUMANO] Confirmar por escrito no PR: "valores novos aplicados em <ambientes>; os antigos não existem mais em nenhum ambiente". Verificar com o comentário presente no PR

## 2. Invalidar sessões e provar a rejeição (AGENTE devops, com o dono)

- [ ] 2.1 [AGENTE] Em um ambiente de teste local (compose de dev, banco descartável) gerar um JWT com payload fictício assinado por um segredo diferente do do backend e chamar `GET /api/v1/auth/me` com ele no cookie `access_token`. Verificar com `curl -s -o /dev/null -w "%{http_code}" --cookie "access_token=<jwt-de-teste>" http://127.0.0.1:3001/api/v1/auth/me` imprimindo `401`
- [ ] 2.2 [AGENTE] Documentar em `docs/DEPLOY.md` (seção de segurança/rotação) o procedimento de invalidar sessões sem migration: trocar o segredo e rodar `prisma.session.deleteMany({})` em script pontual (ou `TRUNCATE "Session"`), com o aviso de que desloga todos. Verificar com `grep -n -i "deleteMany\|TRUNCATE" docs/DEPLOY.md` mostrando o procedimento
- [ ] 2.3 [HUMANO] Em cada ambiente real, depois de aplicar os valores novos, esvaziar `Session` com o procedimento da 2.2 e reiniciar o backend. Verificar com contagem de `Session` igual a 0 logo após o procedimento e `yarn --cwd packages/backend prisma migrate status` sem divergência
- [ ] 2.4 [HUMANO] Em um ambiente real, repetir uma requisição autenticada com um cookie anterior à rotação. Verificar com resposta 401 e login novo funcionando (resposta 200 no login)

## 3. Estado do repositório (AGENTE)

- [ ] 3.1 [AGENTE] Conferir que o arquivo continua fora do índice e ignorado: `git ls-files packages/backend/.env.local` vazio e `git check-ignore -v packages/backend/.env.local` apontando `.gitignore:5`. Verificar com esses dois comandos
- [ ] 3.2 [AGENTE] Reconferir o escopo do vazamento sem ler conteúdo: `git log --all --oneline -- packages/backend/.env.local` (7 commits) e `git branch -r --contains 492a687`. Registrar no PR quais refs remotas o contêm. Verificar com a saída colada (só SHAs e nomes de branch)

## 4. Decisão sobre o histórico (DONO — nunca automática)

- [ ] 4.1 [HUMANO] Ler a "Decisão 3" de `design.md` e registrar ali data, responsável e escolha (A rotacionar e aceitar, B purgar, C repositório novo). Verificar com a seção "Registro da decisão" preenchida
- [ ] 4.2 [HUMANO, somente se a escolha for B] Executar o procedimento de purga descrito em `design.md` (backup espelho, `git filter-repo --invert-paths --path packages/backend/.env.local`, `git push --force`, re-clone de todos, limpeza no suporte do GitHub), depois de `enable-github-repo-protections` estar decidida. Verificar num clone novo com `git log --all --oneline -- packages/backend/.env.local` vazio
- [ ] 4.3 [AGENTE] Nenhum agente roda `git filter-repo`, `git filter-branch`, `bfg` nem `git push --force`. Verificar com `grep -n -E "filter-repo|filter-branch|bfg|push --force" openspec/changes/rotate-leaked-env-secrets/tasks.md` mostrando apenas as menções descritivas das tasks HUMANO

## Workflow follow-up

`qa` repete 2.1 e 2.4 de forma independente; `devops` registra a análise do que sobrou (itens da 1.2) e abre issue para
`add-secret-leak-prevention` se ainda não estiver em andamento; arquivar a change só depois que o dono preencher o
registro da decisão em `design.md` e revisar (`openspec archive`).
