## ADDED Requirements

### Requirement: O Git SHALL ignorar arquivos de ambiente reais e material de chave
O `.gitignore` raiz SHALL ignorar todo arquivo `.env.*` que não seja exemplo, além de `*.pem`, `*.key` e o diretório
`ssl/`. Os arquivos de exemplo (`.env.example`, `.env.production.example`, `packages/backend/.env.docker.example`,
`packages/backend/.env.example`, `packages/frontend/.env.example`) SHALL continuar versionáveis.

#### Scenario: Variantes de ambiente ignoradas
- **WHEN** o desenvolvedor roda `git check-ignore -v .env.production .env.staging .env.development .env.test packages/backend/.env.local packages/backend/.env.docker packages/backend/.env.bak`
- **THEN** todos os caminhos são listados como ignorados

#### Scenario: Material de chave ignorado
- **WHEN** o desenvolvedor roda `git check-ignore -v ssl/cert.pem ssl/key.pem server.key`
- **THEN** os três caminhos são listados como ignorados

#### Scenario: Exemplos continuam rastreados
- **WHEN** o desenvolvedor roda `git check-ignore -v .env.example .env.production.example packages/backend/.env.docker.example`
- **THEN** a saída é vazia (código de saída 1) e `git ls-files '*.env*'` ainda lista os cinco arquivos de exemplo

### Requirement: Segredos SHALL ser barrados no commit e no CI
O repositório SHALL ter scan de segredo com gitleaks configurado em `.gitleaks.toml`, executado no hook `pre-commit`
(somente arquivos staged) e em um job de CI. O CI SHALL falhar quando o scan encontrar um segredo nos commits do PR
ou do push. O hook SHALL falhar o commit quando encontrar um segredo e SHALL avisar sem bloquear quando o binário
`gitleaks` não estiver instalado.

#### Scenario: Commit com segredo falso é barrado
- **WHEN** o desenvolvedor faz stage de um arquivo com um token de teste no formato reconhecido pelo gitleaks (gerado na hora, nunca commitado) e roda `git commit`
- **THEN** o hook `pre-commit` termina com código diferente de zero apontando arquivo e regra, e o commit não é criado

#### Scenario: Commit limpo passa
- **WHEN** o desenvolvedor faz stage apenas de `SECURITY.md` e `.env.example` e roda `gitleaks git --staged --redact --no-banner`
- **THEN** o comando termina com código 0

#### Scenario: Hook sem binário não bloqueia
- **WHEN** `gitleaks` não está no `PATH` e o desenvolvedor commita
- **THEN** o hook imprime um aviso em stderr e termina com código 0

#### Scenario: CI falha com segredo no PR
- **WHEN** um PR contém um commit com token de teste reconhecível pelo gitleaks
- **THEN** o job de secret scan em `.github/workflows/secret-scan.yml` termina em falha e o log não imprime o valor (uso de `--redact`)

### Requirement: Agentes SHALL NOT ler arquivos de ambiente reais
A lista `permissions.deny` de `.claude/settings.json` SHALL conter regras de `Read` para `.env`, `.env.local`,
`.env.bak`, `.env.docker`, `.env.production`, `.env.staging`, `.env.development` e `.env.test` em qualquer pasta, e
SHALL NOT bloquear os arquivos `*.example`. A mudança é aplicada pelo dono do repositório.

#### Scenario: Regras presentes
- **WHEN** o desenvolvedor roda `node -e "const d=require('./.claude/settings.json').permissions.deny; console.log(d.filter(x=>/\.env/.test(x)).length)"`
- **THEN** o número impresso é pelo menos 8 e nenhuma regra termina em `.example`

#### Scenario: Exemplo continua legível
- **WHEN** um agente tenta `Read` em `packages/backend/.env.example`
- **THEN** a leitura é permitida; já `Read` em `packages/backend/.env.local` é negada pelo sistema de permissões

### Requirement: A documentação de segurança SHALL usar placeholders óbvios e ter política de reporte
`SECURITY.md` SHALL substituir todo exemplo com aparência de credencial (segredo de aparência aleatória, URL com
usuário e senha, chave com prefixo de provedor) por placeholders no formato `<DEFINA_AQUI>`, de modo que o scan de
segredo passe sem allowlist para o arquivo. A seção "Reportar Vulnerabilidades" SHALL informar um canal de contato
real definido pelo dono, o prazo de resposta, o prazo de correção e o escopo, e SHALL NOT usar domínio de exemplo.

#### Scenario: Sem exemplos com cara de credencial
- **WHEN** o desenvolvedor roda `gitleaks dir SECURITY.md --redact --no-banner`
- **THEN** o comando termina com código 0, e `grep -n -E "sk-|secure_pass|feedback\.app" SECURITY.md` não retorna linhas

#### Scenario: Política de reporte completa
- **WHEN** o desenvolvedor lê a seção "Reportar Vulnerabilidades" de `SECURITY.md`
- **THEN** ela contém um canal de contato real, prazo de resposta, prazo de correção, escopo e a instrução de não abrir issue pública
