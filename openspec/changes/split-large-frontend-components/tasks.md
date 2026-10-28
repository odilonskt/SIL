# Tasks

Rodar yarn, jest e eslint no Windows (ver `docs/DEVELOPMENT.md`); do WSL:
`cmd.exe /c "cd /d C:\Users\User\Desktop\projeto-feedback-prod && yarn --cwd packages/frontend <script>"`. No frontend,
`yarn lint` não corrige arquivos. Executor de todos os grupos: `frontend`. Base: branch limpa a partir de
`origin/main` (decisão do dono; o trecho do proposal sobre `origin/chore/organize-monorepo` está desatualizado). Um
commit por grupo; em cada grupo os testes vêm primeiro e precisam passar contra o código antigo antes de qualquer
movimento de código. Jest 30: a opção é `--testPathPatterns` (plural); `--testPathPattern` dos comandos abaixo é
rejeitada.

## 1. Linha de base

- [x] 1.1 Criar a branch limpa e anotar a linha de base: `type-check`, `test`, `lint` e `build`, com o total de testes e os tamanhos dos cinco arquivos. Verificar com `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend test && yarn --cwd packages/frontend lint && yarn --cwd packages/frontend build` e `wc -l` nos cinco arquivos (768, 593, 478, 473 e 446 linhas; o total de testes é a referência)

  Linha de base (branch `chore/split-large-frontend-components`, saída de `origin/main` em `3392579`; a branch já
  existia, então nada foi criado):
  - `type-check`: saída 0. `test`: 13 suítes, 72 testes, saída 0. `build`: saída 0.
  - `lint` (`eslint .`): saída diferente de 0 por erros anteriores (issue #245): 75 erros e 581 avisos em 201 arquivos.
    Nos cinco arquivos da change: `status/page.tsx` 0 erros e 10 avisos, `register-form.tsx` 0 e 5,
    `automation-wizard.tsx` 1 e 9, `connection-form-dialog.tsx` 0 e 5, `products-list.tsx` 0 e 5. O critério de saída é
    não aumentar erros nem avisos nos arquivos tocados, não zerar o `lint` do pacote.
  - Tamanhos (`wc -l`): `connection-form-dialog.tsx` 768, `automation-wizard.tsx` 593, `app/status/page.tsx` 478,
    `register-form.tsx` 473, `products-list.tsx` 446.

## 2. Página de status (`app/status/page.tsx`)

- [x] 2.1 Escrever primeiro os testes: inscrição (`POST /status/subscribe` com `{ email }` e o resultado exibido em sucesso e em erro), histórico (lista de `GET /status/incidents` com a variante de severidade correta) e formulário de incidentes de admin (`POST /status/incidents` e `PATCH /status/incidents/:id/resolve`). Mockar `@/lib/api` e `next-intl` e renderizar `StatusPage` (os três componentes ainda estão no mesmo arquivo). Verificar com `yarn --cwd packages/frontend test --testPathPattern=status` passando contra o código atual
- [x] 2.2 Mover tipos, rótulos e `POLL_INTERVAL_MS` para `components/status/status-types.ts` e os três componentes para arquivos próprios em `components/status/`; `app/status/page.tsx` fica com `StatusPage` e o `export default`. Verificar com os testes da 2.1 passando sem alteração e `git diff --stat -- packages/frontend/messages` vazio
- [x] 2.3 Conferir o polling: o teste da página avança 30 s com timers falsos e vê um segundo `GET /status`. Verificar com `yarn --cwd packages/frontend test --testPathPattern=status` passando

## 3. Lista de produtos (`components/products/products-list.tsx`)

- [x] 3.1 Escrever primeiro os testes de `ProductsList` com `@/lib/api` e `useAuth` mockados: busca com debounce de 400 ms (`GET /products` com `search` e `page: 1`), filtro de categoria enviado como query param, exclusão com confirmação (`DELETE /products/:id`) e sem confirmação (nada chamado), `PATCH /products/:id/approve` e recarga, erro exibido quando a carga falha, e testes de `formatPrice`. Verificar com `yarn --cwd packages/frontend test --testPathPattern=products-list` passando contra o código atual
- [x] 3.2 Extrair `use-products-list.ts`, `product-format.ts`, `product-stats-cards.tsx`, `products-pagination.tsx` e o cartão de produto, mantendo `ProductsList` como entrada. Verificar com os testes da 3.1 passando sem alteração e `grep -rn "api" packages/frontend/src/components/products/product-stats-cards.tsx packages/frontend/src/components/products/products-pagination.tsx` sem saída

## 4. Diálogo de conexão (`components/automations/connection-form-dialog.tsx`)

- [x] 4.1 Escrever primeiro os testes de caracterização da montagem da credencial, extraindo a função só no teste ou testando pelo diálogo: uma credencial válida por plataforma (as 11 do enum), um erro de campo obrigatório por plataforma (todas as 11 validam; `NOTION` é o `else` final), e o `POST /automation/connections` com `credential` em JSON. Verificar com `yarn --cwd packages/frontend test --testPathPattern=connection` passando contra o código atual
- [x] 4.2 Extrair `connection-schema.ts`, `build-connection-credential.ts` (função pura com os testes da 4.1 apontando para ela), `connection-platform-fields.tsx` e deixar o diálogo como casca. Verificar com os testes passando e `grep -nE "from \"react\"|<" packages/frontend/src/components/automations/build-connection-credential.ts` sem saída

## 5. Assistente de automação (`components/automations/automation-wizard.tsx`)

- [x] 5.1 Escrever primeiro os testes: `toCampaignPayload` equivalente (números só quando preenchidos), validação por passo (`STEP_FIELDS`: avançar sem canal, sem produto, sem template e com intervalo menor que 5 minutos é bloqueado), carga ao abrir (3 `GET`, conexões sem `TIKTOK_SHOP`) e o fluxo "salvar e ativar" com falha na ativação. Verificar com `yarn --cwd packages/frontend test --testPathPattern=automation-wizard` passando contra o código atual
- [x] 5.2 Extrair `wizard-schema.ts`, `use-wizard-options.ts`, `to-campaign-payload.ts` e `wizard-steps/` (um arquivo por passo), deixando em `automation-wizard.tsx` a navegação e o salvamento. Verificar com os testes passando sem alteração e `ls packages/frontend/src/components/automations/wizard-steps` listando 5 arquivos

## 6. Formulário de cadastro (`components/auth/register-form.tsx`), por último

- [x] 6.1 Depois de o trabalho local do dono em autenticação estar integrado na branch base, rebasear e conferir o que existe. Verificar com `git log --oneline -3 -- packages/frontend/src/components/auth/register-form.tsx` e `ls packages/frontend/src/components/auth/register-form.test.tsx`
  Observado na 6.1: não há trabalho local do dono em autenticação nesta branch (árvore limpa, sem rebase).
  `git log --oneline -3 -- packages/frontend/src/components/auth/register-form.tsx` mostra `bcc9b73`, `22547db` e
  `652a987`; `register-form.test.tsx` já está commitado (`bcc9b73`).
- [x] 6.2 Escrever primeiro `password-strength.test.ts` (`abc` = 20, `Abcdefg1` = 80, `Senha@123` = 100; rótulos `Fraca`/`Média`/`Forte` nos limites 39, 40, 79 e 80; classes `bg-destructive`, `bg-amber-500`, `bg-emerald-500`) e manter `register-form.test.tsx` passando. Verificar com `yarn --cwd packages/frontend test --testPathPattern="register-form|password-strength"` passando contra o código atual
- [x] 6.3 Extrair `register-schema.ts`, `password-strength.ts` e `password-toggle.tsx`, mantendo o formulário. Verificar com os testes da 6.2 passando sem alteração

## 7. Fechamento

- [x] 7.1 Conferir que nada de i18n, acessibilidade ou importadores mudou. Verificar com `git diff --stat origin/main...HEAD -- packages/frontend/messages` vazio e `git diff --name-only origin/main...HEAD` sem `connections-section.tsx`, `automations-page.tsx`, `app/register/page.tsx`, `app/products/page.tsx` e `app/admin/products/page.tsx`
- [x] 7.2 Rodar a suíte completa e registrar os novos tamanhos. Verificar com `yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend test && yarn --cwd packages/frontend lint && yarn --cwd packages/frontend build` (saída 0; total de testes igual ao da 1.1 mais os novos) e `wc -l` nos arquivos de entrada
- [x] 7.3 Registrar na descrição do PR os arquivos que conflitaram com as alterações locais do dono e a resolução. Verificar com a seção "Conflitos" preenchida (ou "sem conflitos") na descrição do PR

  Resultado final (para a descrição do PR):
  - `type-check` saída 0; `test` 20 suítes e 221 testes passando (linha de base: 13 suítes, 72 testes); `build` saída 0;
    `lint` (`eslint .`) continua com saída 1 por erros anteriores (issue #245): 74 erros (eram 75; um erro de
    `prefer-read-only-props` em `automation-wizard.tsx` deixou de existir) e 613 avisos (eram 581; todo o aumento está
    nos cinco testes novos, e nos arquivos de código divididos o total de avisos não subiu).
  - Tamanhos antes e depois: `connection-form-dialog.tsx` 768 para 159, `automation-wizard.tsx` 593 para 265,
    `app/status/page.tsx` 478 para 148, `register-form.tsx` 473 para 386, `products-list.tsx` 446 para 192.
  - `git diff --stat origin/main...HEAD -- packages/frontend/messages` vazio e nenhum importador alterado.

  Conflitos: sem conflitos. Não havia alteração local do dono nesta branch (base `origin/main`).

## Workflow follow-up

- `qa` percorre no navegador: criar uma conexão (Telegram e uma segunda plataforma), concluir o assistente nas duas formas (salvar rascunho e salvar e ativar), cadastrar um usuário, abrir `/status` e usar busca, filtro, exclusão e aprovação em `/products`.
- Análise do `devops`: sem impacto esperado em CI; confirmar que o tempo do `build` não piorou. Depois da revisão, arquivar a change.
