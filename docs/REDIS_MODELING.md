# Redis Modeling Guide

Following [redis-core](https://github.com/redis/agent-skills/blob/main/skills/redis-core/SKILL.md) best practices for consistent, maintainable Redis key design in Projeto Feedback Pro.

## Current Redis Usage

### 1. **Rate Limiting (ThrottlerStorageRedisService)**
- Type: Internal to Throttler service
- Keys: Auto-managed by `@nest-lab/throttler-storage-redis`
- Config: `maxRetriesPerRequest: 1`, `connectTimeout: 2000`, `enableOfflineQueue: false`
- Purpose: Track IP/user requests per minute across instances

### 2. **Job Queue (BullMQ)**
- Queue: `sales-post-dispatch`
- Type: Redis Streams (internal to BullMQ)
- Purpose: Async publication of affiliate content to Telegram, Discord, etc.
- Job format: Managed by BullMQ; we don't create keys directly

### 3. **Session/Cache (Future)**
- Currently: Not heavily used
- When needed: Follow the conventions below

---

## Key Naming Convention

Apply `colon-separated` hierarchy for consistency and scans.

### Pattern

```
{service}:{entity}:{id}:{attribute}
```

### Examples in Projeto Feedback Pro

#### User & Sessions
```
user:session:{sessionId}                    # Session data (Hash or String)
user:{userId}:auth-tokens                   # Active tokens (Set of token hashes)
user:{userId}:ip-sessions                   # IP login sessions (Sorted Set by timestamp)
user:{userId}:ip:{ipAddress}:login-attempts # Brute force counter (String)
```

#### Affiliate Links
```
affiliate-link:{linkId}:click-count         # Counter (String, INCR)
affiliate-link:{linkId}:clicks              # Click list (List, for history)
affiliate-link:{linkId}:daily-stats         # Daily breakdown (Hash)
```

#### Campaigns & Products
```
campaign:{campaignId}:products              # Product IDs in campaign (Set)
campaign:{campaignId}:schedule              # Next run time (String or Sorted Set)
product:{productId}:affiliate-links         # Links for this product (Set of linkIds)
```

#### Automation Queue
```
queue:sales-post:{jobId}:status             # Job status (String: pending|running|completed|failed)
queue:sales-post:{jobId}:attempts           # Retry count (String, INCR)
queue:sales-post:{jobId}:last-error         # Last error message (String)
```

#### Real-Time Analytics
```
analytics:{userId}:clicks:daily             # Today's click count (String, INCR)
analytics:{userId}:clicks:hourly            # Hourly buckets (Sorted Set: score=hour, member=count)
analytics:{marketplaceId}:top-products      # Leaderboard (Sorted Set by clicks)
```

#### IP Security & Audit
```
audit:request-log:{userId}:{timestamp}      # Request details (String/Hash)
security:ip:{ipAddress}:first-seen          # IP first appearance (String: timestamp)
security:ip:{ipAddress}:requests             # Request count from IP today (String, INCR)
security:anomaly:{userId}:{ipAddress}       # Anomaly flags (Set of reasons)
```

---

## Data Structure Selection

| Use Case | Type | Why | Example |
|----------|------|-----|---------|
| Click counter, request count | String | Atomic `INCR`/`DECR` | `affiliate-link:{id}:click-count` = "1247" |
| User session, auth state | Hash | Per-field updates | `user:session:{sid}` with fields: userId, expiresAt, ipAddress, lastActivity |
| Recent clicks, history queue | List | O(1) push/pop | `affiliate-link:{id}:recent-clicks` with 100 most recent |
| Campaign product set | Set | Membership check, no order | `campaign:{id}:products` = {prodA, prodB, prodC} |
| Leaderboard, top products | Sorted Set | Score-ordered range queries | `analytics:top-products` with score=clicks, member=productId |
| Complex nested data | JSON | Path-level queries (when available) | `campaign:{id}:config` with nested scheduling, rules |
| Event log, message queue | Stream | Persistent, consumer groups | BullMQ uses this internally |

---

## Examples & Patterns

### Login IP Tracking
```typescript
// Counter: increment on each login attempt
const key = `security:ip:${ipAddress}:login-attempts`;
const count = await redis.incr(key);
await redis.expire(key, 3600); // 1 hour TTL

// Session: store IP with user session
const sessionKey = `user:session:${sessionId}`;
await redis.hset(sessionKey, {
  userId,
  ipAddress,
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
});
await redis.expire(sessionKey, 7 * 24 * 60 * 60); // 7 days
```

### Affiliate Link Clicks
```typescript
// Increment daily click counter
const dailyKey = `affiliate-link:${linkId}:daily:${dateString}`;
await redis.incr(dailyKey);
await redis.expire(dailyKey, 90 * 24 * 60 * 60); // 90 days (LGPD retention)

// Add to recent clicks list (keep 100 most recent)
const historyKey = `affiliate-link:${linkId}:recent-clicks`;
await redis.lpush(historyKey, JSON.stringify({ timestamp, ipAddress, userId }));
await redis.ltrim(historyKey, 0, 99);
```

### Campaign Product Association
```typescript
// Store products in a campaign (Set for O(1) membership check)
const productsKey = `campaign:${campaignId}:products`;
await redis.sadd(productsKey, productId1, productId2, productId3);

// Check if product is in campaign
const isMember = await redis.sismember(productsKey, productId);

// Get all products
const allProducts = await redis.smembers(productsKey);
```

### Top Products Leaderboard
```typescript
// Sorted Set: score = click count, member = product ID
const leaderboardKey = 'analytics:top-products:monthly';
await redis.zadd(leaderboardKey, clicks, productId);

// Get top 10 products
const top10 = await redis.zrevrange(leaderboardKey, 0, 9, 'WITHSCORES');

// Increment score atomically
await redis.zincrby(leaderboardKey, 1, productId);
```

---

## Configuration & Tuning

### Redis Connection (app.module.ts)
```typescript
new ThrottlerStorageRedisService(
  configService.get<string>('REDIS_URL'),
  {
    maxRetriesPerRequest: 1,        // Fail fast if Redis unavailable
    connectTimeout: 2000,            // 2s timeout on connection
    enableOfflineQueue: false,       // Don't queue requests during outage
    retryStrategy: (times) => {
      return Math.min(times * 50, 500); // Exponential backoff, cap at 500ms
    },
  }
);
```

### BullMQ Configuration (automation.module.ts)
```typescript
BullModule.registerQueue(
  { name: 'sales-post-dispatch' },
  {
    defaultJobOptions: {
      attempts: 3,                  // Retry up to 3 times
      backoff: {
        type: 'exponential',
        delay: 2000,               // Start with 2s, then 4s, 8s
      },
      removeOnComplete: true,       // Clean up completed jobs
      removeOnFail: false,          // Keep failed jobs for inspection
    },
    settings: {
      maxStalledCount: 2,          // Max times a job can stall
      stalledInterval: 5000,       // Check for stalled jobs every 5s
      maxRetriesPerRequest: 1,     // Match throttler config
    },
  }
);
```

---

## TTL & Data Retention

Follow LGPD compliance: user data retained for 90 days max.

| Key Pattern | TTL | Reason |
|-------------|-----|--------|
| `user:session:*` | 7 days | Session duration |
| `security:ip:*:login-attempts` | 1 hour | Brute force window |
| `user:{userId}:ip:*` | 90 days | Login audit trail (LGPD) |
| `analytics:*:daily` | 90 days | Analytics retention (LGPD) |
| `audit:*` | 90 days | Audit logs (LGPD) |
| `queue:sales-post:*` | 7 days | Job retention after completion |

---

## Anti-Patterns to Avoid

❌ **Serialized objects as strings**
```typescript
// BAD: whole object rewrite on one field change
await redis.set('user:1', JSON.stringify(user));
```

✅ **Use Hash instead**
```typescript
// GOOD: per-field updates
await redis.hset('user:1', 'email', newEmail);
```

---

❌ **Inconsistent key naming**
```typescript
// BAD: mixed conventions
clicks_link_123
links:123:click
link123clicks
```

✅ **Consistent colon separation**
```typescript
// GOOD: uniform pattern
affiliate-link:123:click-count
```

---

❌ **Long, redundant keys**
```typescript
// BAD: keys are expensive in memory
https://marketplace.com/product?id=456:clicks
```

✅ **Short, unique identifiers**
```typescript
// GOOD: extract the ID
product:456:clicks
```

---

❌ **No TTL, unlimited growth**
```typescript
// BAD: logs/events grow forever
await redis.lpush('all-requests', requestData);
```

✅ **Set TTL, expire old data**
```typescript
// GOOD: auto-cleanup with LGPD retention
await redis.lpush('requests:daily', requestData);
await redis.expire(key, 90 * 24 * 60 * 60);
```

---

## References

- [Redis: Choosing the right data type](https://redis.io/docs/latest/develop/data-types/compare-data-types/)
- [Redis: Keys and namespacing](https://redis.io/docs/latest/develop/use/keyspace/)
- [NestJS Throttler with Redis](https://docs.nestjs.com/security/rate-limiting)
- [BullMQ Documentation](https://docs.bullmq.io/)
- [LGPD Compliance Guide](https://lgpdblog.com.br/) (Portuguese)

---

## Checklist for New Redis Usage

When adding a new Redis pattern to the codebase:

- [ ] Choose the right data structure (String, Hash, List, Set, Sorted Set, Stream, JSON)
- [ ] Use colon-separated key names: `{service}:{entity}:{id}:{attribute}`
- [ ] Set appropriate TTL (90 days max for user data per LGPD)
- [ ] Document the key pattern in this file
- [ ] Add error handling for Redis unavailability (fast-fail)
- [ ] Test with offline Redis to ensure graceful degradation
- [ ] Add metrics/monitoring for key growth and hit rates
- [ ] Review memory usage and eviction policy (`maxmemory-policy`)
