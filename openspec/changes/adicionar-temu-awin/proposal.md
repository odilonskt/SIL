## Why

Usuários que divulgam produtos do Temu hoje só podem usar `AWIN_OUTRAS`, sem o marketplace aparecer nas listas nem na vitrine de integrações. O Temu opera programa de afiliados pela Awin, rede com API oficial já integrada (`AwinLinkBuilderService`). Falta registrar o marketplace seguindo o padrão da Dyson.

Fatos NÃO verificados (fontes oficiais não foram lidas; as páginas vieram vazias): termos do programa Temu na Awin, política sobre postagem automatizada e comissão (os valores divulgados por terceiros se contradizem). Por isso a geração de link só vai a produção depois do portão descrito abaixo.

## What Changes

- Backend: `TemuProvider` (`marketplace = 'TEMU'`, host `temu.com` e subdomínios) que gera link via `AwinLinkBuilderService`; `validateProductUrl` recusa com `NotImplementedException` (a Awin não expõe dados de produto, sem scraping). Registrado em `MARKETPLACE_PROVIDER_CLASSES`; comentário do `marketplace-provider.registry.ts` atualizado.
- Prisma: valor `TEMU` no enum `Marketplace` com migration NOVA (`ALTER TYPE "Marketplace" ADD VALUE 'TEMU';`), revisada pelo agente `migrations` antes do backend. Nenhuma migration existente é editada.
- Portão (obrigatório antes de liberar geração em produção): confirmar em conta Awin real que o Temu BR está aberto/aprovado e que o Link Builder aceita o anunciante, e ler os termos da Awin/Temu sobre postagem automática. Se falhar, o Temu fica só na interface e a geração recusa com mensagem de limitação (como TikTok/Lazada); o usuário usa `AWIN_OUTRAS`.
- Frontend (somente depois que outro trabalho de frontend em `messages/*.json` liberar): `affiliate-links/types.ts` (4 listas + rótulo), `home/integrations-section.tsx` (entrada `temu` com `awin: true`), `Integrations.stores.temu` nos 7 idiomas, ícone genérico `Store` com o nome.
- Textos/UI: nenhuma comissão, selo "oficial" nem promessa de envio em massa.
- Fora de escopo: baixar logo de terceiros (fica o ícone genérico até o usuário fornecer o arquivo oficial); preview de produto (`products/types.ts` não muda); qualquer scraping; comissão em texto.
- Fixture do Temu em `add-marketplace-provider-contract-tests`: essa change está 0/7 e cobre 41 providers, então a fixture NÃO entra agora; anotar para ela cobrir 42.

## Capabilities

### New Capabilities
Nenhuma.

### Modified Capabilities
- `marketplace-provider-registry`: Temu passa a ser resolvido para provider Awin; recusa explícita quando o portão falha.

## Impact

- `packages/backend/src/modules/marketplace/providers/temu.provider.ts` (+ spec), `marketplace.module.ts`, `marketplace-provider.registry.ts`
- `packages/backend/prisma/schema.prisma` e nova migration; `prisma:generate`
- `packages/frontend/src/components/affiliate-links/types.ts`, `components/home/integrations-section.tsx`, `messages/{ar,en,es,ja,ko,pt,zh}.json`
- Sem variável de ambiente nova. Sem dependência nova.
