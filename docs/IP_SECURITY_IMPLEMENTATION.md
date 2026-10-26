# IP Security Implementation - Login & Payments

## Overview

Implementamos um **sistema completo de validação por IP** para proteger operações sensíveis (login e pagamentos) contra fraudes, força bruta e roubo de conta.

---

## 🏗️ Arquitetura

### Modelos Prisma (Banco de Dados)

#### 1. `LoginAttempt` - Rastreia Tentativas de Login
```prisma
model LoginAttempt {
  id        String   @id @default(uuid())
  email     String   // Email que tentou fazer login
  ipAddress String   // IP de origem
  userAgent String?  // Navegador/dispositivo
  success   Boolean  // Sucesso ou falhou
  reason    String?  // Por que falhou (invalid_password, etc)
  createdAt DateTime @default(now())
  
  @@index([email, createdAt])
  @@index([ipAddress, createdAt])
  @@index([success])
}
```

**Casos de Uso:**
- ✅ Detectar brute force (5+ falhas do mesmo IP em 15 min)
- ✅ Detectar credential stuffing (20+ falhas de diferentes emails)
- ✅ Análise forense de ataques
- ✅ Monitorar sucesso de logins por IP

---

#### 2. `UserIpSession` - Rastreia Sessions por IP

```prisma
model UserIpSession {
  id             String   @id @default(uuid())
  userId         String   // Que usuário
  ipAddress      String   // Qual IP
  userAgent      String?  // Navegador/device
  
  isAnomalous    Boolean  @default(false)
  anomalyReasons String[] // ["impossible_travel", "new_ip"]
  
  firstSeenAt    DateTime @default(now())
  lastSeenAt     DateTime @updatedAt
  requestCount   Int      @default(0)
  
  @@unique([userId, ipAddress])
  @@index([userId])
  @@index([isAnomalous])
}
```

**Casos de Uso:**
- ✅ Rastrear quais IPs cada usuário acessa
- ✅ Detectar IPs novos (exigir 2FA)
- ✅ Detectar viagem impossível (São Paulo → NYC em 30 min)
- ✅ Oferecer ao usuário histórico de IPs

---

## 🔐 Validações em LOGIN

### Fluxo de Segurança

```
1. Usuário tenta fazer login
   ↓
2. [GUARD] Verificar IP não está bloqueado
   - Verificar 5+ falhas deste IP em 15 min?
   - Verificar 20+ falhas globais deste IP?
   ↓
3. [AUTH] Validar email/senha
   - Se inválido → registrar como falha
   - Se válido → próximo
   ↓
4. [IP-SECURITY] Validar IP do usuário
   - É novo IP? → Exigir 2FA/confirmação email
   - Viagem impossível? → Bloquear + alertar
   - Ok? → Permitir login
   ↓
5. [TOKEN] Gerar JWT (com IP anexado)
   - Verificação posterior de IP no token
```

### Regras de Bloqueio

| Condição | Ação | TTL |
|----------|------|-----|
| 5+ falhas do mesmo IP | Bloquear IP | 15 min |
| 20+ falhas globais do IP | Bloquear IP | 15 min |
| Novo IP (primeiro login) | Exigir 2FA/email | - |
| Viagem impossível | Bloquear + alertar | - |

### Exemplo de Código

Ver: `packages/backend/src/modules/auth/examples/ip-validation-usage.example.ts` (Seção 1)

---

## 💳 Validações em PAGAMENTO

### Análise de Risco

```
5 fatores de risco avaliados:

1. VPN/Proxy? 
   - VPN detectado → Risco MÉDIO
   
2. IP novo para o usuário?
   - Primeiro uso → Risco MÉDIO
   
3. Múltiplas transações em pouco tempo?
   - 3+ em 1 hora → Risco MÉDIO/ALTO
   
4. Valor anormalmente alto?
   - Maior que 3x média histórica → Risco MÉDIO
   
5. Viagem impossível?
   - Localização saltou muito → Risco ALTO (BLOQUEIA)
```

### Matriz de Decisão

| Risco | Ação | Exigência |
|-------|------|-----------|
| **LOW** | ✅ Permitir | Nenhuma |
| **MEDIUM** | ✅ Permitir + verificação | SMS OTP / Email |
| **HIGH** | ❌ Bloquear | Contatar suporte |

### Exemplo de Código

Ver: `packages/backend/src/modules/auth/examples/ip-validation-usage.example.ts` (Seção 2)

---

## 👤 Endpoints para Usuário

Expor endpoints para que usuários gerenciem seus IPs:

### 1. Listar Histórico de IPs
```
GET /api/v1/security/ips

Response:
[
  {
    ipAddress: "203.0.113.***",
    device: "Chrome no Windows",
    lastSeen: "2026-09-23T15:30:00Z",
    isAnomalous: false,
    requestCount: 1243
  },
  ...
]
```

