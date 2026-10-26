# Documentação: Swagger + Projeto (sempre as duas)

Toda entrega tem **duas documentações**, porque elas respondem perguntas diferentes:

| | Swagger (OpenAPI) | Documentação do projeto (`docs/`) |
|---|---|---|
| Para quem | Quem **consome** a API (front, integradores, QA) | Quem **mantém** o sistema (devs, revisores, segurança, suporte) |
| Responde | *Como* chamar: rotas, entrada, saída, erros, auth | *Por que* e *como funciona*: regras, estados, permissões, dados, decisões |
| Fonte | Gerada do código (decorators + DTOs) | Escrita em Markdown, versionada junto com o código |
| Fica desatualizada quando | Faltam decorators ou exemplos | Alguém muda uma regra sem atualizar o doc |

**Definição de pronto:** um PR que muda endpoint, DTO, regra de negócio, schema, permissão ou job **atualiza as duas no mesmo PR**. Se não atualiza, o PR não está pronto.

## Índice
1. Swagger: configuração
2. Swagger: decorators reutilizáveis
3. Swagger: DTOs, erros, paginação, tabelas de domínio
4. Swagger: segurança da própria documentação
5. Documentação do projeto: estrutura
6. Documento de módulo
7. ADRs, classificação de dados, runbook
8. Garantir que as duas não fiquem desatualizadas

---

## 1. Swagger: configuração

```typescript
// src/docs/swagger.ts
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Feedback Pro API')
    .setDescription('API do Feedback Pro. Regras de negócio e fluxos: ver /docs no repositório.')
    .setVersion(process.env.npm_package_version ?? '0.0.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'jwt')
    .addApiKey({ type: 'apiKey', in: 'header', name: 'x-api-key' }, 'api-key')
    .build();
  return SwaggerModule.createDocument(app, config, {
    operationIdFactory: (controllerKey: string, methodKey: string) => `${controllerKey.replace('Controller', '')}_${methodKey}`,
  });
}

export function setupSwagger(app: INestApplication, enabled: boolean): void {
  if (!enabled) return;
  SwaggerModule.setup('api/docs', app, buildOpenApi(app), {
    jsonDocumentUrl: 'api/docs/openapi.json',
    swaggerOptions: { persistAuthorization: false },
  });
}
```

Ative o **plugin do CLI** em `nest-cli.json`. Ele infere tipos e `required` dos DTOs e evita `@ApiProperty` repetitivo:
```json
{ "compilerOptions": { "plugins": [{ "name": "@nestjs/swagger", "options": { "classValidatorShim": true, "introspectComments": true } }] } }
```
Com `introspectComments`, o comentário JSDoc do campo vira a `description` no Swagger.

## 2. Swagger: decorators reutilizáveis

Cada endpoint precisa de tag, resumo, auth e **todas as respostas possíveis**, incluindo os erros. Para não repetir isso em cada rota, combine os decorators uma vez:

```typescript
// common/swagger/api-decorators.ts
export class ErrorResponseDto {
  /** Código estável para o cliente tratar. Ex.: NOT_FOUND, PLAN_LIMIT_EXCEEDED */
  code!: string;
  message!: string;
  requestId!: string;
  details?: Record<string, string[]>;
}

export const ApiStandardErrors = () =>
  applyDecorators(
    ApiBadRequestResponse({ type: ErrorResponseDto, description: 'Entrada inválida ou campo não permitido' }),
    ApiUnauthorizedResponse({ type: ErrorResponseDto, description: 'Sem token ou token inválido' }),
    ApiTooManyRequestsResponse({ type: ErrorResponseDto, description: 'Rate limit excedido' }),
    ApiInternalServerErrorResponse({ type: ErrorResponseDto, description: 'Erro interno (sem detalhes)' }),
  );

/** Rotas de recurso com dono: documenta o 404 de isolamento */
export const ApiOwnedResource = (resource: string) =>
  applyDecorators(
    ApiBearerAuth('jwt'),
    ApiStandardErrors(),
    ApiParam({ name: 'id', format: 'uuid', description: `ID do(a) ${resource}` }),
    ApiNotFoundResponse({
      type: ErrorResponseDto,
      description: `${resource} não existe **ou pertence a outro usuário** (mesma resposta, por segurança)`,
    }),
  );

export const ApiBusinessRule = (...codes: string[]) =>
  ApiUnprocessableEntityResponse({
    type: ErrorResponseDto,
    description: `Regra de negócio violada. Códigos possíveis: ${codes.map((c) => `\`${c}\``).join(', ')}`,
  });

export const ApiPlanLimit = () =>
  ApiResponse({ status: 402, type: ErrorResponseDto, description: 'Limite do plano atingido (`PLAN_LIMIT_EXCEEDED`)' });
```

