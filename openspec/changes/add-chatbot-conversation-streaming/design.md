## Decisões

- **POST + `@Res`, não `@Sse`/GET:** `EventSource` não envia POST nem `Authorization`; o cliente usa `fetch` com leitura do corpo.
- **Contador de cota próprio que falha fechado:** `RedisService.incrementCounter` falha aberto e não pode ser usado. Redis fora = negar (proteção de custo vale mais que disponibilidade do chat v2).
- **Cobrança no início, estorno só se a execução falha antes de chamar o modelo:** evita burlar o teto abortando depois do custo.
- **Trava `SET NX` com TTL = teto de tempo da execução:** libera no `finally`; TTL cobre queda do processo.
- **Mensagem do assistente só sem `error`:** cancelamento e erro não deixam linha; o usuário já foi salvo, então o histórico pode terminar em turno de usuário. Ao montar o contexto, turnos consecutivos do mesmo papel são fundidos/descartados para nunca enviar dois iguais ao modelo.
- **Sem persistir partes do modelo:** reconstrução de `{role,text}` basta no v2 e evita guardar `thoughtSignature`; custo: ferramentas anteriores não ficam no contexto.
- **Alternativa descartada:** histórico enviado pelo cliente (forjável).
- **Ordem de entrega:** migration, depois `ia` (signal), depois backend, depois devops.
