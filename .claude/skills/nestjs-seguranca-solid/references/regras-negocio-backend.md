# ID, Filtros e Regras de Negócio no Backend

## Índice
1. O princípio: o cliente pede, o backend decide
2. De onde vem cada dado
3. Pipeline de uma request com ID
4. Filtros: o cliente escolhe, o servidor limita
5. Regras de negócio moram no domínio
6. Ações em vez de "update genérico"
7. Permissões para a UI (sem confiar nela)
8. Antipadrões
9. Testes

---

## 1. O princípio: o cliente pede, o backend decide

Tudo que chega na request pode ser forjado: body, query, params, headers, cookies não assinados. Isso inclui requests do **seu próprio frontend**, porque qualquer pessoa abre o DevTools, o Postman ou o curl e manda o que quiser.

Por isso:
- **Esconder um botão no frontend é UX, não segurança.** Se o backend aceita a ação, ela está liberada para qualquer um.
- **Filtro feito no frontend é UX, não segurança.** Se a API devolve os dados de todo mundo e o front "filtra os do usuário", os dados já vazaram na resposta.
- **Cálculo feito no frontend é sugestão.** Preço, total, desconto, limite de plano, status: o backend recalcula ou busca no banco. Nunca aceita o valor pronto.

A regra prática: para cada campo da request, pergunte "o que acontece se um atacante mandar outro valor aqui?". Se a resposta for "ele vê/altera dado alheio", "ele ganha algo" ou "ele pula uma etapa", esse campo não pode vir do cliente ou precisa ser revalidado no servidor.

## 2. De onde vem cada dado

| Dado | Fonte confiável | Nunca de |
|---|---|---|
| Quem é o usuário (`userId`, `tenantId`, `role`) | Token validado (`@CurrentUser()`) | body, query, params, header customizado |
| Qual recurso (`:id`) | Param **validado** e depois resolvido **com escopo do dono** | Param usado cru em `findUnique({ id })` |
| Plano, créditos, limites | Banco, lido na hora | payload do cliente, payload antigo de job, cache velho |
| Status do recurso | Banco + máquina de estados no domínio | `dto.status` enviado pelo cliente |
| Preço, valor, comissão, totais | Calculado no servidor a partir do banco | `dto.price`, `dto.total` |
| Dono de um recurso novo | `user.userId` do token | `dto.userId` |
| Critérios de filtro | Query validada por DTO com allowlist | objeto `where` repassado direto ao Prisma |
| Datas de sistema (`createdAt`, `publishedAt`) | Servidor (`Clock`) | cliente |

## 3. Pipeline de uma request com ID

Sempre o mesmo caminho, na mesma ordem:

```
1. Formato   → ParseUUIDPipe (ou pipe de cuid) rejeita lixo cedo           → 400
2. Identidade → @CurrentUser() vindo do token                               → 401
3. Escopo    → repositório busca { id, userId } — alheio = inexistente      → 404
4. Permissão → policy decide se esta AÇÃO é permitida neste recurso         → 403/422
5. Regra     → service aplica a regra de negócio e persiste
```

```typescript
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.getForUser(user, id);
  }

  @Post(':id/activate')
  activate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.activate(user, id);
  }
}
```

O controller não tem `if`. Ele só entrega identidade + ID validado para o caso de uso.

```typescript
@Injectable()
export class CampaignsService {
  constructor(
    private readonly repo: CampaignsRepository,
    private readonly policy: CampaignPolicy,
    private readonly planAccess: PlanAccessChecker,
  ) {}

  getForUser(user: AuthUser, id: string) {
    return this.repo.getOwnedOrThrow(user.userId, id); // passo 3
  }

  async activate(user: AuthUser, id: string) {
    const campaign = await this.repo.getOwnedOrThrow(user.userId, id);   // 3. escopo
    await this.policy.assertCanTransition(campaign.statusCode, CampaignStatusCode.ACTIVE);          // 4. regra de estado
    await this.planAccess.assertCanActivateCampaign(user.userId);        // 4. regra de plano
    await this.repo.updateOwned(user.userId, id, { statusCode: CampaignStatusCode.ACTIVE, activatedAt: this.clock.now() });
  }
}
```

