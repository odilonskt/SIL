# Conteúdo: templates, assinaturas e IA (BR-CONT)

Texto das publicações: templates com variáveis, assinatura por canal, limite de caracteres, prévia e geração de copy
por IA. Uso em campanhas: [CAMPAIGNS.md](CAMPAIGNS.md). Cotas por plano: [SUBSCRIPTIONS_AND_PAYMENTS.md](SUBSCRIPTIONS_AND_PAYMENTS.md).

Código: `modules/content/` (`content-templates.service.ts`, `utils/render-template.ts`, `utils/template-facts.ts`,
`channel-char-limits.ts`, `channel-signature.service.ts`, `content-preview.service.ts`, `ai-content.service.ts`).
Modelos: `ContentTemplate`, `ChannelSignature`, `AiGeneration` (`prisma/schema.prisma:60-70,519-554`).

## Regras críticas (forma completa)

### BR-CONT-001 — Texto nunca afirma preço, desconto ou fato que o dado oficial não sustenta

- **Domínio:** Conteúdo · **Tipo:** comercial (honestidade, CDC) · **Status:** parcial · **Prioridade:** P0 ·
  **Candidata a OpenSpec**
- **Descrição:** variáveis de preço e desconto só são preenchidas com dado do produto; a IA não inventa preço,
  desconto, estoque, nota ou link; presets não fazem afirmação sem dado.
- **Objetivo de negócio:** evitar propaganda enganosa e manter a regra "não prometer resultado".
- **Ator:** usuário (template, IA), sistema (render).
- **O que existe:** `{preco_original}` e `{desconto}` só com desconto verificado (BR-CONT-013); linha com variável
  vazia é removida; o prompt da IA proíbe inventar preço, desconto, estoque, nota e links. Nos dados do catálogo nunca há "de". Os 9 presets pedem apelo emocional sem afirmação factual (urgência só pelo
  prazo real do cupom, sem depoimento) e cada fato fica na mesma linha da sua variável, então some junto com o dado.
- **Lacunas:** a saída da IA não é validada (só o prompt protege); nome e descrição do produto entram crus no prompt
  (injeção). Resolvidos em 2026-11-13: o "De R$ 50 por R$ 80" (`{preco_original}` só com `originalPrice > price`) e os
  presets "urgencia-estoque" e "recomendacao-pessoal", reescritos por decisão do dono.
- **Validações obrigatórias (desejadas):** saída da IA sem URL nova e sem número ausente nos dados. Implementadas:
  `preco_original` só se `originalPrice > price`; presets sem afirmação factual não verificável.
- **Impacto no banco:** nenhum.
- **Impacto na API:** `POST /content-templates/ai-generate`, `GET /content-templates/presets`, prévia.
- **Evidência:** `utils/template-facts.ts:24-53`; `ai-content.service.ts:90-110`; `content-template-presets.ts:25-75`.
- **Cenários de teste:** existentes `template-facts.spec.ts:14-80` e `content-template-presets.spec.ts:38-113`
  (`originalPrice < price` → linha "de" removida; frases proibidas; fato e variável na mesma linha). Falta: saída da IA
  com URL ou percentual inexistente → rejeitada.

### BR-CONT-002 — Geração por IA limitada por usuário e plano

- **Domínio:** Conteúdo · **Tipo:** comercial (cota) + técnica (custo) · **Status:** parcial · **Prioridade:** P1
- **Descrição:** gerar copy exige usuário ativo, assinatura válida (inclusive FREE), produto `APPROVED`, no máximo
  `AI_MAX_GENERATIONS_PER_MINUTE` por minuto (padrão 5) e `Plan.maxAiGenerationsPerMonth` por mês.
- **Objetivo de negócio:** controlar custo do provedor de IA.
- **Ator:** usuário autenticado (`userId` do token).
- **Fluxo esperado:** checa cota → trava 1 geração simultânea por usuário (por instância) → chama o provedor
  (timeout 20 s, sem retry, 512 tokens) → grava `AiGeneration` (sem texto) só após sucesso.
- **Fluxos alternativos:** acima do limite por minuto → 429; mês esgotado → 403; geração simultânea → 429; produto não
  aprovado → 404.
