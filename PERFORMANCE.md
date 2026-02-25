# ⚡ Guia de Performance

Otimizações e boas práticas de performance para `projeto-feedback-prod`.

## 📋 Índice

1. [Backend Performance](#backend-performance)
2. [Frontend Performance](#frontend-performance)
3. [Database Performance](#database-performance)
4. [Caching](#caching)
5. [Monitoring](#monitoring)
6. [Checklist](#checklist)

## 🔧 Backend Performance

### 1. Query Optimization

#### ❌ N+1 Problem

```typescript
// ❌ Ruim: Causa N+1 queries
const users = await prisma.user.findMany();
const feedbacks = [];

for (const user of users) {
  const userFeedback = await prisma.feedback.findMany({
    where: { userId: user.id },
  });
  feedbacks.push(...userFeedback);
}
```

#### ✅ Solução: Use include/select

```typescript
// ✓ Bom: Uma única query com join
const usersWithFeedback = await prisma.user.findMany({
  include: {
    feedbacks: true, // Carrega feedbacks automaticamente
  },
});

// Ou com select se só precisa alguns campos
const users = await prisma.user.findMany({
  select: {
    id: true,
    email: true,
    name: true,
    feedbacks: {
      select: {
        id: true,
        content: true,
      },
    },
  },
});
```

### 2. Batching e Limiting

```typescript
// ❌ Ruim: Sem paginação
const allFeedback = await prisma.feedback.findMany();

// ✓ Bom: Com paginação
async getFeedback(page: number = 1, limit: number = 20) {
  const skip = (page - 1) * limit;

  const [data, total] = await Promise.all([
    prisma.feedback.findMany({
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.feedback.count(),
  ]);

  return {
    data,
    pagination: {
      total,
      page,
      pages: Math.ceil(total / limit),
    },
  };
}
```

### 3. Indexing no Banco de Dados

```prisma
// prisma/schema.prisma

model User {
  id        String    @id @default(cuid())
  email     String    @unique @db.VarChar(255) // Index automático
  name      String    @db.VarChar(255)
  feedbacks Feedback[]

  @@index([email]) // Explícito se necessário
  @@index([createdAt]) // Para ordenação
}

model Feedback {
  id        String   @id @default(cuid())
  userId    String   @db.VarChar(36)
  content   String   @db.Text
  createdAt DateTime @default(now())
  user      User     @relation(fields: [userId], references: [id])

  @@index([userId]) // FK index
  @@index([createdAt]) // Para queries de data
  @@index([userId, createdAt]) // Composite index para casos específicos
}
```

### 4. Connection Pooling

```typescript
// src/main.ts

const datasourceDotenvFile =
  process.env.NODE_ENV === 'production' ? '.env.production' : '.env.local';

// Prisma automaticamente usa connection pooling com:
// DATABASE_URL="postgresql://user:pass@localhost:5432/db?schema=public&pool_size=20"
```

### 5. Caching com Redis

```typescript
// src/modules/shared/cache/cache.service.ts
import { Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';

@Injectable()
export class CacheService {
  private redis: Redis;

  constructor() {
    this.redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      ttl: 3600, // 1 hora padrão
    });
  }

  async get<T>(key: string): Promise<T | null> {
    const data = await this.redis.get(key);
    return data ? JSON.parse(data) : null;
  }

  async set<T>(key: string, value: T, ttl?: number): Promise<void> {
    await this.redis.set(key, JSON.stringify(value), 'EX', ttl || 3600);
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async invalidatePattern(pattern: string): Promise<void> {
    const keys = await this.redis.keys(pattern);
    if (keys.length > 0) {
      await this.redis.del(...keys);
    }
  }
}
```

### 6. Usar Cache em Serviços

```typescript
// src/modules/feedback/feedback.service.ts
import { Injectable } from '@nestjs/common';
import { CacheService } from '../shared/cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class FeedbackService {
  constructor(
    private prisma: PrismaService,
    private cache: CacheService
  ) {}

  async getFeedback(id: string) {
    const cacheKey = `feedback:${id}`;

    // Tentar obter do cache
    let feedback = await this.cache.get(cacheKey);

    if (!feedback) {
      // Se não está em cache, buscar do BD
      feedback = await this.prisma.feedback.findUnique({
        where: { id },
        include: { user: true },
      });

      // Salvar em cache por 1 hora
      if (feedback) {
        await this.cache.set(cacheKey, feedback, 3600);
      }
    }

    return feedback;
  }

  async updateFeedback(id: string, data: any) {
    const feedback = await this.prisma.feedback.update({
      where: { id },
      data,
    });

    // Invalidar cache
    await this.cache.del(`feedback:${id}`);

    return feedback;
  }
}
```

### 7. Async/Await Optimization

```typescript
// ❌ Ruim: Sequencial
async getUser(id: string) {
  const user = await this.getUserById(id); // 100ms
  const feedbacks = await this.getFeedbacks(id); // 200ms
  const analytics = await this.getAnalytics(id); // 150ms
  // Total: 450ms
  return { user, feedbacks, analytics };
}

// ✓ Bom: Paralelo
async getUser(id: string) {
  const [user, feedbacks, analytics] = await Promise.all([
    this.getUserById(id), // 100ms
    this.getFeedbacks(id), // 200ms
    this.getAnalytics(id), // 150ms
  ]);
  // Total: ~200ms (tempo da mais lenta)
  return { user, feedbacks, analytics };
}
```

## 🎨 Frontend Performance

### 1. Code Splitting e Dynamic Imports

```typescript
// ✓ Dynamic import para reduzir bundle
import dynamic from 'next/dynamic';

const HeavyComponent = dynamic(() => import('./HeavyComponent'), {
  loading: () => <p>Carregando...</p>,
  ssr: false, // Desabilitar SSR se não necessário
});

export function Dashboard() {
  const isAdmin = useUser()?.role === 'ADMIN';

  return (
    <div>
      <Header />
      {isAdmin && <HeavyComponent />} {/* Carrega apenas se necessário */}
    </div>
  );
}
```

### 2. Image Optimization

```typescript
// ❌ Ruim
<img src="/avatar.png" alt="User" />

// ✓ Bom: Use Next.js Image
import Image from 'next/image';

<Image
  src="/avatar.png"
  alt="User"
  width={64}
  height={64}
  placeholder="blur" // Blur enquanto carrega
  quality={75} // Compressão WEBP automática
  priority={false} // Lazy load
/>
```

### 3. Memoization

```typescript
// ✓ Evitar re-renders desnecessários
import { memo, useMemo, useCallback } from 'react';

const FeedbackCard = memo(({ feedback, onDelete }) => {
  return (
    <div>
      <h3>{feedback.title}</h3>
      <button onClick={onDelete}>Deletar</button>
    </div>
  );
}, (prevProps, nextProps) => {
  // Retornar true se props são iguais (evitar re-render)
  return prevProps.feedback.id === nextProps.feedback.id;
});

function FeedbackList({ feedbacks, onDelete }) {
  // Memoizar callback
  const handleDelete = useCallback((id) => {
    onDelete(id);
  }, [onDelete]);

  return feedbacks.map((feedback) => (
    <FeedbackCard
      key={feedback.id}
      feedback={feedback}
      onDelete={() => handleDelete(feedback.id)}
    />
  ));
}
```

### 4. Virtual Scrolling para Listas Longas

```typescript
// 📦 Instalar: npm install react-window

import { FixedSizeList as List } from 'react-window';

function FeedbackList({ items }) {
  return (
    <List
      height={800}
      itemCount={items.length}
      itemSize={100}
      width="100%"
    >
      {({ index, style }) => (
        <div style={style}>
          <FeedbackCard feedback={items[index]} />
        </div>
      )}
    </List>
  );
}
```

### 5. Debounce e Throttle

```typescript
import { debounce } from 'lodash-es';

// ✓ Debounce para search (aguardar usuário parar de digitar)
function SearchUsers() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);

  const handleSearch = useMemo(
    () => debounce(async (value) => {
      const res = await api.get(`/users/search?q=${value}`);
      setResults(res.data);
    }, 300), // Aguardar 300ms sem mudanças
    [],
  );

  const handleChange = (e) => {
    setQuery(e.target.value);
    handleSearch(e.target.value);
  };

  return (
    <>
      <input onChange={handleChange} placeholder="Buscar usuários..." />
      <SearchResults items={results} />
    </>
  );
}
```

### 6. Bundle Analysis

```bash
# Analisar bundle size
npm run build:analyze

# Ou manualmente
npx next-bundle-analyzer -- npm run build
```

## 🗄️ Database Performance

### 1. Connection Pooling

```env
# .env
DATABASE_URL="postgresql://user:pass@localhost:5432/db?schema=public&pool_size=20&sslmode=require"
```

### 2. Prepared Statements (Automático no Prisma)

### 3. Índices Estratégicos

```sql
-- Adicionar índices para queries frequentes
CREATE INDEX idx_feedback_user_id ON feedback(user_id);
CREATE INDEX idx_feedback_created_at ON feedback(created_at DESC);
CREATE INDEX idx_feedback_user_created ON feedback(user_id, created_at DESC);

-- Remover índices não usados
DROP INDEX idx_feedback_old_field;
```

### 4. Query Analysis

```bash
# Ver plano de execução
EXPLAIN ANALYZE SELECT * FROM feedback WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20;
```

### 5. Arquivamento de Dados Antigos

```typescript
// Arquivar dados antigos periodicamente (cron job)
async archiveOldFeedback() {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  await prisma.feedbackArchive.createMany({
    data: await prisma.feedback.findMany({
      where: {
        createdAt: { lt: thirtyDaysAgo },
      },
    }),
  });

  await prisma.feedback.deleteMany({
    where: {
      createdAt: { lt: thirtyDaysAgo },
    },
  });
}
```

## 💾 Caching Strategies

### Cache-Aside Pattern

```typescript
async getFeedback(id: string) {
  // 1. Verificar cache
  let feedback = await this.cache.get(`feedback:${id}`);

  if (!feedback) {
    // 2. Se não existe, buscar do BD
    feedback = await this.prisma.feedback.findUnique({ where: { id } });

    // 3. Salvar em cache
    if (feedback) {
      await this.cache.set(`feedback:${id}`, feedback, 3600);
    }
  }

  return feedback;
}
```

### Write-Through Pattern

```typescript
async updateFeedback(id: string, data: any) {
  // 1. Atualizar BD
  const updated = await this.prisma.feedback.update({
    where: { id },
    data,
  });

  // 2. Atualizar cache
  await this.cache.set(`feedback:${id}`, updated, 3600);

  return updated;
}
```

## 📊 Monitoring

### APM (Application Performance Monitoring)

```bash
# Instalar Sentry
npm install @sentry/nestjs @sentry/tracing

# Backend setup
// src/main.ts
import * as Sentry from '@sentry/nestjs';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 1.0,
});
```

### Metrics

```typescript
// Registrar métricas customizadas
import { Counter, Histogram } from 'prom-client';

const requestDuration = new Histogram({
  name: 'request_duration_seconds',
  help: 'Duração das requisições em segundos',
  labelNames: ['method', 'route', 'status'],
});

@UseInterceptors(PerformanceInterceptor)
@Get('feedback/:id')
async getFeedback(@Param('id') id: string) {
  const start = Date.now();
  try {
    const feedback = await this.feedbackService.get(id);
    return feedback;
  } finally {
    const duration = (Date.now() - start) / 1000;
    requestDuration.observe({ method: 'GET', route: '/feedback/:id', status: 200 }, duration);
  }
}
```

## ✅ Checklist de Performance

### Backend

- [ ] Usar `include`/`select` para evitar N+1
- [ ] Implementar paginação em queries grandes
- [ ] Adicionar índices no banco de dados
- [ ] Configurar connection pooling
- [ ] Usar Redis para cache
- [ ] Usar Promise.all() para operações paralelas
- [ ] Monitorar performance com APM
- [ ] Implementar rate limiting
- [ ] Logar slow queries

### Frontend

- [ ] Code splitting com dynamic imports
- [ ] Otimizar imagens com Next.js Image
- [ ] Memoizar componentes que renderizam frequentemente
- [ ] Virtual scrolling para listas longas
- [ ] Usar debounce/throttle em events
- [ ] Tree shaking otimizado
- [ ] Lazy load de módulos grandes
- [ ] Service Worker para offline
- [ ] Cache de assets
- [ ] Otimizar Core Web Vitals

### Database

- [ ] Índices estratégicos criados
- [ ] Connection pooling configurado
- [ ] Backup automático habilitado
- [ ] Slow query logging ativado
- [ ] Análise de queries com EXPLAIN

## 📚 Referências

- [Prisma Performance](https://www.prisma.io/docs/guides/performance)
- [Next.js Performance](https://nextjs.org/learn/seo/performance)
- [PostgreSQL Performance](https://www.postgresql.org/docs/current/performance.html)
- [Web Vitals](https://web.dev/vitals/)
- [Redis Caching](https://redis.io/topics/caching)
