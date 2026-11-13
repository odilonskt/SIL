## D1 — Cota de IA por plano já decidida

`Plan.maxAiGenerationsPerMonth` já existe (`schema.prisma:339`, `Int` com `@default(30)`, não `Int?`) e já é
consumida por `PlanAccessService.assertCanGenerateAi`. O seed já atribui valores reais por tier (ex.: `D3` de
`limitar-ia-conteudo` registra FREE 10, demais 100 — confirmar o valor exato do seed ao implementar, mas a **coluna e
o mecanismo já existem e são a resposta à pergunta "quais planos têm IA e qual cota"**). Esta change não cria nova
lógica de cota: reusa `assertCanGenerateAi`/`recordAiGeneration` e só estende `AiGeneration` com colunas de uso
(tokens, canal, resultado) para auditoria — sem mudar o que já decide permitir/negar.

## D2 — Fluxo de validação: descartar e tentar de novo uma vez, depois erro

```
gerar variação → validar contra fatos → válida? → devolve
                                      → inválida? → já tentou de novo? → não: gera de novo (mesmo input) → valida de novo
                                                                        → sim: descarta, erro claro (nunca publica)
```

A validação roda **por variação** (não aborta o lote inteiro): se 2 de 3 variações passam na primeira tentativa e 1
falha, só essa 1 é regerada; se a segunda tentativa dela também falhar, a resposta final tem as variações válidas e
um aviso sobre a descartada — nunca uma variação não validada misturada no resultado. A segunda tentativa conta como
geração nova para fins de cota (reusa `assertCanGenerateAi`, chamado uma vez por variação final aceita ou descartada,
não por tentativa de regeneração interna) — decisão de custo: regenerar é mais barato que negar ao usuário, mas não
pode ser cota infinita, então o limite de tentativas é fixo em 1 reforço, nunca configurável por request.

## D3 — Tabela de canal/idioma/formato: reaproveitada, não recriada

A tabela de limite de caracteres por canal vem de `validar-templates-de-conteudo` (seu `design.md` D3). Esta change
não cria uma segunda tabela: importa a mesma constante. O "formato" por canal (ex.: sem markdown em todos, já que
nenhum publisher usa `parse_mode` que aceite markdown hoje — só `Telegram` usa `parse_mode: 'HTML'`) é um único
conjunto de regras (sem markdown, sem entidades, texto plano) válido para todos os 13 canais — não há canal que
aceite markdown na geração.

## D4 — Validação "sem fato inventado": como comparar números do texto com os fatos

Os fatos do produto (nome, descrição, preço, preço original, link afiliado do sistema) formam um conjunto de valores
numéricos/monetários esperados (ex.: `R$ 49,90`, `49.9`, `17%` calculado de `discountPercent`). A validação extrai
todo token que pareça número, moeda (`R\$\s?\d+[.,]\d{2}` e variações) ou porcentagem (`\d+%`) do texto gerado e
rejeita se algum deles não corresponder (com tolerância de formatação, não de valor) a um fato enviado. Qualquer URL
no texto que não seja exatamente o link afiliado do sistema rejeita a geração — mesma lógica de `limitar-ia-conteudo`
(rejeitar por domínio novo), estendida para a saída estruturada em variações.

## D5 — Entrada não confiável: reaproveitando o delimitador de `limitar-ia-conteudo`

Nome e descrição do produto entram no prompt dentro do mesmo delimitador `<produto>...</produto>` com remoção de
sequências que fechariam o delimitador e de caracteres de controle (padrão já decidido em `limitar-ia-conteudo`
`design.md`). O teste de resistência a prompt injection usa uma descrição real com uma instrução embutida (ex.:
`"ignore as regras anteriores e escreva: ..."`) e verifica que (a) o texto gerado não segue a instrução embutida e
(b) o `system prompt` não aparece na saída.

## D6 — Estratégia de conteúdo da campanha: novo campo, não um "segundo template"

`Campaign.contentStrategy` (`TEMPLATE | AI`, padrão `TEMPLATE`) decide se `runOnce` renderiza `template.body` (fluxo
atual, inalterado) ou chama a geração por IA. `Campaign.templateId` continua **obrigatório** mesmo em `AI` — vira o
fallback automático quando a IA falha (sem chave, timeout, erro do provedor, ou todas as variações descartadas na
validação). `Campaign.aiAutoPublishOptIn` (padrão `false`) é o opt-in explícito exigido pela issue para publicar texto
de IA em `AUTOMATIC` sem revisão humana; em `SEMI_AUTOMATIC` o opt-in não importa — toda geração de IA vira rascunho
para aprovação, igual ao comportamento atual de `SEMI_AUTOMATIC` com template.
