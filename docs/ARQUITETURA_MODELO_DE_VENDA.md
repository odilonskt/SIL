# Arquitetura: Modelo de Venda

> Proposta de 2026-11-13 sobre `origin/develop` (`ad9a0d0`). Nada aqui está implementado além do que é citado como
> "existe". Cada fase vira uma change OpenSpec antes de ser construída (`spec-writer`). Decisões em aberto estão na
> última seção e são da dona.

## Ideia

**O cliente modela a venda uma vez; o SIL executa.** O afiliado não monta arte, texto, link, agenda nem relatório: ele
preenche um assistente de 5 passos e o SIL encontra a oferta, monta o post, confere as regras, publica nos canais
oficiais e mostra cliques, vendas, comissão e lucro.

O "Modelo de Venda" **não é um módulo novo**: é a evolução de `Campaign`, que já escolhe ofertas por filtro e
pontuação, gera posts com template, respeita o modo de aprovação e roda numa fila BullMQ. Este doc lista o que falta.

## O que o cliente faz e o que o SIL faz

| Cliente (uma vez) | SIL (sempre) |
| --- | --- |
| Conecta os canais (bot do SIL como admin no Telegram, Discord, Instagram oficial) | Busca ofertas nas fontes oficiais e atualiza preço |
| Cadastra o ID de afiliado de cada loja (`MarketplaceTag`, já existe) | Filtra, pontua e não repete produto |
| Escolhe a identidade (logo, cores, template) | Gera arte e texto no formato de cada canal |
| Cria o Modelo de Venda no assistente | Confere as regras da loja e do canal (Policy) |
| Aprova só as exceções, se quiser | Agenda, publica, tenta de novo em falha transitória |
| Olha o painel | Mede cliques, puxa vendas e calcula comissão e lucro |

## Fluxo

```mermaid
flowchart LR
  subgraph Cliente
    W[Assistente do Modelo de Venda]
  end
  subgraph SIL
    S[Fontes de oferta<br/>marketplace providers] --> F[Seleção<br/>filtros + pontuação + sem repetir]
    W --> F
    F --> P{Policy<br/>loja x canal}
    P -- bloqueia --> X[Descartada com motivo]
    P -- alerta / exceção --> A[Fila de aprovação]
    P -- ok --> C[Conteúdo<br/>texto + arte por canal]
    A -- aprovado --> C
    C --> Q[Agenda por canal<br/>horários + limite/dia]
    Q --> PUB[Publishers oficiais<br/>Telegram, Discord, Instagram, WhatsApp]
    PUB --> L[Link rastreado /r/:id<br/>por alvo]
    L --> M[Métricas]
    V[Vendas: API da loja / CSV] --> M
    M --> D[Painel: cliques, vendas, comissão, lucro]
  end
```

## O assistente (5 passos) e onde cada campo mora

| Passo | Pergunta ao cliente | Campo | Situação |
| --- | --- | --- | --- |
| 1. O que vender | Lojas, categorias, faixa de preço, desconto mínimo, nota mínima | `Campaign.minPrice/maxPrice/minDiscountPercent/minRating` | existe; **falta** `marketplaces[]` e `categoryIds[]` |
| 2. Estilo | Oferta relâmpago, cupom, premium… (preset) | preset = template de texto + template de arte + tom de IA | texto existe (`ContentTemplate`, `aiTone`); **falta** arte |
| 3. Identidade | Logo, cores, assinatura | **novo** `BrandKit` por usuário; `ChannelSignature` existe | parcial |
| 4. Onde | Canais | hoje `connectionId` (1 canal); **passa a** `ChannelList` (existe) ou N conexões | falta |
| 5. Ritmo e controle | Horários, máx. posts/dia por canal, aprovação | hoje `intervalMinutes` + `approvalMode`; **falta** janelas de horário, limite/dia (BR-PUB-009) e modo híbrido | parcial |

Depois de salvo, o cliente só vê o card do modelo: ativo/pausado, última publicação, cliques hoje, vendas atribuídas,
botões pausar/editar/histórico.

**Modo de aprovação híbrido** (recomendado como padrão): `AUTOMATIC` publica sozinho, mas manda para aprovação o que
cair numa exceção: preço não atualizado há mais de X horas, sem imagem, alerta da Policy, primeira oferta de uma loja
nova. Reusa `SEMI_AUTOMATIC` (rascunho) para esses casos; não precisa de modo novo, só da regra de exceção.

## Blocos técnicos

### 1. Fontes de oferta (`marketplace`, existe o registry de providers)