### 2. Marcar IP como Confiável
```
POST /api/v1/security/ips/:ipAddress/trust

Body: { confirmationCode: "123456" }

Response: { message: "IP agora é confiável" }
```

### 3. Revogar IP (Suspeita de Roubo)
```
POST /api/v1/security/ips/:ipAddress/revoke

Response: { message: "IP revogado. Você foi desconectado." }

Efeitos:
- IP marcado como bloqueado
- Todas as sessions desse IP encerradas
- Email de alerta enviado
```

Ver: `packages/backend/src/modules/auth/examples/ip-validation-usage.example.ts` (Seção 3)

---

## 🔔 Notificações Automáticas

### Novo IP Detectado
```
Email: "Novo login detectado"
Conteúdo:
- IP: 203.0.113.42 (São Paulo, Brasil)
- Dispositivo: Chrome no Windows
- Horário: 15:30 de hoje
- Botões: "Foi você?" [Sim] [Não, revogar]

Se usuário clicar "Não":
→ IP imediatamente revogado
→ Todas as sessions encerradas
→ Recomendação para trocar senha
```

### Pagamento Suspeito
```
SMS: "Transação de R$ 99,90 em andamento"
Email: "Confirme sua transação"
Conteúdo:
- Valor: R$ 99,90
- Plano: Pro Anual
- IP: 203.0.113.42 (novo)
- Código OTP: [campo para preencher]

Timeout: 5 minutos
```

---

## 📊 Analytics & Monitoramento

### Statísticas de Login
```
GET /api/v1/admin/security/login-stats?email=user@example.com&hours=24

Response:
{
  totalAttempts: 42,
  successfulAttempts: 2,
  failedAttempts: 40,
  successRate: 4.76,
  failedByIp: [
    { ipAddress: "203.0.113.1", failedCount: 35 },
    { ipAddress: "203.0.113.2", failedCount: 5 }
  ]
}
```

### Dashboard de Segurança
```
Admin vê:
- Últimas 24h: 150 tentativas de login falhadas
- 5 IPs bloqueados por brute force
- 12 pagamentos de alto risco revisados
- 3 revogações de IP (usuários suspeitos)
```

---

## 🚀 Implementação (Roadmap)

### Fase 1: Schema ✅ PRONTO
- [x] Models de LoginAttempt e UserIpSession
- [x] Índices para performance
- [x] Relações com User
- [x] Migration pronta

### Fase 2: Services (Próxima)
Criar quando Prisma client for regenerado:
- [ ] `IpSecurityService` - Lógica de validação
- [ ] `IpValidationGuard` - Middleware de proteção
- [ ] Endpoints para usuário gerenciar IPs
- [ ] Notificações automáticas

### Fase 3: Integração
- [ ] Integrar no AuthController (login)
- [ ] Integrar no PaymentsController (pagamentos)
- [ ] Dashboard admin de segurança
- [ ] Alertas em tempo real

### Fase 4: Extras
- [ ] GeoIP integration (MaxMind)
- [ ] VPN/Proxy detection (ABuseCH)
- [ ] Machine learning para detecção de padrões
- [ ] Relatórios LGPD

---

## 🔧 Próximos Passos

1. **Executar migration no DB**
   ```bash
   cd packages/backend
   yarn prisma migrate dev --name add_ip_security
   ```

2. **Regenerar Prisma client**
   ```bash
   yarn prisma generate
   ```

3. **Implementar Services**
   - Copiar código do arquivo de exemplo
   - Criar IpSecurityService
   - Criar IpValidationGuard

4. **Integrar em Login**
   - Adicionar validação de IP em AuthService
   - Exigir 2FA para IP novo
   - Registrar tentativas

5. **Integrar em Pagamento**
   - Adicionar validação antes de processar
   - Exigir OTP para risco médio
   - Bloquear para risco alto

---

## 📝 Referências

- [IP Logging Pattern (Memory)](./memory/ip-logging-pattern.md)
- [Usage Examples](../packages/backend/src/modules/auth/examples/ip-validation-usage.example.ts)
- [Prisma Schema](../packages/backend/prisma/schema.prisma)

---

## ⚠️ Considerações LGPD

✅ **Permitido:**
- Armazenar IP + timestamp (auditoria)
- Armazenar user agent (detecção de fraude)
- Relacionar a usuário (contexto)

❌ **Não Permitido sem Consentimento:**
- Geolocalização precisa (lat/long)
- Biometria
- Rastreamento persistente

**Dados Retenção:**
- LoginAttempt: 90 dias
- UserIpSession: indefinido (ativo)
- Deletar quando usuário deleta conta

---

## Commits Relacionados

- `934be90` - Initial IP logging schema
- `6d87812` - IP security validation for login & payments
