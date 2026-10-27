## Decisão 1: gitleaks, não uma ferramenta npm

| Opção | Prós | Contras |
| --- | --- | --- |
| **gitleaks** (binário Go, regras prontas, `--staged`, `--redact`, config TOML) | padrão de mercado, rápido, funciona igual no hook e no CI, sem dependência Node | binário fora do `node_modules`; precisa instalar em cada máquina |
| secretlint (npm) | entra no `yarn install`, sem binário externo | menos regras prontas, mais lento, mais código no `package.json` |
| Só o secret scanning do GitHub | zero manutenção | indisponível neste repositório (plano free, privado; ver `enable-github-repo-protections`) |

Escolha: gitleaks. Versão fixada em um só lugar (variável no workflow) e a mesma recomendada em `docs/DEVELOPMENT.md`.
A sintaxe dos comandos (`gitleaks git --staged`, `gitleaks dir`) vale para a série 8.19 ou superior; o executor confere
com `gitleaks git --help` na versão fixada antes de escrever as tasks de CI. O CI baixa o binário da release oficial
com checksum e o roda direto, em vez de usar a action empacotada, para não depender de licença da action.

## Decisão 2: o hook não bloqueia sem binário; o CI é a garantia

O `commit-msg` já segue a convenção "ferramenta ausente: aviso e `exit 0`", porque o desenvolvedor roda em
Windows + WSL + Git Bash e nem sempre tem o binário no mesmo `PATH` do Git. Bloquear o commit por falta de binário
levaria as pessoas a usar `--no-verify`. O pre-commit avisa; o CI, que sempre tem o binário, falha o PR.

## Decisão 3: o CI olha só os commits novos

O histórico contém o segredo antigo (change `rotate-leaked-env-secrets`). Um scan do histórico inteiro falharia hoje
e para sempre, a menos que o dono purgue o histórico (decisão pendente). Por isso:

- PR: `gitleaks git --log-opts="<base>..<head>"` (só os commits do PR; checkout com `fetch-depth: 0`).
- Push na `main`: só o intervalo do push (`<before>..<after>`).
- O scan do histórico completo fica de fora; se o dono purgar o histórico, uma change futura pode ligá-lo.
- Não usar `.gitleaksignore` para esconder o vazamento antigo: o valor já está rotacionado, e a baseline só mascararia
  um sintoma.

## Decisão 4: `.claude/settings.json` não aceita exceção em deny

Regras `deny` não têm exceção para `*.example`, então a lista é explícita (nomes completos), em vez de `.env.*`. O
efeito colateral é que uma variante nova (`.env.qa`) não é coberta até entrar na lista; o `.gitignore` e o gitleaks
cobrem esse caso. Limite conhecido: a regra vale para a ferramenta `Read`; um `cat .env` via Bash não é barrado por ela.
Não é resolvido aqui.

## Risco: falso positivo e `.gitleaks.toml`

Começar com as regras padrão (`[extend] useDefault = true`) e só adicionar allowlist por caminho para os arquivos de
exemplo (`.env*.example`), nunca por regra inteira. Se um placeholder da documentação disparar, trocar o placeholder
(spec exige que `SECURITY.md` passe sem allowlist).
