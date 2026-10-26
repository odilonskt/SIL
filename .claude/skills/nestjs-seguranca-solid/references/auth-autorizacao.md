# Autenticação e Autorização

## Índice
1. Guard global + `@Public()`
2. `@CurrentUser()`
3. Roles e políticas
4. Ownership (o ponto mais importante)
5. JWT, cookies e refresh
6. Senhas

---

## 1. Guard global + `@Public()` (negar por padrão)

Registrar o guard em cada controller é frágil: basta esquecer em um. Registre globalmente e marque as exceções.

```typescript
// common/decorators/public.decorator.ts
import { SetMetadata } from '@nestjs/common';
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
```

```typescript
// auth/guards/jwt-auth.guard.ts
import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) { super(); }

  canActivate(ctx: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(), ctx.getClass(),
    ]);
    return isPublic ? true : super.canActivate(ctx);
  }
}
```

```typescript
// app.module.ts
providers: [
  { provide: APP_GUARD, useClass: ThrottlerGuard }, // ordem importa: throttle antes
  { provide: APP_GUARD, useClass: JwtAuthGuard },
  { provide: APP_GUARD, useClass: RolesGuard },
],
```

## 2. `@CurrentUser()` — um único jeito de obter o usuário

```typescript
export interface AuthUser { userId: string; role: Role; planId: string }

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);
```

Nunca aceite `userId` vindo do body/query/params para decidir "de quem é". O dono vem **sempre** do token.

## 3. Roles e políticas

`if (user.role !== 'ADMIN')` dentro do handler mistura autorização com lógica (viola SRP e é fácil de esquecer). Use decorator + guard:

```typescript
export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!required?.length) return true;
    const { user } = ctx.switchToHttp().getRequest();
    return !!user && required.includes(user.role);
  }
}

// uso
@Roles(Role.ADMIN)
@Delete('admin/users/:id')
remove(@Param('id', ParseUUIDPipe) id: string) { ... }
```

Quando as regras passam de "papel" para "papel + atributo do recurso + plano" (ex.: "pode publicar se dono E plano permite E campanha ativa"), extraia um **Policy service** (`CampaignPolicy.canPublish(user, campaign)`) ou use CASL. Mantém as regras testáveis isoladamente.

## 4. Ownership (IDOR / BOLA — OWASP API #1)

**Errado** — busca e esquece de checar, ou checa depois:
```typescript
const c = await prisma.campaign.findUnique({ where: { id } });
if (c.userId !== user.userId) throw new ForbiddenException(); // vaza existência + fácil esquecer
```

**Certo** — o dono faz parte da query:
```typescript
const c = await prisma.campaign.findFirst({ where: { id, userId: user.userId } });
if (!c) throw new NotFoundError('Campaign', id); // 404 nos dois casos
```

Escrita com escopo (atômico, sem janela de corrida entre checar e escrever):
```typescript
const { count } = await prisma.campaign.updateMany({
  where: { id, userId: user.userId },
  data: dto,
});
if (count === 0) throw new NotFoundError('Campaign', id);
```

Relações aninhadas: cheque o dono na raiz.
```typescript
prisma.salesPost.findFirst({ where: { id, campaign: { userId } } });
```

**Solução estrutural:** centralize em um repositório com escopo (ver `dados-prisma.md`) para que seja impossível chamar sem `userId`.

**Quando ownership NÃO se aplica:** endpoints públicos por design (redirect de link curto, página pública de feedback, webhook). Ali, os riscos são outros: enumeração (use IDs não sequenciais — UUID/cuid/nanoid), abuso de volume (rate limit), fraude de métricas (deduplicar por IP+UA+janela de tempo, filtrar bots), e para webhooks, **validar assinatura HMAC** com `crypto.timingSafeEqual` sobre o raw body.

## 5. JWT, cookies e refresh

- Access token curto (5–15 min), refresh token longo (7–30 dias) **rotativo**: a cada uso, emite novo e invalida o anterior; reuso de refresh antigo = sinal de roubo → revogar a família inteira.
- Guarde refresh tokens **hasheados** no banco, com `revokedAt`, para permitir logout real.
- Web: tokens em cookie `httpOnly; Secure; SameSite=Lax|Strict`, `path` restrito para o refresh (`/auth/refresh`). Com cookie, adicione proteção CSRF em métodos mutáveis.
- Fixe o algoritmo na verificação (`algorithms: ['HS256']` ou `RS256`) — evita ataques de confusão de algoritmo. Valide `iss`, `aud`, `exp`.
- Não coloque dados sensíveis no payload: JWT é assinado, não cifrado.
- Rotacionar `JWT_SECRET` desloga todos. Para rotação sem downtime, use `kid` no header e aceite duas chaves durante a transição.

## 6. Senhas

- `argon2id` (preferido) ou `bcrypt` custo ≥ 12. Não invente hashing.
- Login: mesma mensagem e tempo aproximado para "usuário não existe" e "senha errada" (compare contra um hash dummy quando o usuário não existe).
- Rate limit agressivo no login e no "esqueci a senha", por IP **e** por conta.
- Tokens de reset: aleatórios (`crypto.randomBytes(32)`), guardados hasheados, uso único, expiração curta.
