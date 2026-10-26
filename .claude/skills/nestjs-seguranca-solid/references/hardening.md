# Hardening da Aplicação

## 1. main.ts de referência

```typescript
import helmet from 'helmet';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  const config = app.get(ConfigService<Env, true>);

  app.useLogger(app.get(Logger));             // nestjs-pino
  app.set('trust proxy', config.get('TRUST_PROXY_HOPS')); // nº exato de proxies à frente
  app.use(helmet());                          // pacote 'helmet', não existe @nestjs/helmet
  app.enableCors({
    origin: config.get('CORS_ORIGINS'),       // array explícito; nunca '*' com credentials
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  app.useBodyParser('json', { limit: '100kb' }); // limite de payload
  app.enableShutdownHooks();                  // fecha filas/conexões com graça
  app.setGlobalPrefix('api/v1');
  // ValidationPipe global: ver validacao-erros.md

  await app.listen(config.get('PORT'));
}
```

Para webhooks que validam assinatura, você precisa do raw body: `NestFactory.create(AppModule, { rawBody: true })` e use `req.rawBody`.

## 2. Configuração validada no boot

```typescript
// config/env.schema.ts
import { z } from 'zod';
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  ENCRYPTION_KEYS: z.string().regex(/^v\d+:[0-9a-f]{64}(,v\d+:[0-9a-f]{64})*$/, 'keyring "v2:<hex64>,v1:<hex64>"'),
  ENCRYPTION_ACTIVE_KEY: z.string().regex(/^v\d+$/),
  BLIND_INDEX_KEY: z.string().regex(/^[0-9a-f]{64}$/, '32 bytes em hex, diferente das chaves de cifra'),
  SWAGGER_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  CORS_ORIGINS: z.string().transform((s) => s.split(',').map((x) => x.trim())),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
});
export type Env = z.infer<typeof envSchema>;

// app.module.ts
ConfigModule.forRoot({ isGlobal: true, validate: (raw) => envSchema.parse(raw) });
```

- App não sobe com config faltando ou fraca. Melhor quebrar no deploy do que em produção às 3h.
- Injete `ConfigService` em vez de ler `process.env` espalhado (DIP + testabilidade).
- `.env` no `.gitignore`; `.env.example` sem valores reais. Nunca coloque exemplos com cara de secret real em documentação (`sk-proj-...`) — scanners de secret disparam e alguém copia.
- Produção: secret manager (AWS Secrets Manager, GCP Secret Manager, Doppler, Vault).
- Gerar secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

## 3. Rate limiting com @nestjs/throttler

```typescript
ThrottlerModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (c: ConfigService) => ({
    throttlers: [
      { name: 'short', ttl: 1_000, limit: 10 },
      { name: 'default', ttl: 60_000, limit: 120 },
    ],
    storage: new ThrottlerStorageRedisService(c.get('REDIS_URL')), // obrigatório com >1 instância
  }),
}),
```

Por usuário (quando autenticado) em vez de por IP — clientes atrás de NAT corporativo compartilham IP:

```typescript
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: { user?: AuthUser; ip?: string }): Promise<string> {
    return Promise.resolve(req.user ? `u:${req.user.userId}` : `ip:${req.ip ?? 'unknown'}`);
  }
}
```

Atenção à ordem: se o throttler roda antes do `JwtAuthGuard`, `req.user` ainda não existe. Opções: aplicar `UserThrottlerGuard` depois do auth na lista de `APP_GUARD`, ou manter um throttle por IP antes (contra força bruta anônima) e outro por usuário depois.

Rotas sensíveis:
```typescript
@Public()
@Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
@Post('auth/login')
login(@Body() dto: LoginDto) { ... }
```

Store em memória (`RateLimiterMemory`, store padrão do throttler) não funciona com múltiplas instâncias: cada uma conta separado.

## 4. Logging sem vazamento

```typescript
LoggerModule.forRoot({
  pinoHttp: {
    genReqId: (req) => req.headers['x-request-id'] ?? randomUUID(),
    redact: {
      paths: ['req.headers.authorization', 'req.headers.cookie', '*.password',
              '*.token', '*.accessToken', '*.refreshToken', '*.apiKey', '*.cpf'],
      censor: '[REDACTED]',
    },
    level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  },
}),
```

- Redação **configurada** protege contra esquecimento humano; disciplina sozinha não basta.
- Log estruturado (JSON), com `requestId`, `userId`, ação, resultado.
- Dados pessoais (e-mail, CPF, IP em alguns contextos) = LGPD. Mascare (`j***@dominio.com`) ou use hash.
- **Audit log** é diferente de log técnico: tabela própria, append-only, para ações sensíveis (mudança de credencial, revogação de conexão, delete, mudança de plano, criação de API key). Campos: `actorId`, `action`, `targetType`, `targetId`, `ip`, `at`, `metadata` sem secrets. Implemente com um interceptor + decorator `@Audit('campaign.delete')` para reuso.

## 5. Criptografia de campos

Todo dado sensível é cifrado (ou hasheado) em repouso, **sempre**. O `CryptoService` completo, com keyring versionado, AAD, blind index, modelagem, rotação e testes, está em `criptografia-dados-sensiveis.md`.

Resumo: AES-256-GCM (autenticado), IV aleatório de 12 bytes por operação, versão da chave no prefixo, AAD amarrando o valor ao registro e ao campo, chave de blind index separada, e `crypto.timingSafeEqual` para comparar segredos (HMAC de webhook, tokens). Nunca use `===` para isso.

## 6. Dependências e supply chain

- `npm audit` / `yarn npm audit` no CI, falhando em high/critical.
- Dependabot/Renovate para atualizações.
- Lockfile commitado; `npm ci` no build.
- Evite pacotes abandonados (checar último release/issues antes de adotar).

## 7. Headers e CSP

`helmet()` padrão cobre o básico (HSTS, nosniff, frame-ancestors, etc.). Para API JSON pura, CSP importa pouco; para quem serve HTML, ajuste `contentSecurityPolicy` com allowlist real.
