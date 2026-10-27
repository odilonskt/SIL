# Design

## Context

`SocialConnectionsService.testDiscord` envia um `POST` para a `webhookUrl` que o cliente mandou. Não há validação de host: o único filtro é `typeof webhookUrl === 'string'`.

## Decisions

- **Lista de hosts permitidos para o webhook do Discord.** Aceitar somente `https` com host `discord.com` ou `discordapp.com` (e seus subdomínios, como `ptb.` e `canary.`) e caminho começando em `/api/webhooks/`. É o formato público documentado pelo Discord. Rejeitado: tentar bloquear IPs privados (lista de bloqueio é incompleta e sujeita a rebinding de DNS); uma lista de permissão no host é mais simples e mais segura.
- **Erro de teste de conexão com mensagem fixa.** `testConnection` passa a devolver mensagens fixas por provedor e nunca o `error.message` da biblioteca de rede, que pode conter a URL (e portanto o token do bot).
- **Testes antes das correções.** Os requisitos de escopo, cifra e validação são escritos como testes que passam hoje (caracterização). Os quatro achados viram testes que **falham** primeiro, e só então o código é corrigido, para cada correção ter um teste que a justifique.

## Risks / Trade-offs

- [Um webhook legítimo de domínio não listado deixa de ser aceito] → hoje só Discord é suportado, e o Discord só emite webhooks nesses domínios. Se um proxy próprio for necessário, vira decisão explícita e nova change.
- [Remover `credential` da resposta de `POST /social-connections`] → o frontend (`components/settings/social-connections.tsx`) ignora o corpo da resposta e recarrega a lista por `GET`, então não há consumidor afetado.