Uso: o controller fica documentado sem ruído.
```typescript
@ApiTags('Campanhas')
@Controller('campaigns')
export class CampaignsController {
  @Post(':id/activate')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Ativa uma campanha',
    description: 'Transição permitida a partir de DRAFT ou PAUSED. Exige plano com a feature CAMPAIGNS_ACTIVE. Regras: docs/modules/campaigns.md#ativação',
  })
  @ApiOwnedResource('campanha')
  @ApiBusinessRule('INVALID_TRANSITION')
  @ApiPlanLimit()
  @ApiNoContentResponse({ description: 'Campanha ativada' })
  activate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.campaigns.activate(user, id as CampaignId);
  }
}
```

A `description` da operação aponta para o doc do projeto. É a ponte entre as duas documentações.

## 3. Swagger: DTOs, erros, paginação, tabelas de domínio

**DTOs de entrada:** a documentação vem do DTO com class-validator + plugin. Para os campos que o plugin não infere, adicione `example` e `description`:

```typescript
export class CreateCampaignDto {
  /** Nome exibido para o usuário */
  @ApiProperty({ example: 'Black Friday 2026', minLength: 3, maxLength: 100 })
  @IsString() @Trim() @Length(3, 100)
  name!: string;

  /** Código do canal. Valores válidos: GET /api/v1/lookups/channels */
  @ApiProperty({ example: 'TELEGRAM', pattern: '^[A-Z_]{2,40}$' })
  @IsString() @Matches(/^[A-Z_]{2,40}$/)
  channelCode!: string;
}
```

**DTOs de resposta:** sempre um DTO/View explícito, nunca a entidade Prisma. Isso documenta exatamente o que sai e impede vazamento acidental.
```typescript
export class CampaignViewDto {
  id!: string;
  name!: string;
  statusCode!: string;
  /** Ações que o usuário pode executar agora (calculado pelo backend) */
  allowedActions!: string[];
  createdAt!: Date;
}
```

**Paginação genérica:**
```typescript
export const ApiPaginatedResponse = <T extends Type<unknown>>(model: T) =>
  applyDecorators(
    ApiExtraModels(PaginatedDto, model),
    ApiOkResponse({
      schema: {
        allOf: [
          { $ref: getSchemaPath(PaginatedDto) },
          { properties: { items: { type: 'array', items: { $ref: getSchemaPath(model) } } } },
        ],
      },
    }),
  );
```

**Tabelas de domínio (sem enum):** o Swagger não lista os valores válidos, porque eles estão no banco. Documente com `pattern` + `example` + referência ao endpoint de lookup (`GET /lookups/channels`), que também é documentado. Assim os valores válidos ficam descobríveis sem virar enum.

**Dados sensíveis no Swagger:**
- Senhas e segredos de entrada: `@ApiProperty({ writeOnly: true, format: 'password' })`.
- Schemas de resposta nunca têm campos `*Encrypted`, `*Hash` ou tokens.
- Campos mascarados: documente o formato (`example: '***.***.***-12'`, `description: 'CPF mascarado'`).
- **Exemplos nunca usam dados reais**: CPF de teste, `@example.com`, tokens com cara de falso (`fp_test_xxx`).

## 4. Swagger: segurança da própria documentação

- Em produção, a documentação é **desligada** ou fica protegida (basic auth via middleware, rede interna ou SSO). Ela é um mapa da sua superfície de ataque.
- `enabled` vem da config validada (`SWAGGER_ENABLED`, `false` por padrão em produção).
- Rotas internas/admin podem ficar fora do documento público (`@ApiExcludeController()`) e ir para um segundo documento, restrito.
- `persistAuthorization: false`, para o token não ficar salvo no navegador.

## 5. Documentação do projeto: estrutura

```
docs/
├── README.md                    # índice da documentação
├── architecture.md              # camadas, módulos, fluxo de uma request, decisões transversais
├── data-classification.md       # TODO campo sensível: classe, proteção, quem acessa
├── security.md                  # modelo de ameaças, controles, como reportar
├── domain/
│   ├── glossary.md              # linguagem ubíqua (template em assets/)
│   └── context-map.md           # bounded contexts e relações (Mermaid)
├── modules/
│   ├── campaigns.md             # um por módulo de negócio (template em assets/)
│   └── ...
├── adr/
│   ├── 0001-tabelas-de-dominio-no-lugar-de-enum.md
│   └── ...
└── runbooks/
    ├── rotacao-de-chaves.md
    └── incidente-vazamento.md
README.md (raiz)                 # como rodar, testar, variáveis de ambiente, links para docs/
```

