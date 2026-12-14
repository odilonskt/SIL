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
/**
 * Chamadas a ferramentas externas (`external: true`, ex.: busca Shopee com a credencial do usuário) por execução:
 * técnico, não comercial (BR-CHAT-009). Só constante, sem env. A chamada acima do teto recebe observação de erro e a
 * execução segue (o modelo responde com o que já tem). Sem isso, passos x chamadas por passo = 18 buscas por execução.
 */
export const CHAT_MAX_EXTERNAL_TOOL_CALLS_PER_RUN = 3;
/** Resultado de ferramenta serializado acima disso é recusado como observação de erro. */
export const CHAT_MAX_TOOL_RESULT_CHARS = 8000;
/** Mensagens anteriores enviadas ao modelo (as mais recentes). */
export const CHAT_MAX_HISTORY_MESSAGES = 20;

/**
 * Tetos técnicos por usuário (BR-CHAT-011): técnico, não comercial. Protegem custo e infra; cota por plano é BR-CHAT-008
 * (aberta). `CHAT_USER_MAX_PER_MINUTE` e `CHAT_USER_MAX_PER_DAY` (env) só podem baixá-los. Valores conservadores,
 * a confirmar pelo dono: uma execução custa até 6 chamadas ao modelo e 30 mil tokens.
 */
export const CHAT_USER_MAX_PER_MINUTE_CEILING = 6;
export const CHAT_USER_MAX_PER_DAY_CEILING = 100;
/** Tamanho máximo de página nas listagens de conversas e mensagens. */
export const CHAT_LIST_MAX_PAGE_SIZE = 50;
/** Título da conversa, tirado da primeira mensagem. */
export const CHAT_TITLE_MAX_LENGTH = 80;
/** Comentário SSE de manutenção da conexão (proxies fecham conexão parada). */
export const CHAT_SSE_PING_INTERVAL_MS = 15_000;

/**
 * Ações do chat que mudam algo (BR-CHAT-016/017/018): técnico, não comercial; a confirmar pelo dono. Cota por plano
 * segue em BR-CHAT-008 (aberta).
 */
/** Quanto tempo a ação fica aguardando a confirmação do usuário. */
export const CHAT_ACTION_TTL_MS = 30 * 60_000;
/** Ações PENDING não expiradas por usuário; a proposta acima disso é recusada. */
export const CHAT_ACTION_MAX_PENDING = 5;
/** Confirmações por usuário por dia (UTC), em contador Redis que falha fechado. */
export const CHAT_ACTION_MAX_CONFIRMS_PER_DAY = 20;
/** Desfazer só até esta folga antes do `scheduledAt` (igual ao `cancelScheduled`). */
export const CHAT_ACTION_UNDO_LEAD_MS = 60_000;
/** CONFIRMING mais velho que isso é considerado preso (processo caiu) e pode ser retomado. */
export const CHAT_ACTION_CONFIRMING_STALE_MS = 60_000;
/** Itens devolvidos pelas ferramentas de leitura de rascunhos e produtos. */
export const CHAT_LIST_TOOL_MAX_ITEMS = 10;
/** Prévia do texto de um post nas listas e no resumo da ação. */
export const CHAT_POST_PREVIEW_MAX_CHARS = 160;
