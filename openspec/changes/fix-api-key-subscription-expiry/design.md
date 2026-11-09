# Design

## Decisão: assinatura de `PlanAccessService.hasApiAccess`

```ts
hasApiAccess(userId: string): Promise<{ hasAccess: boolean; maxApiRequestsPerMonth: number | null }>
```

Alternativas consideradas:

1. **Boolean puro, igual a `hasAutomationAccess`.** O `ApiKeyGuard` precisaria de uma segunda consulta a
   `Subscription`/`Plan` só para ler `maxApiRequestsPerMonth` e aplicar a cota mensal — exatamente a consulta ad hoc
   que a issue pede para eliminar. Rejeitada.
2. **`assertHasApiAccess` que lança `ForbiddenException`, igual a `assertCanPublish`.** O guard precisa continuar
   checando a cota mensal (`ApiKeyRequestLog`) **depois** de confirmar acesso ao plano, então teria que capturar a
   exceção para decidir se chama `usageLog.record` com a mensagem certa, ou duplicar a mensagem em dois lugares.
   Rejeitada: mais acoplamento, nenhum ganho sobre a opção escolhida.
3. **Objeto com `hasAccess` e `maxApiRequestsPerMonth` (escolhida).** Uma única consulta no `PlanAccessService`,
   devolve tudo que o guard precisa; o guard decide a exceção e o log, mantendo a responsabilidade de "como recusar"
   no próprio guard (ele já faz isso para a cota). Consistente com o padrão do arquivo: métodos que devolvem boolean
   (`hasAutomationAccess`) quando o chamador só precisa de uma decisão, `assert*` quando o chamador sempre lança a
   mesma exceção. Aqui o chamador precisa de um dado além da decisão, então o objeto é a opção mais simples.

## Por que a cota mensal (`maxApiRequestsPerMonth`) não migra para o `PlanAccessService`

A cota é contada em `ApiKeyRequestLog`, uma tabela do módulo `api-keys`; nenhum outro `assert*`/`has*` do
`PlanAccessService` hoje lê uma tabela de outro módulo de domínio para contar uso (ele conta `AffiliateLink`,
`SalesPost`, `AiGeneration`, `ContentTemplate`, `ChannelSignature` — todas no próprio `shared` ou em módulos sem guard
dedicado). Mover a contagem para lá criaria uma dependência de `plan-access` em `api-keys` (ou exigiria importar o
Prisma model errado). `harden-api-keys-and-pii-retention` (não implementada) já planeja substituir essa contagem por
um contador Redis atômico por usuário — quando isso acontecer, o contador consome o `maxApiRequestsPerMonth` que
`hasApiAccess` devolve, sem precisar mudar a assinatura do método.

## Mensagem de erro

Mantém a mensagem atual do guard, `'O plano atual da conta não inclui acesso à API'`, para qualquer uma das duas
causas de recusa (plano sem `apiEnabled` ou assinatura vencida/inativa) — mesmo padrão que o guard já usa para não
vazar qual caso é (`invalidKeyError` na seção 401). Não reaproveita a mensagem de `assertCanPublish`
("Assinatura ativa necessária para publicar automações"): cada fluxo de `PlanAccessService` mantém a mensagem que já
usa; o `hasApiAccess` não lança, então a mensagem continua sendo decidida pelo `ApiKeyGuard`.
