## Contexto

`packages/backend/.env.local` (valores reais de `JWT_SECRET` e `DATABASE_URL`) esteve versionado de 2026-02-25
(`492a687`) a 2026-09-18 (`62efa8f`). O histórico com o valor está em `main` e nas 5 branches remotas. O repositório é
privado (`odilonskt/projeto-feedback-prod`), o que reduz mas não elimina a exposição: colaboradores, forks, clones
antigos, caches de CI e backups continuam com o conteúdo.

## Decisão 1: rotacionar é obrigatório; purgar é opcional

Rotacionar é o único passo que **revoga** o valor. Purgar só reduz exposição futura. Por isso a ordem é sempre
rotacionar, invalidar sessões, provar a rejeição e só então decidir sobre a purga.

## Decisão 2: invalidar sessões (sem migration destrutiva)

Dois mecanismos independentes já protegem o backend:

1. `jwt.strategy.ts` verifica a assinatura com o `JWT_SECRET` atual. Trocar o segredo invalida, por assinatura, todo
   JWT emitido antes (inclusive o token pendente de 2FA, assinado com o mesmo segredo).
2. `isSessionActive` exige uma linha em `Session` com o hash do token (`hashToken`) e `expiresAt` futuro. Apagar as
   linhas invalida tudo mesmo que o segredo não mude.

Alternativas para revogar:

| Opção | Efeito | Veredito |
| --- | --- | --- |
| Trocar `JWT_SECRET` e reiniciar | invalida todo JWT por assinatura; linhas antigas de `Session` viram lixo até expirarem | obrigatório (é a rotação) |
| `prisma.session.deleteMany({})` em script pontual | zera as sessões; sem mudar o esquema | recomendado junto da rotação, limpa o lixo e cobre o caso de a rotação falhar em alguma instância |
| `TRUNCATE "Session"` por SQL | igual ao anterior | aceitável, mesmo efeito |
| Migration que apaga/recria a tabela | muda esquema e histórico de migrations | descartada (regra do projeto: sem migration destrutiva, só `migrate deploy`) |
| `prisma migrate reset` | apaga todos os dados | proibido |

O script pontual vive fora do repositório (executado pelo dono/`devops` no ambiente) ou, se preferirem versioná-lo,
fica em `packages/backend/scripts/` numa change própria; esta change não adiciona código.

## Decisão 3: o que fazer com o histórico (decisão do DONO)

Estado desta decisão: **PENDENTE**. Preencher abaixo com data e responsável quando decidida.

| Alternativa | Prós | Contras |
| --- | --- | --- |
| A. Rotacionar e aceitar o histórico | zero risco operacional; nada quebra; o valor antigo já não abre nada depois da rotação | o valor antigo continua legível (inofensivo se a rotação foi completa e se o arquivo não tinha outros segredos); o próximo leitor do histórico pode estranhar |
| B. Purgar com `git filter-repo` | remove o arquivo de todo o histórico; scanners de segredo deixam de acusar os commits antigos | **destrutivo**: reescreve todos os SHAs, exige `git push --force` em todas as refs, todo colaborador re-clona, PRs abertos quebram, tags/releases apontam para SHAs antigos; GitHub mantém objetos órfãos em cache e PRs antigos até pedido ao suporte; só funciona se NINGUÉM fizer push do histórico antigo de volta |
| C. Criar repositório novo com histórico enxuto | corta o vínculo com o histórico antigo | perde issues/PRs/ligações; mais caro que B |

Recomendação do spec-writer (não vinculante): **A**, mais a rotação completa e `add-secret-leak-prevention`, a menos
que o dono precise do histórico limpo (auditoria, venda, abrir o código). Se escolher B, a sequência humana é:

1. Rotação (grupo 1 de `tasks.md`) concluída e provada primeiro; a purga não substitui a rotação.
2. Avisar todos os colaboradores e congelar pushes e merges.
3. Backup: `git clone --mirror` do repositório para um local seguro fora do repo.
4. Em um clone espelho novo, rodar `git filter-repo --invert-paths --path packages/backend/.env.local`
   (`git filter-repo` não está instalado nesta máquina; instalar via `pip install git-filter-repo`).
5. Conferir `git log --all --oneline -- packages/backend/.env.local` vazio e que `main` compila.
6. `git push --force --mirror origin` (ou por ref), com o dono presente; revisar as regras de proteção antes, pois a
   `main` hoje não tem proteção (ver `enable-github-repo-protections`).
7. Todos descartam o clone antigo e re-clonam; PRs abertos são refeitos; pedir ao suporte do GitHub a limpeza de
   objetos em cache (`gc` do lado do servidor) e a remoção de referências a PRs antigos.

Nenhum desses passos é executado por agente.

Registro da decisão:

- Data: ____
- Responsável: ____
- Escolha (A, B ou C): ____

## Riscos

- Rotacionar o `JWT_SECRET` desloga todos (esperado). Avisar antes, em horário de baixo uso.
- Rotacionar a senha do banco derruba conexões até todas as instâncias receberem a nova `DATABASE_URL`; atualizar
  banco e variáveis na mesma janela.
- O arquivo pode ter contido outros segredos além dos dois nomeados. O inventário de **nomes** de variável do arquivo
  histórico é feito pelo dono no próprio terminal (por exemplo `git show 492a687:packages/backend/.env.local | cut -d= -f1`),
  sem colar a saída com valores em nenhum chat, issue ou log.
