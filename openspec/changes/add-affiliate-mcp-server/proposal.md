# Proposal

## Why

O afiliado que usa a plataforma hoje só consulta produtos, links e métricas pelo painel web. Um servidor MCP local
permite que ele pergunte isso ao seu próprio assistente de IA ("quais links mais clicaram esta semana?", "o que tem
no catálogo de beleza?") sem abrir o painel.

A base de autenticação já existe (chave de API com hash, expiração, revogação, plano, cota mensal, rate limit por
chave e auditoria), mas a superfície pública acessível por chave tem hoje um único endpoint
(`GET /public-api/products/random`). Falta expor, por chave, a leitura de catálogo, links e métricas do próprio
usuário, e falta o servidor MCP que consome isso.

A v1 é somente leitura de propósito: a chave de API não tem escopos e o fluxo de aprovação de posts não deve ser
contornado por um agente. Escrita (links, rascunhos) fica para uma change futura que introduza escopos.

## What Changes

- Novos endpoints **somente GET** sob `public-api/`, autenticados por `X-API-Key` com o mesmo conjunto de guards do
  endpoint existente (`ApiKeyGuard`, `ApiKeyThrottlerGuard`, `ApiKeyAuditInterceptor`):
  - produtos aprovados do catálogo: listagem e detalhe enxuto (sem registrar visualização);
  - links de afiliado do dono da chave;
  - métricas do dono da chave: visão geral, cliques por marketplace, produtos mais clicados e desempenho por link.
- Novo pacote `packages/mcp`: servidor MCP local, transporte **stdio**, cliente fino dessa API pública. Expõe 7
  ferramentas de leitura, todas anotadas como somente leitura. Não acessa banco nem importa código do backend.
- A chave e a URL da API chegam ao servidor por variáveis de ambiente (nunca por argumento de linha de comando) e o
  servidor falha na inicialização, com mensagem clara em stderr, se faltarem.
- Documentação de como gerar a chave e registrar o servidor em um cliente MCP (Claude Desktop / Claude Code).
- Sem **BREAKING**: nenhum endpoint existente muda de contrato.

## Capabilities

### New Capabilities
- `affiliate-public-api`: leitura, por chave de API, do catálogo aprovado e dos links e métricas do dono da chave;
  somente GET, sem efeito colateral de escrita além da auditoria de uso da chave, sempre escopada ao dono.
- `affiliate-mcp-server`: servidor MCP local (stdio) que expõe essa leitura como ferramentas, configurado por
  ambiente, com limites de tamanho de resposta e sem vazar a chave.

### Modified Capabilities
<!-- Nenhuma: nenhum requisito de spec existente muda. `owned-resource-writes` trata de escrita; esta change só lê. -->

## Impact

- **Backend** (`packages/backend`): três controllers públicos novos (produtos já existe e ganha duas rotas;
  links de afiliado e analytics ganham um cada); `AffiliateLinksModule` e `AnalyticsModule` passam a importar
  `ApiKeysModule`; um método de leitura enxuta em `ProductsService`. Sem migração de banco, sem variável de
  ambiente nova.
- **Novo pacote** `packages/mcp` (já coberto por `packages/*` em `workspaces`). Dependências novas:
  `@modelcontextprotocol/sdk` e `zod` (esta já usada no backend).
- **Plano e cota**: cada chamada do MCP conta na cota mensal e no limite de 60 req/min da chave; o plano precisa ter
  `apiEnabled`.
- **Segurança**: uma chave vazada passa a dar leitura dos links e métricas do dono (antes só um produto aleatório).
  Mitigação existente: revogação e expiração. Escopos por chave ficam fora desta change.
- **Fora de escopo**: ferramentas de escrita, criação de rascunhos de post, aprovação/disparo de posts, campanhas,
  transporte HTTP/OAuth remoto, escopos de chave de API.
