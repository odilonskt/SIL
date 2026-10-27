# Proposal

## Why

`packages/backend/src/modules/marketplace/providers/` tem 41 providers (um arquivo por marketplace, `awin-generic.provider.ts` incluído) e o módulo inteiro tem um único spec, `marketplace-provider.registry.spec.ts`, que só confere o registro (unicidade, resolução, falha de boot). Nenhum teste exercita o que cada provider promete: rejeitar URL de outro domínio, não perder o produto ao gerar o link e não vazar credencial. Cada provider tem sua própria regex de domínio, e uma regex frouxa (por exemplo, sem `$` ou sem o ponto antes do domínio) deixaria gerar um link de afiliado para um domínio qualquer sem que nada quebre. Quem sente: o usuário que cola uma URL e recebe um link errado, e o time, que não tem rede de segurança ao adicionar o 42º provider.

## What Changes

- Um **spec de contrato parametrizado** que itera `MARKETPLACE_PROVIDER_CLASSES` (exportada por `marketplace.module.ts`, a lista que o registry usa) e aplica a cada provider as mesmas verificações. Um provider novo na lista é coberto sem escrever teste novo; ele só precisa de **uma linha de fixture** (URL de exemplo válida e categoria do provider). Um provider na lista sem fixture **faz o spec falhar** com mensagem clara, em vez de passar sem ser testado.
- Os providers têm quatro comportamentos reais, que o contrato modela em vez de fingir que todos são iguais:
  1. **Tag na URL** (Amazon, Mercado Livre): a tag do usuário vira parâmetro da própria URL do produto.
  2. **Credencial/tag do usuário numa API oficial** (os 33 que delegam ao `AwinLinkBuilderService`, sendo 32 lojas mais `AwinGenericProvider`, e ainda AliExpress e JD Union): o identificador do usuário vai à API da rede e o link vem da resposta dela.
  3. **Conta da plataforma** (Shopee e Rakuten): usam credenciais do ambiente e **ignoram** a tag do usuário.
  4. **Geração indisponível** (Etsy e eBay): `generateAffiliateLink` recusa com erro explícito, pois não há API de link configurada.
- `AwinGenericProvider` (`AWIN_OUTRAS`) é exceção deliberada à regra de domínio: aceita qualquer loja aprovada na conta Awin do usuário, e a própria Awin valida o anunciante.
- Os testes não fazem chamada de rede real: `fetch` é substituído por um dublê e as variáveis de ambiente por um `ConfigService` falso.
- Fora de escopo: alterar qualquer provider, corrigir o uso de credencial da plataforma por Shopee/Rakuten (ver nota), testar contra as APIs reais e cobrir `AwinLinkBuilderService` além do que o contrato exige.

**Correções ao pedido original** (fatos conferidos no código):

- "O link carrega o identificador de afiliado do usuário" **não vale para todos**: Shopee e Rakuten ignoram `affiliateTag` (usam `SHOPEE_AFFILIATE_APP_ID/SECRET` e `RAKUTEN_AFFILIATE_ID` do ambiente), e Etsy e eBay nem geram link. O requisito foi escrito por categoria. Shopee/Rakuten atribuírem a comissão à plataforma, e não ao usuário, é uma decisão de produto a confirmar, e **não é alterada aqui**.
- "`validateProductUrl` rejeita outro domínio" só é verificável nos 8 providers que não são Awin: os 33 que delegam à Awin sempre lançam `NotImplementedException` em `validateProductUrl`, sem olhar a URL. O requisito aceita "rejeita" ou "não implementado", mas **nunca** devolver dados para URL de outro domínio.
- "Credenciais nunca em logs": nenhum provider usa `Logger` ou `console` hoje; o teste protege contra regressão interceptando os dois.
- "Um provider novo é coberto sem escrever teste novo": vale para os testes; a fixture (uma linha de dados) continua necessária, porque o spec não pode adivinhar uma URL válida de um domínio novo.

## Capabilities

### New Capabilities
(nenhuma)

### Modified Capabilities
- `marketplace-provider-registry`: ganha requisitos ADDED com o contrato de cada provider. Os três requisitos atuais (resolução, extensibilidade, unicidade) não mudam.

## Impact

- **Backend**: novos `packages/backend/src/modules/marketplace/marketplace-provider.contract.spec.ts` e `marketplace-provider.contract.fixtures.ts`. Nenhum arquivo de produção muda.
- **Banco / env / migrations**: nenhum.
