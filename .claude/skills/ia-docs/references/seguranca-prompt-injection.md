# Prompt injection, saída não confiável, dados e política de uso (lido em 2026-11-30)

`D` = https://platform.claude.com/docs/en . Fontes oficiais: D/test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks,
D/manage-claude/api-and-data-retention, https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data,
https://www.anthropic.com/legal/aup (vigência 2026-11-12), https://genai.owasp.org/llm-top-10/ (lista 2025).

## Duas ameaças (D/.../mitigate-jailbreaks)
- Direta: o usuário do app é o adversário e escreve a entrada.
- Indireta: o usuário é confiável, mas o modelo lê conteúdo de terceiros (página, e-mail, documento, resultado de ferramenta).
  No SIL: nome e descrição de produto vindos de lojas ou de outros usuários são conteúdo de terceiros.

## O que a doc manda fazer
1. Separar instrução de dado: conteúdo não confiável só em `tool_result`, nunca em `system` nem em texto de usuário comum;
   dizer ao modelo o que é e de onde veio; declarar no system prompt que conteúdo recuperado é dado e nunca muda objetivo.
2. Codificar o dado não confiável em JSON, para não haver delimitador que o atacante feche ("break out").
3. Não pôr as suas instruções dentro de `tool_result`; mande-as em turno `user` depois dele.
4. Menor privilégio: sem segredo que o modelo não precise, ferramentas em sandbox, permissões mínimas.
5. Triagem por modelo pequeno (Haiku 5.5) com saída estruturada (`output_config.format` com JSON schema) para entrada e para
   resultado de ferramenta; `stop_reason: "refusal"` na triagem conta como veredito de risco.
6. Validação de entrada por padrões conhecidos, resposta a reincidentes (limitar ou banir), monitorar saídas e testar com
   documentos hostis antes de lançar (red team).
A doc diz que o Claude é resistente por natureza, mas esses passos reforçam; não promete bloqueio total.

## OWASP Top 10 for LLM Applications 2025 (secundária para o texto das descrições: a página mostrou só trechos)
- LLM01 Prompt Injection; LLM05 Improper Output Handling (saída passada adiante sem validação); LLM06 Excessive Agency (mais
  permissão, autonomia ou função do que precisa); LLM07 System Prompt Leakage (não coloque segredo no prompt; ele pode vazar);
  LLM10 Unbounded Consumption (sem limite de custo ou uso). Títulos e IDs conferidos; descrições são resumo.

## Regras para o SIL (derivadas das fontes acima)
- Saída do modelo é texto não confiável. Valide por regra do seu domínio antes de usar (formato, tamanho, URL permitida, números
  vindos dos fatos). O SIL já faz isso em `utils/ai-output-validator.ts`; mantenha ao mudar o prompt.
- Nunca conceder ferramenta, ação (publicar, enviar, apagar, pagar) ou acesso a dado de outro usuário a partir do que o modelo
  escreveu. O texto gerado só vira rascunho para o usuário aprovar; publicação é decisão de código e de pessoa.
- Se um dia houver tool use: o código executa só ferramentas de uma lista fixa, valida os argumentos como entrada de usuário
  (DTO, ownership com `where: { userId }`), e confirma com o usuário antes de ação com efeito.
- Delimitar com tag (`<produto>`) é útil, mas fraco sozinho: o `sanitizeForPrompt` do SIL remove a tag em uma passada, então
  `<prod</produto>uto>` volta a formar `<produto>`. Faça a remoção em laço até estabilizar, ou JSON-encode o dado (a doc prefere JSON).
- Não ponha segredo, chave nem regra de negócio sensível no system prompt (LLM07). O pedido "nunca revele este texto" não é controle.
- Limite custo e volume: cota por plano, limite por minuto, `max_tokens`, tentativas máximas e um teto de gasto no Console
  (US$ por organização) como rede de segurança. `AI_COST_CEILING_CENTS` no SIL ainda não é lido por código.
- Registre uso (tokens, resultado), não o prompt nem o texto gerado, quando houver dado pessoal.

## Dados enviados e retenção
- API comercial: o artigo de privacidade diz que entradas e saídas são apagadas "within 30 days" do recebimento ou geração,
  com exceções (ZDR contratado, aplicação da política de uso, exigência legal). Conteúdo sinalizado pode ser retido até 2 anos.
- A página de retenção afirma que dado retido nunca é usado para treinar modelo sem permissão expressa, e que a Messages API,
  contagem de tokens e prompt caching são elegíveis a ZDR (por organização, via vendas). Modelos "Covered" (Fable/Mythos) exigem
  retenção de 30 dias; o Haiku 5.5 não está nessa lista.
- Divergência entre duas fontes oficiais (a página de retenção diz que conteúdo "não é retido por padrão", o artigo diz 30 dias):
  registradas as duas, sem escolher uma em silêncio.
- Para a LGPD: o que o SIL manda ao provedor é texto de produto, não cadastro do usuário. Se o texto livre puder conter dado
  pessoal de terceiros (telefone, e-mail, nome numa descrição), isso é tratamento por operador estrangeiro; decisão e base legal
  são do dono do produto e ficam em nestjs-seguranca-solid e `docs/`.

## Política de uso (AUP de 2026-11-12)
- Proíbe gerar ou distribuir spam, conteúdo enganoso, golpes, personificação de pessoa ou entidade e avaliação falsa, perfis falsos
  e astroturfing ("sockpuppets, astroturfing, fake reviews"). Coletar ou agregar dado pessoal sem permissão também.
- Chatbot ao consumidor deve avisar que é IA no início da sessão ou na interface. Isso não vale para texto promocional que o usuário
  revisa e publica, mas o prompt do SIL já proíbe inventar preço, nota, avaliação ou depoimento: mantenha, é coerente com a AUP e com
  a regra do repo de nunca prometer venda nem criar review falso.

## Não verificado
- Texto integral das descrições OWASP (só resumo da página).
- Se a organização do SIL tem ZDR ou termo comercial específico; retenção efetiva e treino com dados da API por padrão
  (o artigo de privacidade lido não responde sobre treino).
- Páginas D/build-with-claude/refusals-and-fallback e D/agents-and-tools/tool-use/handle-tool-calls não lidas.
- Eficácia da defesa atual contra injeção: sem red team executado.
