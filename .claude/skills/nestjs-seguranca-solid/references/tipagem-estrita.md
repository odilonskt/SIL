# Tipagem Estrita: Sem `any`

## Índice
1. Por que `any` é problema de segurança
2. Configuração que impede `any`
3. O que usar no lugar
4. Casos comuns no NestJS
5. Prisma sem `any`
6. Exceções legítimas

---

## 1. Por que `any` é problema de segurança

`any` desliga o compilador naquele ponto e **contamina** tudo que toca: um `any` que entra num service vira `any` em cada variável derivada. Na prática, ele é a porta de entrada de vários bugs de segurança desta skill:

- `@Body() body: any` → mass assignment (`body.role`, `body.userId` chegam ao Prisma).
- `user: any` → `user.userId` pode ser `undefined` sem aviso → `where: { userId: undefined }` → **delete em massa** (ver `escrita-segura.md`).
- `catch (e: any) { res.json(e.message) }` → vazamento de mensagem interna.
- `JSON.parse(x) as any` → payload de job ou webhook usado sem validação.

A regra: **tudo que vem de fora é `unknown` até ser validado. Depois de validado, tem um tipo concreto.** Nunca `any`.

## 2. Configuração que impede `any`

### tsconfig.json
```jsonc
{
  "compilerOptions": {
    "strict": true,                        // inclui noImplicitAny, strictNullChecks, useUnknownInCatchVariables
    "noUncheckedIndexedAccess": true,      // arr[i] e obj[k] viram T | undefined
    "exactOptionalPropertyTypes": true,    // { a?: string } não aceita a: undefined explícito
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "noPropertyAccessFromIndexSignature": true,
    "strictPropertyInitialization": false  // DTOs com class-validator usam `!`; o resto continua estrito
  }
}
```

`strictNullChecks` + `noUncheckedIndexedAccess` são os que mais pegam bug de escopo: `user.userId` só é `string` se o tipo garantir.

### ESLint (typescript-eslint, flat config)
```javascript
// eslint.config.mjs
import tseslint from 'typescript-eslint';

export default tseslint.config(
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-expect-error': 'allow-with-description' }],
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-floating-promises': 'error', // promise sem await = erro engolido
    },
  },
  {
    files: ['**/*.spec.ts', '**/*.e2e-spec.ts'],
    rules: { '@typescript-eslint/unbound-method': 'off' }, // comum com mocks do Jest
  },
);
```

No CI: `tsc --noEmit` e `eslint . --max-warnings 0`. Um `any` novo quebra o build.

`no-unsafe-*` importa tanto quanto `no-explicit-any`: eles pegam o `any` **implícito** que vem de bibliotecas mal tipadas (`JSON.parse`, `req.body`, `axios` sem genérico).

## 3. O que usar no lugar

| Em vez de | Use | Quando |
|---|---|---|
| `any` para entrada externa | `unknown` + validação | body cru, JSON, payload de job, webhook, resposta de API |
| `any` para "vários tipos" | união discriminada | eventos, resultados, mensagens |
| `any` em função reutilizável | genérico `<T>` com restrição | helpers, repositórios, paginação |
| `as Tipo` | validação (`plainToInstance` + `validate`, ou zod `parse`) | dado que ainda não foi verificado |
| `objeto as Tipo` para literal | `satisfies Tipo` | configs, `select` do Prisma, mapas de constantes |
| `obj!` | checagem explícita + erro | valor que "sempre existe", mas o tipo não garante |
| `Function`, `object`, `{}` | assinatura concreta | callbacks, parâmetros |

### `unknown` + narrowing
```typescript
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
```

### Validação que produz tipo (zod)
```typescript
const WebhookEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('order.paid'), orderId: z.string().uuid(), amountCents: z.number().int() }),
  z.object({ type: z.literal('order.refunded'), orderId: z.string().uuid() }),
]);
type WebhookEvent = z.infer<typeof WebhookEvent>;

handle(raw: unknown) {
  const event = WebhookEvent.parse(raw); // lança se inválido; daqui em diante é tipado
  switch (event.type) {
    case 'order.paid':     return this.onPaid(event.orderId, event.amountCents);
    case 'order.refunded': return this.onRefund(event.orderId);
    default: { const _exhaustive: never = event; return _exhaustive; } // caso novo sem tratamento = erro de compilação
  }
}
```

