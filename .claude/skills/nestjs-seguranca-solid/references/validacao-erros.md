# Validação e Tratamento de Erros

## 1. ValidationPipe global (uma vez, no main.ts)

```typescript
// common/pipes/validation.ts — instância ÚNICA, usada pelo main.ts e pelos testes
export const globalValidationPipe = new ValidationPipe({
  whitelist: true,              // remove campos sem decorator
  forbidNonWhitelisted: true,   // ...e rejeita a request se vierem (evita mass assignment)
  transform: true,              // converte para a classe do DTO
  transformOptions: { enableImplicitConversion: false }, // conversões explícitas, sem surpresa
  stopAtFirstError: false,
});

// main.ts / app.setup.ts
app.useGlobalPipes(globalValidationPipe);
```

Por que `forbidNonWhitelisted`: sem ele, `{ "name": "x", "role": "ADMIN", "userId": "outro" }` pode chegar num `prisma.update({ data: body })`. É o clássico **mass assignment**.

Não use `@UsePipes(new ValidationPipe())` por rota — duplica config e alguém esquece.

## 2. DTOs

```typescript
export class CreateCampaignDto {
  @IsString() @Trim() @Length(3, 100)
  name!: string;

  @IsString() @Matches(/^[A-Z_]{2,40}$/)
  channelCode!: string; // existência validada contra a tabela channel (modelagem-relacional.md §4)

  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true })
  targetUrl?: string;

  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ScheduleSlotDto)
  schedule!: ScheduleSlotDto[];
}

export class UpdateCampaignDto extends PartialType(CreateCampaignDto) {} // reuso, sem duplicar regras
```

Regras que valem a pena:
- **Limite tudo**: tamanho de string, tamanho de array, faixa numérica. Entrada sem limite vira DoS ou lixo no banco.
- **Nunca** coloque `userId`, `role`, `planId`, `createdAt` em DTO de entrada que o usuário controla.
- IDs em params: `@Param('id', ParseUUIDPipe)` (ou pipe próprio para cuid). Rejeita cedo, evita query inútil.
- URLs fornecidas pelo usuário que o **servidor** vai buscar → risco de **SSRF**. Valide protocolo, resolva o host e bloqueie IPs privados/loopback/metadata (169.254.169.254), e não siga redirects cegamente.
- Reutilize com `PartialType`, `PickType`, `OmitType`, `IntersectionType` (de `@nestjs/mapped-types` ou `@nestjs/swagger`).
- Decorators customizados para regras repetidas (ex.: `@IsCpf()`, `@IsStrongPassword()`), criados uma vez em `common/validators`.

`@Trim()` não existe no class-validator; crie com `class-transformer`:
```typescript
export const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
```

### Sanitização
- Texto puro: guarde como veio (após trim/limite) e **escape na saída**. React/Next já escapa em JSX; o perigo é `dangerouslySetInnerHTML`.
- Se precisa aceitar HTML (rich text): `sanitize-html` com allowlist de tags/atributos, no servidor.
- Regex para remover tags não é sanitização.

## 3. Erros de domínio + filtro global

Services não devem conhecer HTTP (SRP + DIP: o domínio não depende do transporte; o mesmo service roda em HTTP, job BullMQ ou CLI).

```typescript
// common/errors/domain.errors.ts
export abstract class DomainError extends Error {
  abstract readonly code: string;
}
export class NotFoundError extends DomainError {
  readonly code = 'NOT_FOUND';
  constructor(resource: string, id?: string) { super(`${resource} não encontrado`); }
}
export class PlanLimitExceededError extends DomainError {
  readonly code = 'PLAN_LIMIT_EXCEEDED';
  constructor(public readonly limit: string) { super(`Limite do plano atingido: ${limit}`); }
}
export class BusinessRuleError extends DomainError {
  constructor(public readonly code: string, message: string) { super(message); }
}
```

```typescript
// common/filters/all-exceptions.filter.ts
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  private static readonly statusByCode: Record<string, number> = {
    NOT_FOUND: 404,
    PLAN_LIMIT_EXCEEDED: 402, // ou 403, escolha e padronize
  };

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { id?: string }>();

    let status = 500;
    let body: Record<string, unknown> = { code: 'INTERNAL_ERROR', message: 'Erro interno' };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const r = exception.getResponse();
      body = typeof r === 'string' ? { code: 'HTTP_ERROR', message: r } : { code: 'HTTP_ERROR', ...r };
    } else if (exception instanceof DomainError) {
      status = AllExceptionsFilter.statusByCode[exception.code] ?? 422;
      body = { code: exception.code, message: exception.message };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') { status = 409; body = { code: 'CONFLICT', message: 'Registro duplicado' }; }
      if (exception.code === 'P2025') { status = 404; body = { code: 'NOT_FOUND', message: 'Não encontrado' }; }
      if (exception.code === 'P2003') { status = 422; body = { code: 'INVALID_REFERENCE', message: 'Referência inválida' }; } // FK
    }

    if (status >= 500) {
      this.logger.error({ requestId: req.id, path: req.url, err: exception }); // detalhe só no log
    }

    res.status(status).json({ ...body, requestId: req.id }); // nunca stack/SQL para o cliente
  }
}
```

Registre com `{ provide: APP_FILTER, useClass: AllExceptionsFilter }` (permite DI) em vez de `useGlobalFilters(new ...)`.

Pontos:
- Formato de erro **único** para toda a API (`code`, `message`, `requestId`, opcional `details`). O front trata por `code`, não por texto.
- `requestId` (via middleware ou `nestjs-pino` com `genReqId`) liga o erro do usuário ao log.
- Em produção, 500 nunca expõe `exception.message` — pode conter SQL, paths, dados.
- Erros esperados (404, 422) não precisam de `logger.error`; poluem alertas.

## 4. Validação fora do HTTP

Payloads de jobs, mensagens de fila e webhooks também são entrada não confiável. Valide com a mesma classe DTO:

```typescript
const data = plainToInstance(DispatchJobDto, job.data);
const errors = await validate(data, { whitelist: true, forbidNonWhitelisted: true });
if (errors.length) throw new UnrecoverableError('Payload inválido'); // BullMQ: não re-tenta
```

E valide variáveis de ambiente no boot (ver `hardening.md`).
