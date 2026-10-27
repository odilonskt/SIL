## Why

O arquivo `packages/backend/.env.local`, com um `JWT_SECRET` e uma `DATABASE_URL` reais, ficou versionado e continua
legível no histórico do Git. Verificado em 2026-10-27 com `git log --all --oneline -- packages/backend/.env.local`
(só metadados, sem ler o conteúdo): 7 commits tocam o caminho, de `492a687` (2026-02-25, onde entrou) a `62efa8f`
(2026-09-18, "stop tracking .env.local"), passando por `fff0b95`, `99f762a`, `0e953a4`, `8976d29` e `c3bf747`. Os
commits estão alcançáveis em `main` e nas 5 branches remotas (`git branch -r --contains 492a687`: `main`,
`chore/organize-monorepo`, `docs/redesign-site-shadcn-style`, `feat/public-api-metrics-and-mcp-server`,
`fix/ci-workflows`). Hoje o arquivo não é mais rastreado (`git ls-files` não o lista; `.gitignore:5` o ignora), mas
**remover um arquivo do índice não revoga o valor**: qualquer clone, fork, cache de CI ou pessoa com acesso de leitura
ao repositório privado ainda pode recuperá-lo.

Impacto se o `JWT_SECRET` vazado for o de algum ambiente real: quem o possui assina um JWT válido para qualquer
usuário. O backend confere a assinatura em `jwt.strategy.ts` (`secretOrKey: JWT_SECRET`) e, em seguida, exige uma linha
em `Session` (`auth.service.ts`, `isSessionActive`). Sem acesso ao banco o atacante não cria a linha de `Session`, mas
com a `DATABASE_URL` (também vazada) ele poderia criá-la. Os dois valores precisam ser tratados como comprometidos juntos.

Quem sente: o dono do produto (risco de tomada de contas e de acesso ao banco) e todos os usuários, se algum ambiente
real usou esses valores.

## What Changes

- Plano de remediação em ordem, com cada passo marcado como **HUMANO** ou **AGENTE** em `tasks.md`:
  1. HUMANO rotaciona o `JWT_SECRET` e a senha do usuário do banco em todo ambiente que usou os valores vazados, e
     inventaria (só nomes de variáveis, nunca valores) o que mais estava no arquivo no histórico, para rotacionar
     também esses itens.
  2. AGENTE/HUMANO invalida todas as sessões existentes sem migration destrutiva (apagar linhas de `Session` com
     `deleteMany`, sem mudar `schema.prisma`; ver `design.md`).
  3. AGENTE prova que o valor antigo deixou de valer (JWT assinado com o segredo antigo recebe 401).
  4. DONO decide a purga do histórico (`git filter-repo` + force-push + re-clone de todos). A purga **nunca** é
     automática: `design.md` registra as alternativas e a recomendação, a decisão fica explícita no `tasks.md`.
- Fora de escopo: reescrever o histórico por conta própria; prevenir novos vazamentos (change
  `add-secret-leak-prevention`); proteção de branch (change `enable-github-repo-protections`); mover o `JWT_SECRET`
  para um cofre de segredos.

## Capabilities

### New Capabilities
- `leaked-secret-remediation`: depois da rotação, nenhum valor de segredo vazado é aceito pelo backend, e a decisão
  sobre o histórico fica registrada e explícita.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de segredos -->

## Impact

- Nenhum arquivo de código muda. Ações em ambientes (variáveis de ambiente, senha do banco, tabela `Session`) e,
  se o dono decidir, reescrita do histórico do repositório.
- `docs/` e `SECURITY.md`: a seção "Rotação de JWT_SECRET" (SECURITY.md) já descreve o procedimento; esta change só
  registra a execução. Sem migration, sem variável nova.
- A rotação do `JWT_SECRET` desloga todos os usuários (esperado). O mesmo segredo assina o token pendente de 2FA
  (`auth.service.ts`, `jwtService.sign` com `TWO_FACTOR_PENDING_TTL`), então logins com 2FA em andamento também caem.
- Correção de fato frente ao briefing: o briefing dizia que a purga "exige que todos re-clonem". Confirmado, e também
  exige reabrir ou refazer PRs abertos (os SHAs mudam) e que o GitHub limpe o cache (suporte), ver `design.md`.
