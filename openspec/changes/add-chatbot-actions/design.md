## Decisões

- **Armazenamento: tabela, não Redis.** Redis com TTL não é durável nem deixa trilha de auditoria; a confirmação pode chegar
  após restart. Linhas terminais são purgadas (BR-CHAT-012). Redis fora = falha fechada (cota/trava já são Redis).
- **Modelo só propõe.** Confirmar, cancelar e desfazer são endpoints HTTP autenticados, nunca ferramentas: o modelo (ou texto
  injetado em resultado de ferramenta) não consegue confirmar a própria ação.
- **Resumo vem do banco.** `GET /chatbot/actions/:id` monta o resumo no servidor (prévia do post, canais, `scheduledAt` ISO e BRT,
  aviso de silêncio); nunca texto do modelo.
- **Idempotência por CAS.** `updateMany where {id,userId,status:PENDING,expiresAt>now}` -> `CONFIRMING`; `count==1` vence. Quem perde
  lê a linha e devolve o resultado guardado. O efeito é idempotente por si (CAS `DRAFT -> SCHEDULED`, `jobId` determinístico).
  `CONFIRMING` com mais de 60 s é retomado: sucesso se o post já está `SCHEDULED` com o mesmo `scheduledAt`.
- **Conteúdo visto = conteúdo publicado.** Na proposta o servidor grava um SHA-256 do que seria publicado (texto, `imageUrl`,
  destinos e o texto final de cada destino, em ordem estável). Fica em `ChatPendingAction.result` (vazio até a confirmação, que
  o sobrescreve), nunca em `params` (reparseado em modo estrito) nem visível ao modelo ou à API. Na confirmação recomputa: se
  difere (edição em outra aba), 422 `CHAT_ACTION_STALE`, ação FAILED, sem cobrar cota. Sem impressão guardada, nega.
  Janela residual: uma edição entre a checagem e o `scheduleDraft` (milissegundos) não é coberta aqui.
- **Estorno da cota é melhor esforço.** Se o Redis cai ao estornar, o erro original sobe e a ação volta a PENDING (só o nome do
  erro vai ao log); o estorno perdido expira com o TTL do contador.
- **Purga:** além das terminais, apaga PENDING/CONFIRMING com `expiresAt` mais antigo que a retenção (a expiração é preguiçosa).
- **Reuso:** `SalesPostsService` ganha `scheduleDraft` (mesmas checagens do `approve` + cadência e teto diário em `scheduledAt`
  pelo `PublishGuardService`) e `cancelScheduled`; `approve` mantém a assinatura.
- **Risco:** desfazer não devolve unidade extra de pacote de publicação (aceito, documentado, pergunta ao dono).
- **Ordem de migração:** migration -> serviços de automação -> store/ferramentas/endpoints -> prompt.

## Perguntas abertas ao dono (com o padrão aplicado)

1. Cota de ações por plano (BR-CHAT-008): padrão = só teto técnico (5 pendentes, 20 confirmações/dia).
2. Desfazer não estorna unidade de pacote extra de publicação: padrão = aceitar e documentar.
3. TTL da ação pendente (30 min) e janela de desfazer (até 60 s antes do envio): padrão = esses valores.

## Achados da investigação 2.4 (automacoes)

- **Silêncio 22h-7h (WhatsApp Z-API/Baileys):** o `dispatch` (`automation/sales-posts.service.ts`, `dispatch`) não checa horário; quem checa é `ZapiSendService.publishToGroup` (`zapi/application/zapi-send.service.ts:55-58`, `isQuietHour`). A recusa `QUIET_HOURS` volta sem `retryable` (`zapi/domain/send-policy.ts:44-47`: só `TOO_SOON` e `GUARD_UNAVAILABLE` retentam), então o alvo vira FAILED de vez. **Lacuna real:** agendar para 22h-7h num grupo WhatsApp (Z-API) falha no horário, sem adiar. Não corrigido aqui (anti-ban/publisher). O resumo da confirmação deve avisar do silêncio (já previsto) e/ou `agendar_post` recusar WhatsApp Z-API nessa janela: decisão do dono. O Cloud API e os demais canais não têm essa janela.
- **Decisão provisória (backend):** até o dono decidir, `agendar_post` recusa na proposta, e a confirmação recusa com 422 `CHAT_ACTION_QUIET_HOURS`, quando o post tem alvo `WHATSAPP_ZAPI` e `scheduledAt` cai na janela de silêncio (função e política de `zapi/domain/send-policy.ts`, sem copiar as horas); o resumo avisa do silêncio.
- **Sweeper (#60):** respeita `scheduledAt`. `sales-post-sweep.service.ts:40-47` só pega post com `scheduledAt < agora - 15 min` (ou sem `scheduledAt` e `createdAt` velho), nunca antecipa; reenfileira com `enqueue(id)` sem `runAt` (envio imediato, já vencido). Post cancelado (`CANCELED`) não entra (filtra `status: SCHEDULED`).
- `cancelScheduled` remove o job por `SalesPostDispatchQueueService.remove` (job ativo não é removido; o `dispatch` ignora post fora de SCHEDULED).