Uma fonte por loja, atrás do `MarketplaceProviderRegistry` que já existe:

| Loja | Caminho | Observação |
| --- | --- | --- |
| Shopee | API oficial de afiliados (ofertas, link curto, relatório de conversão) | **primeira loja**: única com venda por API |
| Awin | API e feeds de produto, transações | já há provider `awin/` |
| Amazon | Creators API (a PA-API foi desligada em 2026) | só libera com 10 vendas em 30 dias: o cliente ativa quando for elegível |
| Mercado Livre e lojas sem API | **"traga seu link"**: o cliente cola o link já gerado; o SIL só lê metadados públicos como apoio e pede o que faltar | nunca scraping nem cookie de sessão |

Cada oferta guarda `priceCheckedAt`; oferta com preço velho vira exceção (não publica sozinha). Isso também resolve
BR-CONT-001 (texto não afirma o que o dado não sustenta).

### 2. Seleção (`campaigns`, existe)

Filtros (BR-CAMP-012) e pontuação (BR-CAMP-013) existem. Falta:
- **Não repetir** o mesmo produto no mesmo canal dentro de N dias (BR-CAMP-014, ausente).
- **Pausa automática** quando o modelo não pode rodar: canal desconectado, cota, ID de afiliado inválido
  (BR-CAMP-010), com notificação ao cliente.
- **Reconciliar os agendamentos ao subir** o backend (BR-CAMP-011).

### 3. Policy: regras de loja x canal (novo, pequeno)

Uma tabela em código, versionada, consultada **ao salvar o modelo** (aviso no assistente) e **em cada execução**
(bloqueio):

```
(loja, plataforma do canal, tipo do canal: público | privado) -> permitido | alerta | bloqueado, motivo, fonte
```

Mora num serviço do módulo `campaigns` (ou `shared/policy`) e começa com as regras confirmadas nos termos oficiais
de cada programa. Exemplo a confirmar antes de codar: restrição do Mercado Livre para grupos privados de
WhatsApp/Telegram. Toda regra entra com o link do termo como fonte; regra sem fonte não entra.

### 4. Conteúdo: texto e arte (`content`, texto existe)

- **Texto:** já existe (variáveis fechadas, prévia, assinatura por canal, limite de caracteres, IA com cota).
  Falta aplicar assinatura e limite no envio (BR-PUB-011) e o aviso "link de afiliado" em todo post (BR-PUB-010).
- **Arte (novo):** `ImageTemplate` = layout com camadas que apontam para campos (`product.image`, `product.title`,
  `price`, `oldPrice`, `discount`, `coupon`, `brand.logo`, `brand.colors`). Um layout gera os formatos por canal
  (feed 1080x1350, story/status 1080x1920, Telegram/Discord livre).
  - Render no backend num **worker BullMQ** (fila própria, concorrência baixa), saída WebP no S3 (backend na AWS).
  - Cache pela chave `hash(template, produto, preço, cupom)`: mesma oferta não renderiza duas vezes.
  - Começar com 3-4 presets fixos editáveis só em cor/logo; editor visual livre fica para a fase 3.
  - Biblioteca de render (Satori + resvg, ou sharp com SVG) é decisão da change da fase 1; não instalar antes.
- Imagem do produto só de fonte autorizada (API da loja ou material do programa).

### 5. Publicação (`automation`, existe)

`SalesPost` / `SalesPostTarget` com estados, falha isolada por alvo e retry de falha transitória já existem.
- **Ritmo por canal:** horários do modelo + máximo por dia + intervalo mínimo (BR-PUB-009). Respeitar o limite do
  Telegram (cerca de 20 mensagens/min por grupo e 30/s por bot) na fila.
- **Um envio por alvo** sem duplicar (BR-PUB-002, parcial): chave de idempotência por alvo.
- **WhatsApp:** só pelo caminho oficial. Cloud API para 1:1 e grupos da Groups API (até 8 pessoas, conta OBA). Para
  grupos grandes, **publicação assistida**: o SIL entrega arte + texto prontos e o cliente toca em "enviar" no
  próprio WhatsApp (link de compartilhamento). Nunca automação do WhatsApp Web.
- **Canal principal recomendado:** Telegram (Bot API oficial, sem limite de membros).

### 6. Métricas, vendas e lucro (`analytics`, cliques existem)

Três níveis, cada um com o rótulo honesto do que é:

