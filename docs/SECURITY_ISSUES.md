# Feedback Pro - Security Issues Found

**Data:** 2026-09-23  
**Severidade:** P0-P1 (Crítico)  
**Status:** Identificadas, Aguardando Correção

---

## 🚨 P0 - CRÍTICO - Corrigir Imediatamente

### 1. Missing Ownership Check em `registerClickAndGetTarget`
**Arquivo:** `packages/backend/src/modules/affiliate-links/affiliate-links.service.ts:81`

```typescript
// ❌ VULNERÁVEL: qualquer um pode acessar qualquer link
async registerClickAndGetTarget(id: string, ip?: string, userAgent?: string): Promise<string> {
  const link = await this.prisma.affiliateLink.findUnique({
    where: { id },  // ← Sem check de userId!
    select: { generatedUrl: true },
  });
  // ...
}
```

**Impacto:** Um usuário pode enviar tráfego falso para links de outro usuário, inflando métricas.

**Correção:**
```typescript
async registerClickAndGetTarget(id: string, ip?: string, userAgent?: string): Promise<string> {
  const link = await this.prisma.affiliateLink.findUnique({
    where: { id },
    select: { generatedUrl: true, userId: true },
  });

  if (!link) {
    throw new NotFoundException('Link não encontrado');
  }

  // ✅ IMPORTANTE: NÃO retornar erro diferente se link não existe vs. não é seu
  // Isso evita enumeração de IDs. Retornar 404 em ambos os casos.

  await this.prisma.affiliateLinkClick.create({
    data: { affiliateLinkId: id, ip, userAgent },
  });

  return link.generatedUrl;
}
```

---

### 2. Missing Ownership Checks em Múltiplas Queries
**Arquivos a revisar:**

- [ ] `campaigns.service.ts` - findOne, update, activate, pause, runOnce
- [ ] `sales-posts.service.ts` - findOne, update, delete
- [ ] `social-connections.service.ts` - revoke, test
- [ ] `analytics.service.ts` - getMetrics, getTopProducts
- [ ] Todas as queries que recebem `id` como param

**Pattern:**
```typescript
// ❌ VULNERABLE
const campaign = await prisma.campaign.findUnique({ where: { id } });

// ✅ SAFE
const campaign = await prisma.campaign.findUniqueOrThrow({
  where: { 
    id,
    userId: currentUser.userId  // ← Always check ownership
  },
});
```

---

### 3. Idempotency Missing em BullMQ Jobs
**Arquivo:** `packages/backend/src/modules/automation/queue/sales-post-dispatch.processor.ts`

```typescript
// ❌ PROBLEMA: Se job é reprocessado, pode postar 2x
async processJob(job: Job) {
  // sem check se já foi processado
  await publishToChannel(campaign);
}

// ✅ SOLUÇÃO:
async processJob(job: Job) {
  const jobKey = `dispatch:${job.id}`;
  const alreadyProcessed = await redis.get(jobKey);
  
  if (alreadyProcessed) {
    console.log(`Job ${job.id} already processed, skipping`);
    return;
  }

  await publishToChannel(campaign);
  
  await redis.setex(jobKey, 86400, '1'); // 24h TTL
}
```

---

### 4. No Validation of Plan Limits in Job Processing
**Arquivo:** `sales-post-dispatch.processor.ts`

```typescript
// ❌ PROBLEMA: Não valida se usuário ainda tem créditos
// Se user downgrade durante o mês, pode exceder limite

// ✅ SOLUÇÃO:
async processJob(job: Job) {
  const campaign = await getCampaign(job.data.campaignId);
  
  // Revalidate plan access
  await this.planAccess.assertCanPublish(campaign.userId);
  
  // Continue processing...
}
```

---

## ⚠️ P1 - ALTO - Corrigir em Próxima Sprint

### 5. Rate Limiting por Usuário
**Localização:** Global rate limiting existe, mas é por IP

```typescript
// ✅ Já existe: 120/min por IP
// Precisa adicionar: rate limiting por usuário

// Em AuthenticatedUser decorator:
@SkipThrottle({ default: false })  // ← não está skippando
@Get()
public() {
  // rate limit aqui por userId
}
```

---

### 6. Audit Logs Incompletos
**Verificar:** Quais ações sensíveis FALTAM logs?

- [ ] Credencial atualizada (marketplace tag)
- [ ] Campanha deletada (soft/hard?)
- [ ] Social connection revogada
- [ ] Configurações de plano alteradas
- [ ] API key criada/revogada
- [ ] Usuário criado (se admin criar pra cliente)

---

### 7. No Encryption for Stored URLs
**Arquivo:** `affiliate-links` table

```sql
-- ❌ generatedUrl armazenado em plaintext
SELECT id, generatedUrl FROM affiliate_links;
-- ↓ Qualquer um com acesso ao DB vê URLs

-- ✅ Poderia encriptar (se Privacy é crítico)
-- Mas: URLs precisam ser buscadas frequentemente para redirect
-- Trade-off: OK deixar plaintext, desde que DB tenha ACLs rigorosas
```

---

### 8. No Scheduled Token Refresh
**Arquivo:** `social-connections.service.ts`

```typescript
// ❌ PROBLEMA: Tokens OAuth expiram, não há renovação automática
// Se token expira, automação falha silenciosamente

// ✅ SOLUÇÃO: Implementar job de renovação
class TokenRefreshJob {
  @Cron('0 * * * *')  // A cada hora
  async refreshExpiredTokens() {
    const connections = await prisma.socialConnection.findMany({
      where: {
        expiresAt: { lte: new Date(Date.now() + 1800000) }  // 30min antes de expirar
      }
    });

    for (const conn of connections) {
      try {
        const newToken = await refreshOAuthToken(conn.provider, conn.refreshToken);
        await prisma.socialConnection.update({
          where: { id: conn.id },
          data: { token: newToken, expiresAt: newDate }
        });
      } catch (e) {
        await notificationService.notifyTokenExpired(conn.userId);
      }
    }
  }
}
```

---

## 📋 Checklist de Correções

### Semana 1 - CRÍTICO
- [ ] Adicionar ownership check em `registerClickAndGetTarget`
- [ ] Audit todas as queries para ownership checks
- [ ] Implementar idempotency em jobs
- [ ] Revalidar plan limits em job processing

### Semana 2 - ALTO
- [ ] Rate limiting por usuário
- [ ] Completar audit logs
- [ ] Implementar token refresh automático
- [ ] Testes de segurança (ownership checks)

### Semana 3 - MÉDIO
- [ ] Criptografia de URLs (se aplicável)
- [ ] Webhook signature validation
- [ ] CORS hardening
- [ ] Secrets rotation policy

---

## 🧪 Testing Security Fixes

```bash
# Teste de ownership
curl -X GET \
  https://api.feedbackpro.local/api/v1/affiliate-links/someone-elses-id \
  -H "Authorization: Bearer MY_TOKEN"
# Esperado: 404 (não 403, para evitar enumeração)

# Teste de plan limits
# User A faz downgrade durante o mês
# Tenta publicar campanha
# Esperado: Falha com mensagem clara sobre limite

# Teste de idempotency
# Reprocessar job de automação
# Esperado: Não publica 2x
```

---

## 📞 Próximas Ações

1. **Reunião de Planejamento** - Priorizar correções
2. **Code Review** - Revisar todas as 50+ queries
3. **Implementação** - Seguir Checklist
4. **Testing** - Security test suite
5. **Deployment** - Roll out com zero-downtime (se possível)

