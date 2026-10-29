# 🔧 Variáveis de Ambiente

Documentação completa de todas as variáveis de ambiente necessárias para o projeto.

## Estrutura

```
projeto-feedback-prod/
├── .env                          # Variáveis de produção (NÃO commitar)
├── .env.local                    # Variáveis de desenvolvimento local (NÃO commitar)
├── .env.example                  # Template de variáveis (deve ser commitado)
├── packages/backend/
│   ├── .env                      # Backend vars em produção (NÃO commitar)
│   ├── .env.local               # Backend vars locais (NÃO commitar)
│   └── .env.example             # Template backend (commitar)
└── packages/frontend/
    ├── .env.local               # Frontend vars locais (NÃO commitar)
    └── .env.example             # Template frontend (commitar)
```

## Backend (NestJS + Prisma)

### Variáveis Obrigatórias

| Variável       | Descrição                    | Exemplo                                             |
| -------------- | ---------------------------- | --------------------------------------------------- |
| `DATABASE_URL` | String de conexão PostgreSQL | `postgresql://user:pass@localhost:5432/feedback_db` |
| `JWT_SECRET`   | Chave secreta for JWT tokens | `seu-secret-de-producao-muito-seguro`               |
| `NODE_ENV`     | Ambiente de execução         | `development`, `production`                         |
| `APP_PORT`     | Porta da API                 | `3001`                                              |

### Variáveis Opcionais

| Variável         | Descrição                         | Valor Padrão            |
| ---------------- | --------------------------------- | ----------------------- |
| `JWT_EXPIRATION` | Duração do token JWT              | `7d`                    |
| `CORS_ORIGIN`    | URL permitida para CORS           | `http://localhost:3000` |
| `API_VERSION`    | Prefixo de versão da API          | `v1`                    |
| `UPLOAD_DIR`     | Diretório para uploads            | `./uploads`             |
| `MAX_FILE_SIZE`  | Tamanho máximo de arquivo (bytes) | `5242880` (5MB)         |

### E-mail (SMTP)

Usado no reset de senha, no aviso de novo login e no aviso de senha alterada. Todas são opcionais para o backend
subir (nenhuma é exigida pelo schema).

| Variável        | Descrição                                       | Padrão                      | Em produção                             |
| --------------- | ----------------------------------------------- | --------------------------- | --------------------------------------- |
| `SMTP_HOST`     | Servidor SMTP                                   | vazio (e-mail só é logado)  | Esperada                                |
| `SMTP_PORT`     | Porta do servidor SMTP                          | `587`                       | Conforme o provedor                     |
| `SMTP_SECURE`   | TLS implícito (`true`) ou STARTTLS (`false`)    | `false`                     | Conforme a porta (465: `true`)          |
| `SMTP_USER`     | Usuário de autenticação                         | vazio (sem autenticação)    | Se o servidor exigir autenticação       |
| `SMTP_PASSWORD` | Senha de autenticação                           | vazio                       | Se o servidor exigir autenticação       |
| `MAIL_FROM`     | Remetente (`no-reply@seu-dominio.com`)          | `no-reply@example.com`      | Esperada, com domínio próprio           |

- `SMTP_PORT` vazio, só com espaços ou ausente equivale a não definido (o `MailService` usa `587`); valor não numérico,
  `0`, negativo ou decimal derruba a validação de ambiente na subida.
- `SMTP_SECURE` aceita `true`, `false`, `1` ou `0` (maiúsculas e minúsculas tanto faz); vazio equivale a não definido e
  qualquer outro valor derruba a validação de ambiente na subida.
- Sem `SMTP_HOST` o e-mail só é registrado no log e não é enviado. Em desenvolvimento isso é um aviso; em produção
  (assim como `MAIL_FROM` ausente ou de `example.com`) o backend sobe normalmente e registra um `error`.
- `docker-compose.prod.yml` repassa as seis ao backend; as que ficarem vazias no ambiente do host usam o padrão acima.

**Atualização (mudança no parse de `SMTP_SECURE`):** antes, qualquer texto não vazio virava `true`, inclusive
`"false"`. Agora `"false"` vale `false`. Ao atualizar:

- Porta 465 com `SMTP_SECURE="false"` (ou `"0"`, que também virava `true`): funcionava por acidente (TLS implícito). Passa a usar STARTTLS e o envio falha;
  defina `SMTP_SECURE=true`.
- Porta 587 com `SMTP_SECURE="false"`: passa a funcionar como o esperado (antes tendia a falhar).
- `SMTP_SECURE` vazio ou ausente já era `false`: nada muda.
- `yes`, `on`, `no`, `off` e qualquer valor fora de `true`/`false`/`1`/`0` fazem o backend recusar a subida na
  validação de ambiente (antes viravam `true`).

### Exemplo `.env` Backend

```bash
# Database
DATABASE_URL="postgresql://user:password@localhost:5432/feedback_db"

# JWT
JWT_SECRET="sua_chave_secreta_super_segura_aqui"
JWT_EXPIRATION="7d"

# Environment
NODE_ENV="development"
APP_PORT=3001

# CORS
CORS_ORIGIN="http://localhost:3000"

# API
API_VERSION="v1"
API_PREFIX="/api"
```

