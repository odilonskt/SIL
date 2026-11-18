# Tasks

## 1. Fixtures e spec de contrato (agente `backend`)

Os testes vêm primeiro; nenhum arquivo de produção muda nesta change.

- [ ] 1.1 Criar `marketplace-provider.contract.fixtures.ts` com uma entrada por classe de `MARKETPLACE_PROVIDER_CLASSES` (42, já incluindo `TemuProvider` depois de `adicionar-temu-awin`): categoria (`tag-na-url`, `api-oficial`, `conta-plataforma`, `indisponivel`), URL de produto válida, host(s) oficiais de API permitidos e, para os Awin, uma credencial JSON fictícia. Ler a regex de domínio de cada provider para montar a URL válida. Verificar com `yarn --cwd packages/backend type-check`
- [ ] 1.2 Criar `marketplace-provider.contract.spec.ts` com o teste de completude (provider sem fixture e fixture órfã falham com mensagem clara) e `describe.each` sobre a lista. Verificar com `yarn --cwd packages/backend test marketplace-provider.contract -t "completude"`
- [ ] 1.3 No mesmo spec, domínio: URL de outro domínio, URL que imita o domínio e texto que não é URL, em `generateAffiliateLink` e `validateProductUrl`, com `fetch` espiado (zero chamadas); `AwinGenericProvider` como exceção explícita. Instanciar cada provider com `ConfigService` e `AwinLinkBuilderService` reais ou falsos conforme a fixture. Verificar com `yarn --cwd packages/backend test marketplace-provider.contract -t "domínio"`
- [ ] 1.4 Link por categoria: Amazon e Mercado Livre preservam host, caminho e parâmetros e incluem a tag; Awin envia `publisherId`, `advertiserId` e URL no corpo e devolve a URL da resposta; Shopee e Rakuten não usam a tag; Etsy e eBay recusam com `BadRequestException`; variável de ambiente ausente gera `InternalServerErrorException`. Verificar com `yarn --cwd packages/backend test marketplace-provider.contract -t "link"`
- [ ] 1.5 Segredos e hosts: o `apiToken` não aparece no resultado nem em exceções, `Logger` e `console` espiados não recebem segredos, e todo `fetch` registrado vai a host da lista oficial da fixture. Verificar com `yarn --cwd packages/backend test marketplace-provider.contract -t "segredos"`
- [ ] 1.6 Suíte inteira e lint sem alterar arquivos. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend lint:check` (não usar `yarn lint`, que reescreve arquivos)

## 2. Achado para decisão do produto (sem código nesta change)

- [ ] 2.1 Se o produto confirmar que é um problema, abrir issue separada sobre Shopee e Rakuten gerarem link com a conta da plataforma e ignorarem a tag do usuário. Verificar com `gh issue list --search "Shopee Rakuten"`

## Workflow follow-up

- `qa` roda a suíte e confere que um provider novo sem fixture realmente quebra o spec (adicionar uma classe temporária à lista e desfazer).
- Análise do `devops`: o spec roda no job de testes existente, sem rede e sem variável de ambiente nova.
- Depois da revisão, arquivar a change (o archive aplica o delta em `marketplace-provider-registry`).
