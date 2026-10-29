# 🔐 Guia de Segurança

Boas práticas e diretrizes de segurança para o projeto `projeto-feedback-prod`.

## 📋 Índice

1. [Autenticação e Autorização](#autenticação-e-autorização)
2. [Segurança de Dados](#segurança-de-dados)
3. [Variáveis de Ambiente](#variáveis-de-ambiente)
4. [Dependências](#dependências)
5. [CORS e Headers](#cors-e-headers)
6. [Validação de Entrada](#validação-de-entrada)
7. [SQL Injection](#sql-injection)
8. [CSRF Protection](#csrf-protection)
9. [Rate Limiting](#rate-limiting)
10. [Logging e Monitoramento](#logging-e-monitoramento)

## 🔑 Autenticação e Autorização

### JWT (JSON Web Tokens)

**✅ Boas Práticas:**

```typescript
// ✓ Correto: JWT com HttpOnly cookie
res.cookie('access_token', token, {
  httpOnly: true,
  secure: true, // HTTPS apenas
  sameSite: 'strict',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 dias
});
```

```typescript
// ❌ Evitar: JWT em localStorage (XSS vulnerability)
localStorage.setItem('token', token);
```

**Configuração de Segurança:**

```env
# .env
JWT_SECRET=your-ultra-secure-secret-key-min-32-chars
JWT_EXPIRATION=7d
JWT_REFRESH_EXPIRATION=30d
```

### Senhas

**✅ Boas Práticas:**

```typescript
// ✓ Correto: Hashing com bcrypt
import * as bcrypt from 'bcryptjs';

const hashedPassword = await bcrypt.hash(plainPassword, 10); // 10 rounds
const isValid = await bcrypt.compare(plainPassword, hashedPassword);
```

```typescript
// ❌ Evitar: Armazenar senhas em texto plano
const user = await prisma.user.create({
  data: { password: plainPassword }, // NUNCA!
});
```

### Decoradores de Autorização

```typescript
// ✓ Correto: Guard customizado para verificar permissions
@UseGuards(JwtAuthGuard)
@Post('admin/delete-user/:id')
deleteUser(@Param('id') id: string, @CurrentUser() user: User) {
  if (user.role !== 'ADMIN') {
    throw new ForbiddenException('Only admins can delete users');
  }
  // ...
}
```

## 🛡️ Segurança de Dados

### Proteção de Dados Sensíveis

**Nunca exponha em logs:**

- Senhas
- Tokens
- API Keys
- Números de cartão
- SSN/CPF

```typescript
// ✓ Correto
logger.info(`User ${user.id} logged in`);

// ❌ Errado
logger.info(`User logged in with password ${password}`);
```

### Criptografia

```typescript
// ✓ Para dados sensíveis
import * as crypto from 'crypto';

function encryptSensitiveData(data: string, key: string) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(key), iv);
  let encrypted = cipher.update(data, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}
```

## 🔐 Variáveis de Ambiente

### ✅ Boas Práticas

```env
# ✓ Valores seguros em produção
JWT_SECRET=gVkYp2s5v8x!@#$%^&*()_+-=[]{}0000
DATABASE_URL=postgresql://secure_user:secure_pass@prod.db.com:5432/feedback
API_KEY=sk-proj-xyz789abc123...
```

```typescript
// ✓ Validar no startup
if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}
```

### ❌ Evitar

```env
# ❌ Valores fracos ou hardcoded
JWT_SECRET=secret123
DATABASE_URL=postgresql://root:root@localhost/feedback
```

```typescript
// ❌ Secrets em código
const JWT_SECRET = 'hardcoded-secret';
```

## 📦 Dependências

### Verificar Vulnerabilidades

```bash
# Verificar vulnerabilidades conhecidas
yarn audit

# Atualizar dependências
yarn upgrade-interactive

# Verificar licenses
yarn exec license-check
```

### Manter Atualizado

```bash
# Executado em cada PR (veja .github/workflows/backend.yml)
npm audit
npm update --depth 3
```

## 🔗 CORS e Headers Seguros

### Configuração Segura

```typescript
// ✓ Correto: CORS restritivo
import helmet from '@nestjs/helmet';

@Module({
  imports: [HelmetModule],
})
export class AppModule {}

// app.module.ts
app.use(helmet());
app.enableCors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});
```

### Headers Importantes

```typescript
// Helmet adiciona automaticamente:
// - X-Frame-Options: DENY
// - X-Content-Type-Options: nosniff
// - X-XSS-Protection: 1; mode=block
// - Content-Security-Policy
```

## ✔️ Validação de Entrada

### DTOs com class-validator

```typescript
// ✓ Correto
import { IsEmail, IsString, MinLength } from 'class-validator';

export class CreateUserDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsString()
  @Length(3, 100)
  name: string;
}

// ✓ Validar automaticamente
@Post('register')
@UsePipes(new ValidationPipe())
register(@Body() createUserDto: CreateUserDto) {
  // Data já foi validada
}
```

```typescript
// ❌ Evitar: Aceitar qualquer input
@Post('register')
register(@Body() body: any) {
  // Sem validação!
}
```

### Sanitização

```typescript
import { sanitize } from 'class-sanitizer';

export class CommentDto {
  @IsString()
  @Trim()
  @Transform(({ value }) => value.replace(/<[^>]*>/g, '')) // Remove HTML
  content: string;
}
```

## 🚫 SQL Injection

### Prisma (Safe por Padrão)

```typescript
// ✓ Correto: Prisma previne SQL injection
const user = await prisma.user.findUnique({
  where: { email: userInput }, // Parametrizado automaticamente
});

// ✓ Correto: Com query builder seguro
const users = await prisma.user.findMany({
  where: {
    email: {
      contains: searchTerm, // Escapado automaticamente
      mode: 'insensitive',
    },
  },
});
```

```typescript
// ❌ Evitar: Raw queries (se necessário, usar parametrização)
// const users = await prisma.$queryRaw`SELECT * FROM user WHERE email = ${email}`;
// Mesmo assim, Prisma parametriza automaticamente
```

## 🛡️ CSRF Protection

### Backend

```typescript
// ✓ CSRF tokens para estado mutável
@Post('feedback')
@UseGuards(JwtAuthGuard, CsrfGuard)
createFeedback(
  @Body() createFeedbackDto: CreateFeedbackDto,
  @Headers('x-csrf-token') csrfToken: string,
) {
  // Token validado pelo guard
}
```

### Frontend

```typescript
// ✓ Enviar CSRF token em headers
const response = await api.post('/feedback', data, {
  headers: {
    'x-csrf-token': getCsrfToken(), // Função que busca o token
  },
});
```

## 🚦 Rate Limiting

### Backend

```typescript
// ✓ Implementado em main.ts
import { RateLimiterMemory } from 'rate-limiter-flexible';

const rateLimiter = new RateLimiterMemory({
  points: 100, // Número de requisições
  duration: 15 * 60, // Por 15 minutos
});

app.use((req, res, next) => {
  rateLimiter
    .consume(req.ip)
    .then(() => next())
    .catch(() => {
      res.status(429).json({ message: 'Too many requests' });
    });
});
```

### Endpoints Críticos

```typescript
// ✓ Rate limit restritivo para login
@Post('login')
@RateLimit({ limit: 5, windowMs: 15 * 60 * 1000 })
login(@Body() loginDto: LoginDto) {
  // Máximo 5 tentativas em 15 minutos
}
```

## 📊 Logging e Monitoramento

### ✅ Boas Práticas

```typescript
// ✓ Log sem dados sensíveis
logger.info(`User ${user.id} updated profile`, {
  userId: user.id,
  timestamp: new Date(),
});

logger.warn(`Failed login attempt`, {
  email: email,
  ipAddress: req.ip,
  timestamp: new Date(),
});
```

```typescript
// ❌ Evitar
logger.info(`Password changed: ${oldPassword} -> ${newPassword}`);
logger.error(`API Key: ${process.env.API_KEY}`);
```

### Monitoramento

```typescript
// ✓ Usar ferramentas de APM
import { Sentry } from '@nestjs/sentry';

@Module({
  imports: [
    SentryModule.forRoot({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV,
    }),
  ],
})
export class AppModule {}
```

## 🔄 Checklist de Segurança Pré-Deploy

- [ ] Todas as variáveis de ambiente configuradas com valores seguros
- [ ] JWT_SECRET é uma string forte (min 32 caracteres)
- [ ] DATABASE_URL aponta para banco de dados seguro
- [ ] HTTPS habilitado em produção
- [ ] CORS restringido para domínios conhecidos
- [ ] Helmet headers configurado
- [ ] Rate limiting habilitado
- [ ] Logging não expõe dados sensíveis
- [ ] Senhas hasheadas com bcrypt (10+ rounds)
- [ ] Nenhum token ou secret em código-fonte
- [ ] Todas as dependências sem vulnerabilidades conhecidas (`yarn audit`)
- [ ] HTTPS/TLS certificado válido
- [ ] Backup automático de banco de dados configurado
- [ ] Monitoramento e alertas ativados
- [ ] Logs centralizados e analisáveis

## 🚨 Resposta a Incidentes

### Se houver vazamento de secret

```bash
1. Revogar o secret comprometido imediatamente
2. Gerar novo secret seguro
3. Atualizar em todas as instâncias
4. Revisar logs para acesso não autorizado
5. Notificar usuários afetados
6. Documentar o incidente
```

### Exemplo: Rotação de JWT_SECRET

```bash
# 1. Gerar novo secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 2. Atualizar .env em produção
JWT_SECRET=novo_secret_aqui

# 3. Usuários serão logados denovo (tokens inválidos)
# Isso é esperado e seguro

# 4. Revisar logs para atividade anômala
tail -f /var/log/app/audit.log
```

## 📚 Referências

- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [NestJS Security](https://docs.nestjs.com/security/authentication)
- [Helmet.js](https://helmetjs.github.io/)
- [Rate Limiter Flexible](https://github.com/animir/rate-limiter-flexible)
- [Prisma Security](https://www.prisma.io/docs/guides/security)
- [Next.js Security](https://nextjs.org/learn/seo/security)
- [NIST Cybersecurity Framework](https://www.nist.gov/cyberframework)

## 🛰️ Alertas e varreduras do GitHub (ação do dono nas Settings)

Estas chaves não são arquivos do repositório: só quem administra o repositório liga, em **Settings → Advanced Security**
(antes "Code security and analysis"). Estado verificado em 2026-10-28 por `gh api` (apenas GET; repositório
`odilonskt/projeto-feedback-prod`, **privado**, conta de usuário):

| Recurso | Estado | Ação humana | Verificar |
| --- | --- | --- | --- |
| Dependabot alerts | ligado (204) | nenhuma | `gh api repos/odilonskt/projeto-feedback-prod/vulnerability-alerts -i` responde 204 |
| Dependabot security updates | ligado (`enabled: true`) | nenhuma | `gh api repos/odilonskt/projeto-feedback-prod/automated-security-fixes` |
| Dependabot version updates | só vale depois que `.github/dependabot.yml` chegar à `main` | mergear o PR que o traz; em Insights → Dependency graph → Dependabot conferir que `/` e os pacotes aparecem | aba Dependabot sem erro |
| Secret scanning e push protection | **desligado** (404 "Secret scanning is disabled") | ligar ambos, se o plano oferecer | `gh api repos/odilonskt/projeto-feedback-prod/secret-scanning/alerts` responde 200 |
| Code scanning (CodeQL) | **desligado** (403 "not enabled") | ligar (default setup) ou criar `codeql.yml`, se o plano oferecer | `gh api repos/odilonskt/projeto-feedback-prod/code-scanning/default-setup` responde 200 |
| Private vulnerability reporting | não disponível/desligado (404) | ligar em Settings → Advanced Security, se existir a opção | `gh api repos/odilonskt/projeto-feedback-prod/private-vulnerability-reporting` responde 200 |

**Ressalva do plano:** em repositório privado de conta de usuário no plano gratuito, secret scanning, push protection e
code scanning são recursos pagos (GitHub Secret Protection / Code Security) ou exigem repositório público; a issue #27
já registra o 403/404 de proteção de branch e secret scanning nesse plano. Se a opção não aparecer em Settings, é o plano,
não um erro de configuração: a decisão (pagar, tornar público depois de rotacionar os segredos, ou compensar com o
gate de CI e os hooks) é do dono e fica registrada em `openspec/changes/enable-github-repo-protections/design.md`.
Dependabot alerts e security updates funcionam em qualquer plano. Não ligue nada por `gh api` com `PUT`/`PATCH`.

## 🤝 Reportar Vulnerabilidades

Se encontrar uma vulnerabilidade:

1. **NÃO** a publique em issues do GitHub
2. Envie um email para `security@feedback.app` (exemplo)
3. Inclua:
   - Descrição da vulnerabilidade
   - Passos para reproduzir
   - Impacto potencial
   - Sua sugestão de fix (opcional)

Responderemos em até 48 horas.

> O relato privado pelo GitHub (Security → Report a vulnerability) **não está ativo hoje**; até ser ligado (tabela acima), o canal é o e-mail desta seção.
