import {
  CHAT_MAX_EXTERNAL_TOOL_CALLS_PER_RUN,
  CHAT_MAX_HISTORY_MESSAGES,
  CHAT_MAX_OUTPUT_TOKENS_PER_CALL,
  CHAT_MAX_RUN_TOKENS,
  CHAT_MAX_STEPS_CEILING,
  CHAT_MAX_TOOL_CALLS_PER_STEP,
  CHAT_MAX_TOOL_RESULT_CHARS,
  CHAT_RUN_TIMEOUT_MS_CEILING,
} from '../contract/chat-limits';

/** Mesmo padrão de `AI_TIMEOUT_MS` em env.schema.ts. */
const DEFAULT_CALL_TIMEOUT_MS = 20_000;

export interface ChatRunLimits {
  maxSteps: number;
  runTimeoutMs: number;
  maxRunTokens: number;
  maxOutputTokensPerCall: number;
  maxToolCallsPerStep: number;
  /** Chamadas a ferramentas `external` por execução (constante técnica, sem env). */
  maxExternalToolCallsPerRun: number;
  maxToolResultChars: number;
  maxHistoryMessages: number;
  /** Timeout de cada chamada HTTP (`AI_TIMEOUT_MS`), sempre limitado pelo tempo que resta da execução. */
  callTimeoutMs: number;
  /** `AI_COST_CEILING_CENTS`: lida uma vez no boot, comparada ao custo estimado de cada execução. Sem valor, não há teto de custo (só o de tokens). */
  costCeilingCents?: number;
}

export interface ConfigReader {
  get<T = unknown>(key: string): T | undefined;
}

/** Env só pode baixar o teto: valor inválido ou acima dele é ignorado e vale o teto (validateEnv já recusa antes). */
function lowerOnly(value: unknown, ceiling: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value < ceiling
    ? value
    : ceiling;
}

export function resolveChatRunLimits(config: ConfigReader): ChatRunLimits {
  const ceiling = config.get<unknown>('AI_COST_CEILING_CENTS');
  const timeout = config.get<unknown>('AI_TIMEOUT_MS');
  return {
    maxSteps: lowerOnly(config.get('CHAT_MAX_STEPS'), CHAT_MAX_STEPS_CEILING),
    runTimeoutMs: lowerOnly(config.get('CHAT_RUN_TIMEOUT_MS'), CHAT_RUN_TIMEOUT_MS_CEILING),
    maxRunTokens: CHAT_MAX_RUN_TOKENS,
    maxOutputTokensPerCall: CHAT_MAX_OUTPUT_TOKENS_PER_CALL,
    maxToolCallsPerStep: CHAT_MAX_TOOL_CALLS_PER_STEP,
    maxExternalToolCallsPerRun: CHAT_MAX_EXTERNAL_TOOL_CALLS_PER_RUN,
    maxToolResultChars: CHAT_MAX_TOOL_RESULT_CHARS,
    maxHistoryMessages: lowerOnly(
      config.get('CHAT_MAX_HISTORY_MESSAGES'),
      CHAT_MAX_HISTORY_MESSAGES,
    ),
    callTimeoutMs:
      typeof timeout === 'number' && timeout >= 1000 ? timeout : DEFAULT_CALL_TIMEOUT_MS,
    costCeilingCents:
      typeof ceiling === 'number' && Number.isInteger(ceiling) && ceiling >= 1
        ? ceiling
        : undefined,
  };
}

/**
 * `CHAT_GLOBAL_DAILY_COST_CENTS` (opcional): teto do custo estimado somado de todos os usuários no dia.
 * Sem valor válido devolve `undefined` (só vale o teto por execução). Quem lê é a implementação de `ChatGlobalBudget`.
 */
export function resolveGlobalDailyBudgetCents(config: ConfigReader): number | undefined {
  const value = config.get<unknown>('CHAT_GLOBAL_DAILY_COST_CENTS');
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : undefined;
}

// Preço Standard do gemini-3.5-flash-lite, US$ por milhão de tokens (https://aistudio.google.com/docs/pricing,
// via ia-docs/references/custo-limites.md, 2026-12-04). Thinking é cobrado como saída. A tabela é do flash-lite: se
// `GEMINI_CONTENT_MODEL` for outro, a estimativa pode estar errada (o teto de tokens vale de qualquer forma).
const USD_PER_MTOK_INPUT = 0.3;
const USD_PER_MTOK_OUTPUT = 2.5;
// Câmbio pessimista fixo (R$ por US$) para o teto em centavos ficar do lado seguro. Estimativa, não cotação.
const BRL_PER_USD_PESSIMISTIC = 6;

/** Estimativa em centavos de real (sem arredondar para baixo). Usada só contra `AI_COST_CEILING_CENTS`. */
export function estimateCostCents(tokens: { inputTokens: number; outputTokens: number }): number {
  const usd =
    (tokens.inputTokens * USD_PER_MTOK_INPUT + tokens.outputTokens * USD_PER_MTOK_OUTPUT) / 1e6;
  return usd * BRL_PER_USD_PESSIMISTIC * 100;
}