**Por que o escopo vem antes da permissão:** se a policy rodar primeiro com um recurso buscado sem escopo, a mensagem de erro pode revelar que o recurso existe ("campanha já está ativa") para quem não é dono. Primeiro garanta que o recurso é do usuário; só depois diga qualquer coisa sobre ele.

**IDs em relações:** quando o body referencia outro recurso (`dto.campaignId` ao criar um post, `dto.connectionId` ao publicar), esse ID também passa pelo passo 3. É um vetor clássico: o recurso principal é do usuário, mas ele pendura nele um ID de outra pessoa.

```typescript
async createPost(user: AuthUser, dto: CreateSalesPostDto) {
  await this.campaignsRepo.getOwnedOrThrow(user.userId, dto.campaignId);       // valida a referência
  await this.connectionsRepo.getOwnedOrThrow(user.userId, dto.connectionId);   // idem
  return this.postsRepo.create({ ...pick(dto, ['title', 'body']), campaignId: dto.campaignId });
}
```

## 4. Filtros: o cliente escolhe, o servidor limita

O cliente pode escolher **entre opções que o servidor oferece**. Ele nunca monta a query.

```typescript
export class CampaignFilterDto extends PageQueryDto {
  @IsOptional() @IsString() @Matches(/^[A-Z_]{2,40}$/)
  statusCode?: string; // existência validada contra a tabela campaign_status (ver modelagem-relacional.md)

  @IsOptional() @IsString() @MaxLength(100) @Trim()
  search?: string;

  @IsOptional() @IsISO8601()
  createdFrom?: string;

  @IsOptional() @IsIn(['createdAt', 'name', 'statusCode'])
  sortBy: 'createdAt' | 'name' | 'statusCode' = 'createdAt';

  @IsOptional() @IsIn(['asc', 'desc'])
  sortDir: 'asc' | 'desc' = 'desc';
}
```

A tradução de DTO para `where` é feita campo a campo, no repositório, e o escopo do dono é aplicado em um `AND` que o cliente não consegue sobrescrever:

```typescript
listOwned(userId: string, f: CampaignFilterDto) {
  const clientFilters: Prisma.CampaignWhereInput[] = [];
  if (f.statusCode) clientFilters.push({ statusCode: f.statusCode });
  if (f.search) clientFilters.push({ name: { contains: f.search, mode: 'insensitive' } });
  if (f.createdFrom) clientFilters.push({ createdAt: { gte: new Date(f.createdFrom) } });

  return this.prisma.campaign.findMany({
    where: {
      AND: [
        { userId, deletedAt: null },   // escopo do servidor: sempre presente
        ...clientFilters,              // opções do cliente: só restringem mais
      ],
    },
    orderBy: { [f.sortBy]: f.sortDir }, // seguro porque sortBy passou por @IsIn
    take: f.take,
    skip: f.skip,
    select: campaignPublicSelect,
  });
}
```

Por que `AND` e não spread: `{ ...clientWhere, userId }` depende da ordem das chaves e quebra fácil com `OR` vindo do cliente (`{ OR: [{ userId: 'outro' }] }` combinado com o spread vira uma consulta ampla). Com `AND`, os filtros do cliente só conseguem **restringir** o resultado, nunca ampliar.

Regras para filtros:
- Nunca aceite `where`, `include`, `select` ou `orderBy` como objeto vindo do cliente. Isso inclui bibliotecas que "convertem querystring em Prisma" sem allowlist.
- `include`/relações que o cliente pode pedir: allowlist (`@IsIn(['posts', 'metrics'])`). Cada relação expandida também precisa respeitar escopo e `select`.
- Filtros que dependem de papel (admin pode filtrar por `userId`, usuário comum não): decida no service a partir do `user.role`, não por "o campo veio ou não veio".
- Busca textual: limite de tamanho e paginação obrigatória, para não virar DoS.
- Contagem e agregação (`count`, `groupBy`, métricas) seguem o mesmo escopo. É comum proteger o `findMany` e esquecer o endpoint de métricas.

## 5. Regras de negócio moram no domínio

Toda regra que protege dinheiro, limite, estado ou dado de outra pessoa é **regra de negócio**, e mora no backend, em um lugar só.

