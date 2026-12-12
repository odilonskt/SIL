/** Limite técnico de tamanho da mensagem (BR-CHAT-001). Limite por plano: BR-CHAT-008 (aberta). */
export const CHAT_MAX_MESSAGE_LENGTH = 2000;

/**
 * Tetos técnicos do agente por execução (BR-CHAT-009): proteção de custo e de infra, não regra comercial.
 * São máximos rígidos: `CHAT_MAX_STEPS` e `CHAT_RUN_TIMEOUT_MS` (env) só podem baixá-los. Cota por plano: BR-CHAT-008.
 */
/** Chamadas HTTP ao modelo por execução; a retentativa do cliente conta aqui. */
export const CHAT_MAX_STEPS_CEILING = 6;
/** Tempo total de uma execução, do início ao último evento. */
export const CHAT_RUN_TIMEOUT_MS_CEILING = 60_000;
/** Entrada + saída + thinking + uso de ferramenta somados na execução. */
export const CHAT_MAX_RUN_TOKENS = 30_000;
/** `maxOutputTokens` de cada chamada (inclui thinking). */
export const CHAT_MAX_OUTPUT_TOKENS_PER_CALL = 1024;
/** Chamadas de ferramenta atendidas por passo; as demais recebem observação de erro. */
export const CHAT_MAX_TOOL_CALLS_PER_STEP = 3;
/** Resultado de ferramenta serializado acima disso é recusado como observação de erro. */
export const CHAT_MAX_TOOL_RESULT_CHARS = 8000;
/** Mensagens anteriores enviadas ao modelo (as mais recentes). */
export const CHAT_MAX_HISTORY_MESSAGES = 20;
