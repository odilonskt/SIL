## Decisão: demo primeiro, contrato real depois

O front só fala com a interface `ChatClient` (`lib/chat/client.ts`). Cada recurso novo nasce primeiro no `demo.ts` e na fixture, com testes; a troca para o endpoint real é uma tarefa final por recurso, sem mudar componentes. Alternativa rejeitada: esperar o backend (bloqueia a Stella por semanas).

## Riscos

- O contrato no front é cópia manual (sem pacote compartilhado): a fixture do backend é a trava; se #943/#946 mudarem o formato, `chat.test.ts` falha e o espelho é ajustado.
- Evento `source` e duração dos passos não existem no contrato atual: ficam como extensão do cliente até #946 decidir.
- O demo nunca liga em produção (só com `NEXT_PUBLIC_CHAT_MODE=demo`).

## Ordem

Grupos 1-6 funcionam só em demo. O grupo 7 (troca para backend real) só começa depois de #943, #944, #946 e #911 mergeados.