## Frontend (Next.js)

### Variáveis Obrigatórias

| Variável              | Descrição          | Exemplo                     |
| --------------------- | ------------------ | --------------------------- |
| `NEXT_PUBLIC_API_URL` | URL da API backend | `http://localhost:3001/api` |
| `NEXT_PUBLIC_ENV`     | Ambiente           | `development`, `production` |

> ⚠️ Todas as variáveis prefixadas com `NEXT_PUBLIC_` são **expostas no cliente**. Não coloque secrets aqui!

### Variáveis Opcionais

| Variável                    | Descrição                         | Valor Padrão |
| --------------------------- | --------------------------------- | ------------ |
| `NEXT_PUBLIC_API_TIMEOUT`   | Timeout em ms para requisições    | `30000`      |
| `NEXT_PUBLIC_MAX_FILE_SIZE` | Tamanho máximo de arquivo         | `5242880`    |
| `NEXT_PUBLIC_ANALYTICS_ID`  | ID do Google Analytics            | ``           |
| `NEXT_PUBLIC_SENTRY_DSN`    | DSN do Sentry para error tracking | ``           |

### Exemplo `.env.local` Frontend

```bash
# API
NEXT_PUBLIC_API_URL="http://localhost:3001/api"
NEXT_PUBLIC_API_TIMEOUT=30000

# Environment
NEXT_PUBLIC_ENV="development"
NEXT_PUBLIC_APP_DOMAIN="localhost"

# Feature Flags
NEXT_PUBLIC_ENABLE_FEEDBACK_EXPORT=true
NEXT_PUBLIC_ENABLE_ANALYTICS=true
```

## Setup Local

### 1. Backend

```bash
cd packages/backend

# Copiar template
cp .env.example .env.local

# Editar variáveis
nano .env.local  # ou seu editor preferido

# Executar migrations
yarn prisma migrate dev

# Iniciar desenvolvimento
yarn dev
```

### 2. Frontend

```bash
cd packages/frontend

# Copiar template
cp .env.example .env.local

# Editar variáveis
nano .env.local

# Iniciar desenvolvimento
yarn dev
```

## Boas Práticas de Segurança

### ✅ Faça

- Sempre use valores seguros em produção
- Diferencie secrets de desenvolvimento e produção
- Revise `.gitignore` para garantir que `.env` não seja commitado
- Use variáveis de ambiente para todas as configurações sensíveis
- Documente todas as variáveis necessárias

### ❌ Não Faça

- Não commite arquivos `.env` (use `.env.example`)
- Não coloque secrets em código-fonte
- Não use `NEXT_PUBLIC_` para informações sensíveis
- Não exporte credentials em logs
- Não reutilize secrets em múltiplos ambientes

## Variáveis por Ambiente

### Desenvolvimento Local

```bash
NODE_ENV=development
NEXT_PUBLIC_ENV=development
JWT_SECRET=dev-secret-123
DATABASE_URL=postgresql://user:pass@localhost:5432/feedback_dev
```

### Staging

```bash
NODE_ENV=staging
NEXT_PUBLIC_ENV=staging
JWT_SECRET=$(openssl rand -base64 32)
DATABASE_URL=postgresql://...staging...
```

### Produção

```bash
NODE_ENV=production
NEXT_PUBLIC_ENV=production
JWT_SECRET=$(openssl rand -base64 32)  # Gerar novo secret seguro
DATABASE_URL=postgresql://...production...
```

## Gerando Secrets Seguros

```bash
# JWT Secret
openssl rand -base64 32

# Session Secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Ou use um gerador online confiável
```

## Validação de Variáveis

O projeto valida automaticamente variáveis de ambiente no startup:

```bash
# Backend
yarn start  # Valida DATABASE_URL, JWT_SECRET, etc.

# Frontend
yarn dev    # Valida NEXT_PUBLIC_API_URL, etc.
```

Se alguma variável obrigatória estiver faltando, o servidor não iniciará e mostrará um erro claro.

## Troubleshooting

### Problema: "DATABASE_URL is required"

**Solução**: Certifique-se de que `.env.local` (backend) contém a variável corretamente:

```bash
DATABASE_URL="postgresql://user:password@localhost:5432/feedback_db"
```

### Problema: "API endpoint error" no frontend

**Solução**: Verificar se `NEXT_PUBLIC_API_URL` está correto:

```bash
# .env.local do frontend
NEXT_PUBLIC_API_URL="http://localhost:3001/api"
```

### Problema: "CORS error"

**Solução**: Certificar-se que `CORS_ORIGIN` no backend corresponde à URL do frontend:

```bash
# Backend .env.local
CORS_ORIGIN="http://localhost:3000"

# Frontend acessando a API
NEXT_PUBLIC_API_URL="http://localhost:3001/api"
```

## Referências

- [NestJS Configuration](https://docs.nestjs.com/techniques/configuration)
- [Next.js Environment Variables](https://nextjs.org/docs/basic-features/environment-variables)
- [Prisma Environment Variables](https://www.prisma.io/docs/reference/database-reference/connection-urls)
- [OWASP Environment Variable Security](https://owasp.org/www-community/configuration/Environment_variable)
