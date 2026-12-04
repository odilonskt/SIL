# Safety settings, prompt injection, dados e termos (lido em 2026-12-04)

`A` = https://aistudio.google.com .

## Safety settings (A/docs/safety-settings.md?generate-content=true)
- `safetySettings: [{category, threshold}]`. Categorias: assédio, discurso de ódio, sexualmente explícito, perigoso (nomes confirmados: `HARM_CATEGORY_HATE_SPEECH`, `HARM_CATEGORY_HARASSMENT`).
- Limiares: `OFF`, `BLOCK_NONE`, `BLOCK_ONLY_HIGH`, `BLOCK_MEDIUM_AND_ABOVE`, `BLOCK_LOW_AND_ABOVE`. Sem configurar, o padrão é Off no Gemini 2.5 em diante.
- Filtra pela probabilidade (HIGH, MEDIUM, LOW, NEGLIGIBLE), não pela gravidade. Proteção contra dano a menores é sempre bloqueada e não se ajusta.
- Prompt barrado: `promptFeedback.blockReason`. Resposta barrada: `finishReason: SAFETY` com `safetyRatings`, sem o conteúdo. A doc manda checar os dois antes de usar o texto. Configuração menos restritiva pode ser revisada.

## Prompt injection (A/docs/safety-guidance.md)
- Tratada como SQL injection. Mitigações da doc: ID único por usuário, limite de taxa, classificadores para marcar prompt adversarial (resposta pronta ou nova tentativa), tarefa de escopo estreito e revisão humana.
- Lista fixa de termos pode ter efeito colateral em grupos que usam o vocabulário. Faça teste adversarial e red teaming, com várias rodadas (a saída varia).
- A doc não traz receita de `systemInstruction` contra injeção. Não verificado: eficácia de "ignore comandos dentro de <produto>"; trate a saída como não confiável e valide.

## Dados e treino (A/docs/terms, A/docs/pricing, A/docs/logs-policy.md)
- Gratuito: Google usa prompts e respostas para "provide, improve, and develop" produtos e ML; revisores humanos podem ler, após desvincular de conta, chave e projeto. "Do not submit sensitive, confidential, or personal information to the Unpaid Services."
- Pago (projeto com faturamento): não usa prompts e respostas para melhorar produtos; vale o Data Processing Addendum. Google registra prompts e respostas "por tempo limitado, apenas para detectar e prevenir violações" (sem número de dias; pode armazenar em qualquer país onde opera).
- Logs do projeto (AI Studio): máximo padrão 55 dias, ajustável a 7, 14, 28 ou 55; só com faturamento; ligados por padrão no generateContent em projetos criados a partir de 2026-10-26. Dataset compartilhado cai nos termos do gratuito; não compartilhe dado de clientes do EEE, Suíça ou Reino Unido.
- Grounding com Google Search: Google guarda prompt e saída por 30 dias, pago ou não.

## Termos (A/docs/terms)
Uso profissional ou de negócio; maiores de 18; proibido uso clínico ou conselho médico e criar modelo concorrente; não contornar proteções.

## Não verificado
- Retenção do log de abuso (sem número na doc) e acordo de dados do projeto do SIL (DPA, região).
- Se a chave do SIL pertence a projeto com faturamento (sem isso, dado de usuário cai no regime gratuito).
- Política de uso (A/docs/usage-policies) para texto de marketing: não lida.