**Onde colocar:**
- Regra de estado (quais transições são válidas) → policy ou método da entidade de domínio.
- Regra de plano/limite → `PlanAccessChecker`, chamado por HTTP **e** por jobs.
- Regra de cálculo (comissão, preço) → service de domínio puro, sem Prisma, fácil de testar.

**Máquina de estados explícita, guardada como dado:** as transições válidas ficam na tabela `campaign_status_transition`, e não num `enum` + constante no código. A policy lê essa tabela (em cache) e é o único lugar que decide. O modelo completo está em `modelagem-relacional.md` §3.

```typescript
@Injectable()
export class CampaignPolicy {
  constructor(private readonly lookups: LookupCache) {}
  async assertCanTransition(fromCode: string, toCode: string) {
    const allowed = await this.lookups.campaignTransitions(); // Set<'FROM>TO'>
    if (!allowed.has(`${fromCode}>${toCode}`)) {
      throw new BusinessRuleError('INVALID_TRANSITION', `Não é possível ir de ${fromCode} para ${toCode}`);
    }
  }
}
```

**Regra de limite atômica:** checar e consumir no mesmo `updateMany` condicional (ver `dados-prisma.md` §4). "Ler o contador, comparar em JS, gravar" deixa duas requests simultâneas passarem no limite.

**Uma regra, um lugar:** se o job de dispatch e o endpoint `POST /campaigns/:id/run-once` publicam, os dois chamam o mesmo `CampaignPublisher.publish(user, id)`, que faz escopo + policy + plano. Duplicar a regra em dois caminhos garante que um deles vai ficar desatualizado.

## 6. Ações em vez de "update genérico"

`PATCH /campaigns/:id` aceitando `{ status, name, ... }` mistura edição de dados com mudança de estado. A mudança de estado escapa das regras de transição, de plano e de audit.

Separe:
- `PATCH /campaigns/:id` → só campos editáveis livremente (`name`, `description`). DTO **sem** `status`, `userId`, `planId`, contadores.
- `POST /campaigns/:id/activate`, `/pause`, `/archive` → cada ação chama o caso de uso com suas regras e seu `@Audit()`.

Isso também deixa o frontend mais simples: ele chama a intenção ("ativar"), não monta o estado final.

## 7. Permissões para a UI (sem confiar nela)

O frontend precisa saber o que mostrar. O backend pode informar isso, calculado pelas **mesmas** policies:

```typescript
return {
  ...campaign,
  allowedActions: this.policy.allowedActions(user, campaign), // ex.: ['pause', 'archive']
};
```

O front usa `allowedActions` para habilitar botões. O backend **continua** validando em cada ação. Assim a regra existe em um lugar só, e a UI nunca fica mais permissiva (nem mais restritiva) que o servidor.

## 8. Antipadrões

- `@Body() dto` contendo `userId` e usando `dto.userId` para criar ou buscar.
- `findUnique({ where: { id } })` seguido de `if (x.userId !== user.userId)`.
- `prisma.x.findMany({ where: query.where })` ou qualquer `where` montado pelo cliente.
- API devolve tudo e o frontend filtra por usuário ou por permissão.
- Preço, desconto ou total aceito do body.
- `status`/`statusCode` editável no `UpdateDto`.
- `deleteMany`/`updateMany` com `where` que pode ficar vazio ou `undefined` (ver `escrita-segura.md`).
- Regra de limite só no frontend ("o botão some quando acaba o crédito").
- Mesma regra implementada no controller HTTP e de novo, diferente, no processor do job.
- Endpoint de métricas/contagem sem o mesmo escopo do endpoint de listagem.
- Mensagem de erro que revela estado de recurso alheio ("campanha já pausada") antes do escopo.

## 9. Testes

- Usuário B tenta `GET/PATCH/DELETE/POST :id/acao` em recurso de A → 404 em todas.
- Criar recurso referenciando ID de relação de outro usuário (`campaignId`, `connectionId`) → 404.
- Mandar `userId`, `status`, `price` no body → 400 (`forbidNonWhitelisted`).
- Filtro com `status` inválido, `sortBy` fora da allowlist, `search` gigante → 400.
- Listagem e métricas nunca retornam dados de outro usuário, mesmo com filtros combinados.
- Transições inválidas (`ARCHIVED → ACTIVE`) → 422.
- Duas requests simultâneas no último crédito → só uma passa.