- **Lacunas:** trava por instância (N instâncias = N simultâneas); falha paga do
  provedor não é contada; erros do provedor não são tratados (change `limitar-ia-conteudo` parcial).
- **Impacto no banco:** `AiGeneration(userId, productId, cached, createdAt)`, índice `(userId, createdAt)`.
- **Impacto na API:** `POST /content-templates/ai-generate`.
- **Evidência:** `ai-content.service.ts:15-19,50-133`; `shared/plan-access/plan-access.service.ts:120-163`;
  `config/env.schema.ts:102`; seed: FREE 10, pagos 100 (`prisma/seed.ts:35-139`, decisão comercial).
- **Cenários de teste:** existentes `ai-content.service.spec.ts:51-144`; `plan-access.service.spec.ts:55-122`.
  Faltam: timeout do provedor conta ou não na cota (decidir); duas instâncias simultâneas.

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-CONT-003 | Template é do usuário | implementada | P0 | CRUD por `userId` (`updateOwned`/`deleteOwned`); alheio = 404 | `content-templates.service.ts:43-73` | `content-templates.service.spec.ts:86,116,145` |
| BR-CONT-004 | Variáveis fechadas | implementada | P1 | `{nome}`, `{preco}`, `{preco_original}`, `{desconto}`, `{link}`, `{cupom}`, `{validade}`, `{marketplace}`; desconhecida → 400 com a lista; nome ≤ 100, corpo ≤ 4096 | `utils/render-template.ts:13-46`; `content-templates.service.ts:16-53`; `dto/create-content-template.dto.ts:4-30` | `render-template.spec.ts:11-45`; `content-templates.service.spec.ts:51-109` |
| BR-CONT-005 | Linha sem valor some | implementada | P2 | Variável vazia ou indefinida remove a linha inteira; render não escapa (o publisher escapa) | `utils/render-template.ts:84-109` | `render-template.spec.ts:83-112` |
| BR-CONT-006 | Usar template exige `{link}` | contraditória | P2 | Prévia e `run-once` recusam com 400; spec `validar-templates-de-conteudo` pede só aviso na prévia | `content-templates.service.ts:81-92`; `campaigns.service.ts:189-193` | `content-templates.service.spec.ts:161-184` |
| BR-CONT-007 | Limite de caracteres por canal | implementada | P2 | X 280; Telegram, WhatsApp, Discord, VK, SAAS_FEED 4096; Instagram, TikTok Shop, Postiz 2200; LINE 5000; WeChat, Weibo, Notion 2000. **Telegram com foto: 1024** (legenda de `sendPhoto`; a API recusa acima disso com HTTP 400). Valem no envio e na prévia, pela mesma função (BR-PUB-011): acima do limite só o corpo é encurtado, com reticências, e link, aviso e assinatura ficam inteiros. O limite considera a imagem que vai no post (`hasImage`). Se nem link, aviso e assinatura cabem, o alvo falha no envio e o composer devolve 400 `TEXT_TOO_LONG` (rascunho só avisa) | `channel-char-limits.ts:18-58`; `content/publication-message.service.ts`; `content/utils/publication-message.ts`; `automation/sales-posts.service.ts` (`dispatch`) | `channel-char-limits.spec.ts:8-43`; `utils/publication-message.spec.ts`; `composer.service.spec.ts`; `sales-posts.service.spec.ts`; `telegram.publisher.spec.ts:73-120` |
| BR-CONT-008 | Assinatura por canal | parcial | P2 | Exatamente um alvo (conexão ou plataforma); conexão própria (404 se alheia); mais específica vence. Marca por canal: `brandName` (≤ 60, sem quebra de linha), `brandLink` (só `https`, ≤ 200, sem espaço nem `usuário:senha@`) e rodapé `body` (≤ 300); nome e rodapé recusam caractere de controle (rodapé aceita `\n`) e marcação de formatação (`*_~` `` ` `` `<>[]`); rodapé sem `{link}`/`{preco}`/`{preco_original}`/`{desconto}`. 400 em português; a mesma validação roda de novo no envio (`resolveForTarget` falha fechado, nada sai sem a marca nem com ela inválida). O bloco é nome, link da marca e rodapé, nesta ordem; o `brandLink` nunca substitui o link/aviso de afiliado. **Aplicada na prévia e no envio** (depois do aviso de afiliado, BR-PUB-011); variáveis desconhecidas passam literais | `channel-signature.service.ts:15-114`; `dto/exactly-one-channel-target.decorator.ts:30-58`; `prisma/schema.prisma:540-554` | `channel-signature.service.spec.ts:42-168` |
| BR-CONT-009 | Limite de templates e assinaturas por plano | parcial | P3 | `maxContentTemplates`/`maxChannelSignatures` (nulo = ilimitado) existem, mas o seed não define: ilimitado em todos os planos | `plan-access.service.ts:205-257`; `prisma/seed.ts:12-21` | `plan-access.service.spec.ts:208-284` |
| BR-CONT-010 | Prévia | implementada | P2 | `POST /content/preview` devolve o texto final com a marca do canal (mesmo `PublicationMessageService` do envio); template, conexão e link escopados por `userId`; sem link usa produto de exemplo (99,90/149,90); avisa limite, não corta | `content-preview.service.ts:57-155` | `content-preview.service.spec.ts:35-166` |
| BR-CONT-011 | Presets e migração de sintaxe | implementada | P3 | 11 presets na sintaxe nova, um ou mais por estilo (relâmpago, cupom, achadinho, premium, novidade; #488), com variante curta para o X e prévia com oferta de exemplo em `GET /content-templates/presets`, com apelo emocional sem afirmação factual (BR-CONT-001); `{{productName}}` → `{nome}` etc.; `productDescription`/`couponDiscount` sem conversão (vão para relatório) | `content-template-presets.ts:25-75`; `utils/template-syntax-migration.ts:11-39` | `content-template-presets.spec.ts:38-113`; `template-syntax-migration.spec.ts:16-69` (testa presets antigos) |
| BR-CONT-012 | Histórico de gerações de IA | ausente | P3 | `GET /content/generations` da spec `adopt-reference-product-structure` não existe | — | — |

### BR-CONT-013 — Desconto só com queda observada no histórico próprio de preço

- **Tipo:** comercial (honestidade, CDC) · **Status:** implementada · **Prioridade:** P0 (#184, #679)
- **Regra:** "de/por" e percentual só quando o preço atual está pelo menos 5% abaixo da mediana (ponderada pelo tempo)
  dos últimos 30 dias, com 7 dias ou mais observados, E abaixo do preço anterior informado pela loja. O "de" é o menor
  entre a mediana e o da loja. Números ajustáveis por `PRICE_HISTORY_*` e `PRICE_DISCOUNT_MIN_MARGIN_PERCENT`.
- **Fonte do histórico:** só a API oficial (`validateProductUrl`). Página lida, catálogo e valor digitado não contam.
- **Limite conhecido:** a Shopee não informa preço anterior na consulta de produto, então não recebe selo.
- **Evidência:** `marketplace/price-history.service.ts`, `marketplace/verified-discount.ts` e os specs.

## Inconsistências

- `AFFILIATE_COUPONS.md` e a spec `affiliate-coupons` citam `{{couponCode}}`, `{{couponDiscount}}`,
  `{{couponExpires}}`; o código usa `{cupom}` e `{validade}` e não tem variável de desconto do cupom.
- Spec `validar-templates-de-conteudo`: assinatura e limite valem "na publicação"; o código só aplica na prévia.

## Riscos de negócio

1. Texto enganoso (saída da IA sem validação; "de/por" invertido, urgência sem dado e depoimento falso em preset já
   corrigidos) — BR-CONT-001.
2. Custo de IA: modelo mais caro fixo, sem cache, falhas não contadas — BR-CONT-002.

## Dúvidas para decisão humana

- Cota mensal de IA por plano (hoje FREE 10 e todo plano pago 100). FREE deve ter IA?
- Qual modelo de IA (custo × qualidade)?
- Post do Telegram com foto e texto acima de 1024 criado fora do composer: recusar na criação, enviar sem a foto ou dividir em duas mensagens?
- Valores de `maxContentTemplates` e `maxChannelSignatures` por plano.
