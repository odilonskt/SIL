# Método de Análise para Encontrar Falhas

Revisar segurança "lendo o código de cima a baixo" acha pouco e cansa rápido. Este método é sistemático: mapear a superfície de ataque, seguir o dado da entrada até o efeito, fazer as perguntas do atacante, varrer padrões conhecidos, provar cada achado com teste e procurar variantes.

## Índice
1. Mapear a superfície de ataque
2. Seguir o dado: fonte → caminho → efeito
3. As perguntas do atacante
4. Varredura automática por padrões
5. Provar o achado
6. Análise de variantes
7. Registrar o achado

---

## 1. Mapear a superfície de ataque

Antes de ler qualquer lógica, liste **todas as portas de entrada**:

| Tipo | Como encontrar |
|---|---|
| Rotas HTTP | `@Controller`, `@Get/@Post/...` (o script lista); Swagger, se existir |
| Rotas públicas | `@Public()`, ou controllers sem guard, se o guard não for global |
| Webhooks | rotas públicas que recebem POST de terceiros |
| Jobs / filas | `@Processor`, `@Process`, `Worker` |
| Crons | `@Cron`, `@Interval`, repeatable jobs |
| WebSocket | `@WebSocketGateway`, `@SubscribeMessage` |
| Scripts/CLI | `scripts/`, comandos de manutenção |

Para cada entrada, anote: **quem pode chamar** (anônimo, usuário, admin, terceiro, sistema), **que dados recebe** e **o que ela altera ou revela**. Priorize nesta ordem: o que é público, depois o que escreve ou apaga, depois o que mexe com dinheiro ou limites, e por fim o que só lê.

## 2. Seguir o dado: fonte → caminho → efeito

Para cada entrada priorizada, trace cada campo recebido:

```
FONTE (param, body, query, header, payload de job, resposta de API externa)
  ↓ passa por validação? (DTO, pipe) — ou chega cru?
  ↓ é combinado com o escopo do dono? — ou usado sozinho?
  ↓ passa por regra de negócio? (policy, estado, plano)
EFEITO (sink):
  • query no banco (where / data)       → IDOR, mass assignment, injection, vazamento
  • delete/update                       → apagar/alterar dado alheio ou em massa
  • chamada externa (HTTP, publicação)  → SSRF, publicação duplicada, abuso
  • resposta                            → vazamento de campos, existência
  • log                                 → secret/PII em log
  • fila                                → secret no payload, job sem revalidação
```

**Uma falha quase sempre é um caminho em que um dado do cliente chega a um efeito sem passar por uma das barreiras.** Procure a barreira que falta.

## 3. As perguntas do atacante

Faça estas perguntas em cada entrada. Se a resposta for "sim" ou "não sei", há um achado candidato.

**Identidade e acesso**
- Consigo chamar sem token? Com token de outro usuário? Com token expirado ou de um usuário desativado?
- Consigo trocar o ID (param, body, query) por um de outra pessoa e ver ou alterar algo?
- O erro para "não existe" é diferente do erro para "não é seu"?

**Manipulação de dados**
- Se eu mandar campos extras (`userId`, `status`, `role`, `price`, `planCode`), algum é aceito?
- Consigo mandar um filtro, uma ordenação ou um `include` que amplie o resultado?
- Consigo pular um estado (DRAFT → ARCHIVED → ACTIVE)?
- Consigo referenciar um recurso de outra pessoa dentro do meu (`campaignId` alheio)?

**Quantidade e tempo**
- Se eu mandar 2 requests ao mesmo tempo, passo do limite ou duplico o efeito? (race condition)
- Se eu repetir a mesma request (replay) ou o job rodar 2x, o efeito duplica?
- Se o plano ou a permissão mudar entre enfileirar e executar, o job ainda executa?
- Sem limite de tamanho, página ou frequência, consigo derrubar ou encarecer o serviço?

**Vazamento**
- A resposta tem campos que eu não deveria ver (hash, token, dado de outro usuário, campos internos)?
- O erro 500 mostra stack, SQL ou path?
- O log grava senha, token, CPF ou e-mail?

