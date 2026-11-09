## Why

A issue #175 (pai #174) pede um "composer rápido": colar o link do produto, ver o anúncio pronto por canal e enviar para uma lista de canais. Hoje `/automations` exige várias abas e passos para o primeiro post. O contrato de backend já está aberto em dois PRs ainda não mergeados: listas de canais (#376, `/channel-lists`) e o rascunho do composer (#381, `POST /sales-posts/compose`). Publicar e agendar dependem da issue #208, em implementação em outra branch.

## What Changes

- Rota autenticada `/compose` com uma única tela: campo de URL, template, destino (lista de canais OU canais avulsos), botão "Gerar prévia" e prévia por canal (texto, contagem de caracteres e avisos de limite devolvidos pela API).
- Cada "Gerar prévia" cria um `SalesPost` em rascunho no backend (comportamento do #381); a tela diz isso e leva ao `/automations`, onde os rascunhos já são listados.
- Gerenciar listas de canais sem sair da tela (diálogo): criar, renomear, remover, adicionar e remover canais; trata 403 (teto do plano, com link para `/precos`) e 409 (nome repetido).
- Estados de carregamento, vazio e erro acessíveis (`LoadError`, `Alert`, `LiveRegion`); 400, 403 e 404 do compose com mensagem legível.
- "Publicar agora" e "Agendar" aparecem desabilitados e rotulados "em breve" até a issue #208. `PATCH /automation/posts/:id/approve` NÃO é usado: ele enfileira o envio imediato sem a cadência por canal, a quota atômica e a idempotência que o #208 define, e não agenda.
- Item "Compor" no menu lateral. Textos em `messages/*.json` (namespace `Composer`, 7 idiomas; es, ja, ko, zh e ar escritos pelo agente, revisão nativa pendente).
- Cliente tipado em `src/lib/api.ts` (`composeSalesPost` e funções de `/channel-lists`); nenhum `fetch` avulso.

Fora de escopo: edição do texto da prévia (não há endpoint de edição de rascunho; fica para o #208), atalho "Compor" nos vazios de produtos e links, seletor de data/hora do agendamento, IA de texto (#99), cartão de imagem.

## Capabilities

### New Capabilities
- `frontend-composer-rapido`: tela `/compose` (URL, prévia por canal, destino, rascunho), listas de canais e botões de publicar/agendar desabilitados até o #208.

### Modified Capabilities
Nenhuma.

## Impact

- Novos: `src/app/compose/page.tsx`, `src/components/compose/*`, funções em `src/lib/api.ts`.
- Alterados: `components/layout/app-sidebar.tsx` (item "Compor"), `messages/*.json` (7 idiomas) e testes de paridade.
- Dependências de API não mergeadas: #376 (`/channel-lists`), #381 (`/sales-posts/compose`). Sem eles a tela mostra o erro de carregamento. Sem migração, sem env.