| Nível | Dado | Fonte | Situação |
| --- | --- | --- | --- |
| Publicação | posts, falhas, agendados | `SalesPost(Target)` | existe |
| Clique | por produto, modelo, canal, template, horário | `AffiliateLinkClick.salesPostTargetId` (bot não conta) | existe; **falta** recorte por canal e período (BR-ANLT-009) |
| Venda e comissão | pedidos, valor, comissão | API da loja ou CSV | **ausente** (BR-ANLT-010) |

**Atribuição:** cada `SalesPostTarget` gera um sub-ID no link da loja que aceita (Shopee `subId`, Awin `clickref`).
A venda que volta com esse sub-ID é atribuída ao post, logo ao modelo, canal e template. Loja sem sub-ID: só cliques,
e o painel diz isso.

**Novo modelo `Conversion`** (rascunho para a spec):

```
Conversion
  userId, marketplace, externalOrderId (único por userId+marketplace)
  salesPostTargetId?   -- pela atribuição; null = venda não atribuída
  orderValue, commission, currency
  status: ESTIMADA | PENDENTE | VALIDADA | CANCELADA
  occurredAt, syncedAt, source: API | CSV
```

- Job diário por usuário e loja (Shopee `conversionReport`, Awin transactions), idempotente por `externalOrderId`.
- Importação de CSV para Amazon, Mercado Livre, Magalu, com prévia antes de gravar.
- Sem dado pessoal do comprador: só id do pedido, valor e status (LGPD: necessidade).
- Credenciais da API de cada loja cifradas como as outras (`MARKETPLACE_CREDENTIALS.md`).

**Lucro:**

```
lucro = comissão VALIDADA - custos que o cliente informar (plano do SIL, anúncios, outros)
```

O painel mostra **comissão estimada** e **lucro estimado** separados do **validado**; cancelamento e estorno da loja
baixam o valor. Nunca somar estimado com validado nem chamar clique de venda (BR-ANLT-001).

**Painel do cliente:** por modelo e no geral: cliques, pedidos atribuídos, taxa de conversão, comissão
(estimada/validada), lucro, e "o que funciona": melhor canal, melhor horário, melhor template, top produtos. Os
agregados diários ficam numa tabela de rollup (um job à noite), não em consulta pesada a cada abertura do painel.

### 7. Planos

Limites via `PlanAccessService` (nunca consulta solta): número de modelos ativos (BR-CAMP-023), canais, posts/dia,
renders de arte/mês, IA, histórico de métricas, sync de vendas. Preços e o que cada plano tem são decisão da dona;
não copiar preço nem tabela de concorrente.

## Segurança e LGPD (o que muda)

- Tudo escopado por `userId`; conexão, template, brand kit e conversão são do dono.
- Tokens de canal e credenciais de loja cifrados; nada disso em log.
- `Conversion` não guarda dado do comprador. Exclusão de conta apaga conversões e métricas do usuário.
- Arte e texto não prometem resultado ("ganhe X") nem mostram preço sem `priceCheckedAt` recente.

## Fases

Acompanhamento do MVP: #483 (decisões em #482 e #121; novas: #478, #479, #480, #481; existentes ligadas lá).

| Fase | Entrega | Regras que fecha |
| --- | --- | --- |
| **1. MVP "configure e esqueça"** | Assistente de 5 passos sobre `Campaign`; vários canais por modelo; horários e limite/dia; não repetir; pausa automática; arte com 3-4 presets + brand kit; Telegram como canal principal; Shopee como primeira loja; cliques por canal e período | CAMP-010, 011, 014, 023; PUB-009, 010, 011; ANLT-009 |
| **2. Vendas e lucro** | `Conversion` + sync Shopee e Awin com sub-ID; CSV para as demais; painel de comissão e lucro; Policy com regras confirmadas; modo híbrido de aprovação | ANLT-008, 010 |
| **3. Expansão** | Amazon Creators API; Instagram e Discord no assistente; WhatsApp oficial + publicação assistida; editor visual de arte; idiomas e moedas para vender fora do Brasil | — |

## Decisões em aberto (da dona)

1. Nome na interface: "Modelo de Venda", "Receita de Oferta" ou outro.
2. Padrão de aprovação para cliente novo: automático, híbrido ou manual.
3. Quais custos o cliente informa para o lucro (só plano do SIL, ou também anúncios e outros).
4. Limites por plano (modelos, canais, posts/dia, renders) e preço.
5. Biblioteca de render da arte e onde guardar (S3 já está na AWS).
6. Regras da Policy por loja: cada uma precisa do termo oficial como fonte antes de entrar.
