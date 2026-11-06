## Context

Duas decisões desta change mudam comportamento visível para o usuário (o que acontece ao tentar remover uma conexão
em uso, e quando uma campanha pausa sozinha) e merecem registro explícito antes de implementar.

## Decisões

### D1. Remover conexão em uso: desativar em vez de bloquear — recomendação, não certeza

A issue #70 permite duas saídas: "devolve 409, ou desativa (`isActive=false`) em vez de apagar". Avaliamos as duas:

- **Bloquear com 409.** Mais simples de implementar e de explicar ("não dá pra remover, resolva o post/campanha
  primeiro"). Efeito colateral: o usuário tem que ir cancelar o post `SCHEDULED` ou pausar a campanha manualmente
  antes de conseguir desconectar um canal que, por exemplo, ele só quer trocar de token — dois passos para um caso
  comum (reconectar um bot).
- **Desativar (`isActive: false`) em vez de apagar.** Resolve o problema de raiz sem exigir um passo manual extra: a
  conexão para de aparecer como destino de novos posts/campanhas (o resto do código já trata `isActive: false` como
  "não usável": `dispatch` já falha com "Canal desativado" pra alvo cuja conexão está inativa, `approve` já rejeita
  se alguma conexão do post foi desativada). O post `SCHEDULED` em curso termina `FAILED` normalmente (canal
  desativado), a campanha `ACTIVE` continua existindo (só vai falhar a cada tick até o dono notar — o que a pausa
  automática do `campaign-scheduler-reconciliation` desta mesma change cobre). Nada é apagado — o dono pode reativar
  a conexão (rotacionar a credencial) e os dois fluxos voltam a funcionar sem recriar nada.

**Recomendação: desativar.** Justificativa: apagar de verdade (mesmo bloqueando com 409 primeiro) ainda exige um
hard delete eventual que não compõe bem com o requisito de preservar histórico (`SalesPostTarget` sobrevive à
remoção só enquanto a conexão continuar existindo como linha, nullable ou não — uma vez apagada, `connectionId` vira
null e a label/plataforma daquela conexão específica se perde do `SalesPostTarget.connection` incluído nas listas).
Desativar preserva os dois: histórico (a linha de `SocialConnection` continua existindo, com seu `platform`/`label`
originais) e segurança (o dono não consegue mais usá-la para novo envio). **Esta é uma decisão de produto; o dono
deve confirmar** — se a preferência for simplicidade (409 sempre, nunca um "soft delete" escondido atrás de um botão
de remover), a implementação muda só no passo 3 da tasks.md (trocar o `update({isActive:false})` por lançar
`ConflictException`), sem afetar o resto da change.

### D2. `SalesPostTarget.connection`: Cascade → SetNull

Não há alternativa razoável aqui: a issue pede explicitamente que o histórico sobreviva, e `Cascade` apaga a linha
de `SalesPostTarget` (não só desvincula). Com D1 implementado (remoção vira desativação quando há uso ativo), um
hard delete real só acontece quando a conexão NÃO tem post `SCHEDULED` nem campanha `ACTIVE` — mas pode ter posts
`SENT`/`FAILED` antigos, que são exatamente o histórico que a issue quer preservar. `SetNull` exige
`SalesPostTarget.connectionId` nullable (migração não totalmente aditiva: muda uma constraint NOT NULL existente,
mas sem perda de dados — nenhuma linha precisa de backfill, só a FK e a nullability mudam). `dispatch` e as
projeções que incluem `connection: { select: { platform, label } }` (`POST_SUMMARY_SELECT`, `ADMIN_LOG_SELECT`) já
usam `connection` como relação opcional? **Não** — hoje o include pressupõe `connectionId` sempre presente; a tarefa
correspondente ajusta os tipos/seleção para `connection` poder ser `null` e exibir algo como "Canal removido" no
lugar de `platform`/`label`.

### D3. `Campaign.connection` mantém `onDelete: Cascade` — não mudamos aqui

A issue cita a evidência de `Campaign.connection` em cascata, mas o critério de aceite só pede bloquear/desativar
quando a campanha está `ACTIVE` (coberto por D1: ao desativar em vez de apagar, a `Campaign` nunca é tocada por essa
cascata enquanto estiver `ACTIVE`). Uma campanha `PAUSED`/`DRAFT`/`COMPLETED` ainda pode ser apagada em cascata se
sua conexão for removida — isso fica como risco residual (ver "Riscos"), não como requisito desta change, para não
ampliar o escopo além do que a issue pede. Uma change futura pode avaliar `onDelete: Restrict` em
`Campaign.connection` para fechar essa lacuna também.

### D4. Classificação de falha de campanha para a pausa automática

Três categorias de retorno de `runOnce` (chamado pelo worker, `jobId` presente), decididas para dar uma regra
simples e não contar como falha algo que é só "sem oferta agora":

1. **Bloqueio permanente — pausa na hora, sem esperar N falhas.** Qualquer `ForbiddenException` de `assertRunnable`
   (conta inativa, plano sem automação, canal desativado, sem produto aprovado) ou `BadRequestException` de
   "template sem `{link}`". Nenhuma dessas se resolve sozinha com um novo tick — exigem ação do dono.
2. **Sem oferta elegível agora — não conta, não pausa.** `NotFoundException` de "nenhum produto atende aos filtros"
   ou "nenhuma oferta com cupom válido" — depende do catálogo/preço no momento, pode se resolver no próximo tick sem
   o dono fazer nada.
3. **Falha de publicação — conta para o contador, pausa ao atingir o limite.** `runOnce` retorna normalmente mas o
   post criado termina `FAILED` (publisher falhou). Incrementa `Campaign.consecutiveFailures`; ao atingir
   `CAMPAIGN_PAUSE_AFTER_FAILURES` (env, default 3), pausa. Um post `SENT` zera o contador.

## Riscos

- D1 (desativar em vez de bloquear) é reversível pelo dono (reativar a conexão), mas muda a API observável de
  `DELETE /automation/connections/:id` (deixa de sempre apagar) — comunicar no changelog/PR.
- D3: campanha `PAUSED`/`DRAFT` ainda perde a linha em cascata se a conexão for removida — aceito, fora de escopo.
- Merge com `harden-automation-dispatch-claim-and-safety` no mesmo `dispatch` e no mesmo
  `social-connections.service.ts`, e com `paginate-lists-and-atomic-plan-quota` na mesma `assertCanPublish`.
