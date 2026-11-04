## Decisões

- **Padrão Dyson, sem ponto central novo.** Um provider por marketplace, delegando ao `AwinLinkBuilderService`. Alternativa descartada: apontar Temu para `AwinGenericProvider`, que perde a validação de host e o rótulo na interface.
- **Enum com migration nova.** `ADD VALUE` é irreversível no PostgreSQL e migration já criada não se edita; segue `20260918004000_awin_global_marketplaces`. O agente `migrations` revisa antes do backend.
- **Host restrito.** `/(^|\.)temu\.com$/`. Domínios regionais (ex.: `temu.com.br`) NÃO são cobertos; o executor confirma com uma URL real do Temu BR no portão e amplia a regex só com evidência.
- **Portão antes de produção.** Sem confirmação na conta Awin, a geração recusa com mensagem de limitação, pelo mesmo mecanismo de TikTok/Lazada (o executor lê `marketplace-provider.registry.ts`), e o frontend não anuncia geração.
- **Ordem.** migration (revisão) -> backend -> qa -> portão -> frontend -> qa. O frontend espera porque `messages/*.json` são compartilhados e só um trabalho por vez pode editá-los (dependência: liberação do trabalho de dashboard em andamento).
- **Sem logo de terceiros.** Ícone `Store` + nome até o usuário fornecer o arquivo oficial.

## Riscos

- Termos, política de automação e comissão do Temu não verificados; por isso nada disso aparece em texto.
- `ADD VALUE` não reverte: o rollback é remover o uso no código.