### Genéricos com restrição
```typescript
export interface Paginated<T> { items: T[]; total: number; page: number; pageSize: number }

export async function paginate<T>(
  page: PageQueryDto,
  fetch: (take: number, skip: number) => Promise<T[]>,
  count: () => Promise<number>,
): Promise<Paginated<T>> {
  const [items, total] = await Promise.all([fetch(page.take, page.skip), count()]);
  return { items, total, page: page.page, pageSize: page.pageSize };
}
```

### Tipos de ID distintos (branded types)
Evitam passar um `campaignId` onde se espera um `userId`. Os dois são `string`, então o compilador não reclama da troca, e essa troca é um bug de escopo clássico.

```typescript
declare const brand: unique symbol;
type Brand<T, B> = T & { readonly [brand]: B };
export type UserId = Brand<string, 'UserId'>;
export type CampaignId = Brand<string, 'CampaignId'>;

deleteOwned(userId: UserId, id: CampaignId) { ... }
// deleteOwned(campaignId, userId) → erro de compilação
```
Crie os valores só nas bordas: no `@CurrentUser()` para o `UserId` e num pipe de param para o `CampaignId`.

## 4. Casos comuns no NestJS

### Usuário autenticado
```typescript
export interface AuthUser { readonly userId: UserId; readonly role: string; readonly planCode: string }
export interface AuthenticatedRequest extends Request { user: AuthUser }

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<Partial<AuthenticatedRequest>>();
  if (!req.user) throw new UnauthorizedException(); // nunca devolver undefined tipado como AuthUser
  return req.user;
});
```

### JWT strategy
```typescript
const JwtPayload = z.object({ sub: z.string().uuid(), role: z.string(), plan: z.string() });

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  validate(payload: unknown): AuthUser {
    const p = JwtPayload.parse(payload); // payload assinado ainda é validado em forma
    return { userId: p.sub as UserId, role: p.role, planCode: p.plan };
  }
}
```

### catch
```typescript
try { ... } catch (e: unknown) {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictError('...');
  throw e; // não engula; não assuma que é Error
}
```
Para mensagem de log: `const msg = e instanceof Error ? e.message : String(e);`.

### Jobs
```typescript
@Processor('dispatch')
export class DispatchProcessor extends WorkerHost {
  async process(job: Job<unknown>): Promise<void> {
    const data = DispatchJobSchema.parse(job.data); // Job<unknown>, e não Job<any>
    ...
  }
}
```
Tipar a fila na produção (`Queue<DispatchJobData>`) ajuda quem enfileira, mas **não** substitui validar no consumo: o Redis pode conter jobs de versões antigas.

### Config
`ConfigService<Env, true>` com o `Env` inferido do schema zod (ver `hardening.md`). `config.get('JWT_SECRET')` já retorna `string`.

### Resposta
Declare o tipo de retorno dos métodos públicos do controller e do service (`Promise<CampaignView>`). Isso impede devolver acidentalmente a entidade inteira com campos sensíveis.

## 5. Prisma sem `any`

```typescript
export const campaignViewSelect = {
  id: true, name: true, statusCode: true, createdAt: true,
} satisfies Prisma.CampaignSelect;

export type CampaignView = Prisma.CampaignGetPayload<{ select: typeof campaignViewSelect }>;
```

- Tipos de input do Prisma (`Prisma.CampaignWhereInput`, `Prisma.CampaignUpdateManyMutationInput`) para montar `where`/`data` dinamicamente. Nunca `const where: any = {}`.
- `$queryRaw<Row[]>` recebe um genérico, mas **não valida** nada. Trate o resultado como `unknown` e valide, ou pelo menos declare um tipo de linha explícito e mínimo.
- Um `data` tipado como `UpdateManyMutationInput` também não impede campos que o cliente não deveria mandar. Por isso o DTO e o `pick` continuam necessários.

## 6. Exceções legítimas

Raras, e sempre com justificativa escrita:
- Tipo de biblioteca incorreto → `// @ts-expect-error <motivo + link do issue>` (quebra quando a lib corrigir).
- Interop pontual com lib sem tipos → um arquivo `*.d.ts` com a tipagem mínima que você usa, em vez de `any` espalhado.
- Nos testes, também não use `any`: veja `testes-jest.md` para mocks tipados.