Templates prontos em `assets/templates/`:
- `modulo.md`: documento de módulo.
- `adr.md`: registro de decisão.
- `data-classification.md`: inventário de dados sensíveis.
- `glossary.md`: linguagem ubíqua.

## 6. Documento de módulo

É o coração da documentação do projeto. Para cada módulo de negócio, ele registra:
- **Responsabilidade:** o que o módulo faz e o que **não** faz.
- **Modelo de dados:** tabelas, relações, tabelas de domínio usadas, `onDelete` e o motivo de cada um.
- **Regras de negócio**, numeradas (`CAMP-R01`), cada uma com onde está implementada e qual teste a cobre. A numeração permite citar a regra em PRs, testes e tickets.
- **Máquina de estados** em Mermaid, gerada a partir da tabela de transições.
- **Permissões:** quem pode o quê (dono, admin, público) por endpoint/ação.
- **Dados sensíveis:** campos, classe e proteção (link para `data-classification.md`).
- **Jobs e eventos:** o que dispara, idempotência, revalidações.
- **Códigos de erro** que o módulo emite.
- **Endpoints:** tabela resumida com link para o Swagger (sem duplicar o contrato).

Exemplo de máquina de estados:
```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> ACTIVE: activate (CAMP-R03, plano)
  ACTIVE --> PAUSED: pause
  PAUSED --> ACTIVE: activate
  DRAFT --> ARCHIVED: archive
  ACTIVE --> ARCHIVED: archive
  PAUSED --> ARCHIVED: archive
  ARCHIVED --> [*]
```

Nos testes, referencie a regra pelo código: `it('CAMP-R03: recurso alheio → 404, sem avaliar plano')`. Assim, dá para buscar no repositório quais testes cobrem cada regra.

## 7. ADRs, classificação de dados, runbook

- **ADR** (Architecture Decision Record): um arquivo curto por decisão relevante, com contexto, decisão, alternativas e consequências. Escreva um sempre que a decisão for difícil de reverter ou surpreender alguém depois (tabela de domínio vs. enum, blind index, extensão safe-write, AAD na cifra). ADR aceito não é editado; uma decisão nova cria um ADR novo que o substitui.
- **`data-classification.md`**: inventário vivo. Campo novo sensível = linha nova nesse arquivo, no mesmo PR. É a base para a LGPD (mapeamento de dados, resposta a titular, incidentes).
- **Runbooks**: passo a passo para operações críticas (rotação de chaves, restore de backup, incidente de vazamento, reprocessar fila), escritos para uma pessoa estressada às 3h da manhã.

## 8. Garantir que as duas não fiquem desatualizadas

**Swagger:**
- Teste e2e que gera o documento e verifica cada operação:
```typescript
it('toda operação está documentada', () => {
  const doc = buildOpenApi(app);
  const problems: string[] = [];
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const [method, op] of Object.entries(item) as Array<[string, OperationObject]>) {
      const where = `${method.toUpperCase()} ${path}`;
      const isPublic = Array.isArray(op.security) && op.security.length === 0;
      if (!op.summary) problems.push(`${where}: sem summary`);
      if (!op.tags?.length) problems.push(`${where}: sem tag`);
      if (!isPublic && !('401' in op.responses)) problems.push(`${where}: sem 401 documentado`);
      if (path.includes('{id}') && !('404' in op.responses)) problems.push(`${where}: sem 404 documentado`);
    }
  }
  expect(problems).toEqual([]); // a mensagem de falha lista exatamente o que falta
});
```
- No CI, gere o `openapi.json` e compare com o que está commitado (`git diff --exit-code`). Isso transforma mudança de contrato em algo visível no review. Opcionalmente, use `oasdiff` para detectar breaking changes.

**Projeto:**
- Template de PR com checkbox: "Atualizei `docs/modules/*.md` / `data-classification.md` / ADR, ou não se aplica porque...".
- `CODEOWNERS` para `docs/data-classification.md` e `docs/security.md`: mudanças ali exigem revisão de alguém de segurança.
- Revisão de código também revisa o doc: regra nova no código sem regra nova no doc é um comentário de review.