**Escrita destrutiva**
- Existe algum caminho em que o `where` fica vazio ou com `undefined`?
- Um delete apaga mais do que parece, via cascata?

**Integrações**
- Webhook valida assinatura? Com `timingSafeEqual`, sobre o raw body?
- URL fornecida pelo usuário é buscada pelo servidor? (SSRF)
- Tokens de terceiros estão cifrados? Eles expiram sem aviso?

## 4. Varredura automática por padrões

Rode o script da skill na raiz do backend:

```bash
bash <caminho-da-skill>/scripts/varredura.sh packages/backend/src
```

Ele usa `grep` para listar **candidatos**, agrupados por categoria (ownership, escrita sem where, raw SQL, entrada sem validação, IDs vindos do cliente, filtros do cliente, enums, segredos, cripto, logs, rotas públicas). Isso **não** é um veredito: cada linha precisa ser verificada à mão usando as seções 2 e 3. Falsos positivos são esperados, e padrões que ocupam várias linhas podem escapar. O script acelera a busca; quem confirma a falha é você.

Também rode:
- `npm audit --omit=dev` (dependências).
- Um scanner de secrets no histórico do git (`gitleaks detect`), porque um secret apagado do código continua no histórico.
- `npx prisma validate` e uma revisão manual do `schema.prisma` (enums, `onDelete`, `@@unique`, índices de escopo).

## 5. Provar o achado

Um achado só está **confirmado** quando existe um teste que o reproduz. Siga o ciclo:

1. Escreva o teste e2e que explora a falha (ex.: usuário B deleta campanha de A). **Ele deve falhar**, ou seja, a exploração funciona.
2. Aplique a correção (de preferência a estrutural).
3. O teste passa. Mantenha-o na suíte como teste de regressão.

```typescript
it('usuário B não apaga campanha de A', async () => {
  const campaign = await factory.campaign({ userId: userA.id });
  await request(app.getHttpServer())
    .delete(`/api/v1/campaigns/${campaign.id}`)
    .set('Authorization', `Bearer ${tokenB}`)
    .expect(404);
  expect(await prisma.campaign.findUnique({ where: { id: campaign.id } })).not.toBeNull();
});
```

Sem prova, classifique como **"suspeita"**, não como falha confirmada. Isso evita relatório inflado e correção desnecessária.

## 6. Análise de variantes

Achou uma falha? **O mesmo erro quase certamente existe em outros lugares**, porque foi escrito pela mesma pessoa, no mesmo padrão, copiado e colado.

1. Descreva a falha como um padrão ("`findUnique` por `id` sem `userId` em modelo com dono").
2. Procure esse padrão no projeto inteiro (grep, ou uma busca estrutural como `ast-grep`/Semgrep).
3. Corrija todas as ocorrências de uma vez **e** crie a proteção estrutural (repositório com escopo, extensão, regra de lint) para o padrão não voltar.

Corrigir só a ocorrência reportada é tratar o sintoma.

## 7. Registrar o achado

Use este formato para cada achado:

```markdown
### [P0] Delete de campanha sem escopo de dono
- **Local:** campaigns.repository.ts:58 (`remove`)
- **Entrada:** DELETE /api/v1/campaigns/:id (autenticado)
- **Caminho:** param `id` → `prisma.campaign.delete({ where: { id } })` sem `userId`
- **Exploração:** usuário autenticado apaga campanha de qualquer outro usuário conhecendo o ID
- **Impacto:** perda de dados de terceiros; IDs aparecem em links públicos, o que facilita
- **Status:** confirmado (teste `campaigns.e2e-spec.ts › B não apaga campanha de A`)
- **Correção:** `deleteOwned(userId, id)` com `deleteMany({ where: { id, userId } })` + `count`
- **Estrutural:** extensão `safe-write` com `Campaign: 'userId'`
- **Variantes:** mesmo padrão em sales-posts.repository.ts:41, social-connections.repository.ts:77
```

Ordene o relatório por severidade e, dentro de cada severidade, pelas correções estruturais primeiro, porque elas resolvem vários achados de uma vez.
