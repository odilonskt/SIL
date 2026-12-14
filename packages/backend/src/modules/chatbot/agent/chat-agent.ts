import { z } from 'zod';
import {
  GeminiError,
  type GeminiContent,
  type GeminiGenerator,
  type GeminiPart,
  type GeminiResponse,
} from '../../shared/ai/gemini.client';
import {
  CHAT_MAX_MESSAGE_LENGTH,
  chatStreamEventSchema,
  type ChatSource,
  type ChatStreamEvent,
  type ChatToolName,
} from '../contract';
import { isActTool, type ChatTool, type ChatToolRegistry, type ReadChatTool } from '../tools';
import { modelPartsSchema, type ModelPart } from './chat-model-response';
import type {
  ChatGlobalBudget,
  ChatBudgetReservation,
  ChatQuotaGuard,
  ChatRunSummary,
  ChatUsageRecorder,
  PendingActionStore,
} from './chat-ports';
import { PendingActionRefusedError } from './chat-ports';
import { estimateCostCents, type ChatRunLimits } from './chat-run-limits';
import { ChatSourceCollector } from './chat-sources';
import { CHAT_SYSTEM_PROMPT, CHAT_SYSTEM_PROMPT_VERSION } from './chat-system-prompt';
import { promisesSalesOrCommission, sanitizeChatText, wrapToolData } from './chat-text';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ChatRunInput {
  /** Da sessão autenticada, nunca do corpo da requisição nem do modelo. */
  userId: string;
  conversationId?: string;
  message: string;
  history?: readonly ChatTurn[];
  /**
   * Cancelamento (ex.: `res` fechou, #880). Aborta no próximo `await` (chamada ao modelo, espera de ferramenta,
   * backoff) e a execução termina em silêncio: sem evento `error` e sem `end`, porque ninguém mais lê o stream.
   * O núcleo não libera trava nem estorna cota: isso é do serviço, que é dono do `AbortController`.
   */
  signal?: AbortSignal;
  /**
   * Chamado uma vez ao fim (sucesso, erro ou cancelamento), antes do `end` (se houver), com os totais da execução
   * para a linha do assistente. Não recebe texto. Uma exceção aqui é engolida.
   */
  onFinish?: (summary: ChatRunSummary) => void;
}

export interface ChatAgentLogger {
  log(message: string): void;
  warn(message: string): void;
}

export interface ChatAgentDeps {
  gemini: GeminiGenerator;
  registry: ChatToolRegistry;
  pendingActions: PendingActionStore;
  usage: ChatUsageRecorder;
  quota: ChatQuotaGuard;
  /** Opcional: sem ele só vale o teto por execução. Checado antes de cada chamada ao modelo; erro nega. */
  budget?: ChatGlobalBudget;
  limits: ChatRunLimits;
  logger: ChatAgentLogger;
  /** Relógio injetável (ms) para o teto de tempo. */
  clock?: () => number;
}

interface Stop {
  code: string;
  message: string;
}

// Mensagens fixas e genéricas: nada do provedor, do handler ou de stack chega ao stream (BR-CHAT-006).
const STOPS = {
  invalidInput: { code: 'entrada_invalida', message: 'Mensagem inválida.' },
  notAllowed: { code: 'nao_autorizado', message: 'Seu plano não permite usar o chat agora.' },
  maxSteps: {
    code: 'limite_passos',
    message: 'A conversa passou do limite de passos. Tente de novo.',
  },
  timeout: { code: 'tempo_esgotado', message: 'A resposta demorou demais. Tente de novo.' },
  maxTokens: {
    code: 'limite_tokens',
    message: 'A resposta passou do limite de tamanho. Tente de novo.',
  },
  maxCost: { code: 'limite_custo', message: 'O limite de uso do chat foi atingido.' },
  globalBudget: {
    code: 'orcamento_global',
    message: 'O chat atingiu o limite de uso de hoje. Tente de novo amanhã.',
  },
  providerBusy: {
    code: 'provedor_ocupado',
    message: 'O serviço está ocupado. Tente de novo em instantes.',
  },
  provider: { code: 'provedor_indisponivel', message: 'O serviço está indisponível no momento.' },
  blocked: { code: 'resposta_bloqueada', message: 'Não foi possível responder a esta mensagem.' },
  invalidResponse: {
    code: 'resposta_invalida',
    message: 'Não foi possível gerar uma resposta válida.',
  },
  incomplete: {
    code: 'resposta_incompleta',
    message: 'A resposta ficou incompleta. Tente de novo.',
  },
  tooLong: { code: 'resposta_longa', message: 'A resposta ficou longa demais. Tente de novo.' },
  refused: { code: 'resposta_recusada', message: 'Não foi possível gerar uma resposta segura.' },
  internal: { code: 'erro_interno', message: 'Algo deu errado. Tente de novo.' },
} as const satisfies Record<string, Stop>;

const TOOL_ERRORS = {
  unknown: { code: 'ferramenta_desconhecida', message: 'Ferramenta inexistente.' },
  invalidParams: { code: 'parametros_invalidos', message: 'Parâmetros inválidos' },
  failed: {
    code: 'falha_ferramenta',
    message: 'A ferramenta falhou. Siga sem ela ou tente de novo.',
  },
  invalidOutput: {
    code: 'saida_invalida',
    message: 'A ferramenta devolveu um resultado inválido.',
  },
  tooLarge: { code: 'resultado_grande', message: 'O resultado da ferramenta é grande demais.' },
  tooMany: { code: 'limite_chamadas', message: 'Chamadas de ferramenta demais neste passo.' },
  tooManyExternal: {
    code: 'limite_buscas',
    message: 'Limite de buscas externas desta resposta atingido. Responda com o que já tem.',
  },
  timeout: { code: 'tempo_esgotado', message: 'A ferramenta demorou demais.' },
  refusedAction: { code: 'acao_recusada', message: 'Não foi possível propor a ação' },
} as const satisfies Record<string, Stop>;

/** Observação de erro devolvida ao modelo: código e mensagem fixos, nunca stack nem mensagem interna. */
function toolError(stop: Stop, detail?: string): { error: Stop } {
  return {
    error: { code: stop.code, message: detail ? `${stop.message}: ${detail}` : stop.message },
  };
}

/** Motivo da validação Zod: caminho e mensagem do schema, sem ecoar os valores enviados. */
function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join('.') || 'params'}: ${issue.message}`)
    .join('; ')
    .slice(0, 300);
}

type ToolResult = { ok: true; value: unknown; sources?: ChatSource[] } | { ok: false; stop: Stop };

class ToolTimeoutError extends Error {}
class ToolAbortError extends Error {}

/** Espera `promise` até `ms` ou até o cancelamento (o que vier primeiro); o handler não recebe o sinal. */
async function withDeadline<T>(promise: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  let onAbort: (() => void) | undefined;
  const guard = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ToolTimeoutError()), ms);
    timer.unref?.();
    if (!signal) return;
    if (signal.aborted) return reject(new ToolAbortError());
    onAbort = () => reject(new ToolAbortError());
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([promise, guard]);
  } finally {
    clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  }
}

/** Totais acumulados da execução (viram o `ChatRunSummary`). */
interface RunState {
  steps: number;
  attempts: number;
  inputTokens: number;
  outputTokens: number;
  costCents: number;
  aborted: boolean;
  errorCode?: string;
}

const END_EVENT: ChatStreamEvent = { type: 'end' };
const textInput = z.string().trim().min(1).max(CHAT_MAX_MESSAGE_LENGTH);

/** Estimativa conservadora de tokens de entrada (~3 caracteres por token; `thoughtSignature` fica de fora). */
function estimateInputTokens(
  system: string,
  contents: GeminiContent[],
  declarations: unknown[],
): number {
  const chars = JSON.stringify([system, contents, declarations], (key, value: unknown) =>
    key === 'thoughtSignature' ? undefined : value,
  ).length;
  return Math.ceil(chars / 3);
}

/**
 * Loop do agente: modelo -> tool call -> execução validada -> observação -> modelo (BR-CHAT-002 a 004, 006, 009).
 *
 * Falha fechada: qualquer teto, bloqueio, resposta inválida ou erro vira um evento `error` e o `end` vem sempre por último.
 * O modelo nunca recebe tool, userId, e-mail ou segredo; recebe só as declarações do registry.
 * O núcleo não conhece Prisma: o que toca dado do usuário é a ferramenta, com `where: { userId }`.
 */
export class ChatAgent {
  private readonly clock: () => number;

  constructor(private readonly deps: ChatAgentDeps) {
    this.clock = deps.clock ?? Date.now;
  }

  /** Emite eventos validados pelo contrato; `end` é sempre o último, inclusive em erro. */
  async *run(input: ChatRunInput): AsyncGenerator<ChatStreamEvent> {
    const state: RunState = {
      steps: 0,
      attempts: 0,
      inputTokens: 0,
      outputTokens: 0,
      costCents: 0,
      aborted: false,
    };
    try {
      for await (const event of this.execute(input, state)) {
        if (event.type === 'error') state.errorCode = event.code;
        yield chatStreamEventSchema.parse(event);
      }
    } catch (err) {
      if (input.signal?.aborted) {
        state.aborted = true;
      } else {
        this.deps.logger.warn(
          `chat_run_failed promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} reason=${err instanceof Error ? err.name : typeof err}`,
        );
        state.errorCode = STOPS.internal.code;
        yield { type: 'error', ...STOPS.internal };
      }
    }
    this.finish(input, state);
    // Cancelado: ninguém lê o stream; nada mais é emitido (o serviço não escreve no `res`).
    if (!state.aborted) yield END_EVENT;
  }

  private finish(input: ChatRunInput, state: RunState): void {
    const summary: ChatRunSummary = {
      outcome: state.aborted ? 'aborted' : state.errorCode ? 'error' : 'completed',
      ...(state.errorCode && !state.aborted ? { errorCode: state.errorCode } : {}),
      steps: state.steps,
      attempts: state.attempts,
      inputTokens: state.inputTokens,
      outputTokens: state.outputTokens,
      estimatedCostCents: state.costCents,
    };
    if (summary.outcome === 'aborted') {
      this.deps.logger.log(
        `chat_run_aborted promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} steps=${state.steps}`,
      );
    }
    try {
      input.onFinish?.(summary);
    } catch (err) {
      this.deps.logger.warn(
        `chat_on_finish_failed promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} reason=${err instanceof Error ? err.name : typeof err}`,
      );
    }
  }

  private stop(stop: Stop): ChatStreamEvent {
    this.deps.logger.log(
      `chat_run_stop promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} code=${stop.code}`,
    );
    return { type: 'error', code: stop.code, message: stop.message };
  }

  private async *execute(input: ChatRunInput, state: RunState): AsyncGenerator<ChatStreamEvent> {
    const { limits, registry, gemini } = this.deps;
    const startedAt = this.clock();
    this.deps.logger.log(
      `chat_run_start promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} tools=${registry.size}`,
    );

    // Cancelamento: marca e termina em silêncio (sem `error`).
    const cancelled = (): boolean => {
      if (input.signal?.aborted) state.aborted = true;
      return state.aborted;
    };
    if (cancelled()) return;

    const message = textInput.safeParse(input.message);
    if (!message.success || !input.userId) return yield this.stop(STOPS.invalidInput);

    const timeLeft = () => limits.runTimeoutMs - (this.clock() - startedAt);
    // Toda espera por dependência (cota, orçamento, uso) respeita o prazo restante e o cancelamento.
    const within = <T>(promise: Promise<T>) =>
      withDeadline(promise, Math.max(1, timeLeft()), input.signal);

    // Cota antes de qualquer chamada ao modelo (BR-CHAT-008 aberta: o padrão só exige conta ativa e assinatura).
    try {
      await within(Promise.resolve(this.deps.quota.assertCanChat(input.userId)));
    } catch (err) {
      this.deps.logger.warn(
        `chat_quota_refused promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} reason=${err instanceof Error ? err.name : typeof err}`,
      );
      if (cancelled()) return;
      return yield this.stop(err instanceof ToolTimeoutError ? STOPS.timeout : STOPS.notAllowed);
    }
    if (cancelled()) return;

    const contents = this.buildContents(input, message.data);
    const declarations = registry.declarations();
    let stepsUsed = 0;
    let step = 0;
    let tokensUsed = 0;
    let costUsed = 0;
    // Chamadas externas despachadas nesta execução (vale entre passos; BR-CHAT-009).
    const externalCalls = { used: 0 };
    let answerChars = 0;
    // Fontes vêm só das ferramentas executadas nesta execução, nunca do texto do modelo (BR-CHAT-015).
    const collector = new ChatSourceCollector();

    for (;;) {
      if (cancelled()) return;
      if (timeLeft() <= 0) return yield this.stop(STOPS.timeout);
      if (stepsUsed >= limits.maxSteps) return yield this.stop(STOPS.maxSteps);

      // O teto vale antes da chamada: entrada estimada + saída máxima do passo.
      const projected = {
        inputTokens: estimateInputTokens(CHAT_SYSTEM_PROMPT, contents, declarations),
        outputTokens: limits.maxOutputTokensPerCall,
      };
      if (tokensUsed + projected.inputTokens + projected.outputTokens > limits.maxRunTokens) {
        return yield this.stop(STOPS.maxTokens);
      }
      if (
        limits.costCeilingCents !== undefined &&
        costUsed + estimateCostCents(projected) > limits.costCeilingCents
      ) {
        return yield this.stop(STOPS.maxCost);
      }
      // Orçamento global do dia (opcional): reserva atômica do custo projetado antes de despachar; a porta lança
      // quando estouraria ou não pôde ser lida: nega. O custo real acerta a reserva depois da chamada.
      let reservation: ChatBudgetReservation | undefined;
      if (this.deps.budget) {
        try {
          reservation = await within(
            Promise.resolve(this.deps.budget.reserve(estimateCostCents(projected))),
          );
        } catch (err) {
          if (cancelled()) return;
          this.deps.logger.warn(
            `chat_budget_refused promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} reason=${err instanceof Error ? err.name : typeof err}`,
          );
          return yield this.stop(
            err instanceof ToolTimeoutError ? STOPS.timeout : STOPS.globalBudget,
          );
        }
        if (cancelled()) {
          await this.settleSpend(reservation, 0, within);
          return;
        }
      }
      // As esperas acima podem ter consumido o prazo: sem tempo, nada é despachado.
      if (timeLeft() <= 0) {
        await this.settleSpend(reservation, 0, within);
        return yield this.stop(STOPS.timeout);
      }

      // A tentativa conta ao despachar, não ao responder: cancelar ou o provedor falhar no meio da chamada
      // não pode zerar o resumo, senão o serviço estorna a cota e dá para repetir sem acumular (BR-CHAT-011).
      state.attempts = Math.max(state.attempts, stepsUsed + 1);
      let response: GeminiResponse;
      try {
        response = await gemini.generate({
          systemInstruction: CHAT_SYSTEM_PROMPT,
          contents,
          functionDeclarations: declarations,
          maxOutputTokens: limits.maxOutputTokensPerCall,
          timeoutMs: Math.max(1, Math.min(limits.callTimeoutMs, timeLeft())),
          // Todas as tentativas juntas (com backoff) cabem no que resta da execução (BR-CHAT-009).
          totalTimeoutMs: Math.max(1, timeLeft()),
          // Só o chat liga a retentativa, e só se sobrar passo para ela (conta no teto de passos).
          retry: stepsUsed + 1 < limits.maxSteps,
          signal: input.signal,
        });
      } catch (err) {
        // Sem resposta o provedor ainda pode ter processado (e cobrado): conta o teto do passo no orçamento global.
        // Sem chave configurada nada foi despachado: desfaz a contagem e não soma custo (estorna a cota).
        if (err instanceof GeminiError && err.kind === 'no_api_key') {
          state.attempts = stepsUsed;
          await this.settleSpend(reservation, 0, within);
        } else {
          await this.settleSpend(reservation, estimateCostCents(projected), within);
        }
        // Cancelamento não é falha do provedor: sem log de erro, sem `error` (e o cliente já não retenta).
        if (cancelled() || (err instanceof GeminiError && err.kind === 'aborted')) {
          state.aborted = true;
          return;
        }
        const known = err instanceof GeminiError;
        this.deps.logger.warn(
          `chat_provider_failed promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} kind=${known ? err.kind : 'unknown'} status=${known ? (err.status ?? '-') : '-'}`,
        );
        return yield this.stop(known && err.status === 429 ? STOPS.providerBusy : STOPS.provider);
      }

      step += 1;
      stepsUsed += response.attempts;
      const inputTokens = response.usage.inputTokens + response.usage.toolUseTokens;
      const outputTokens = response.usage.outputTokens;
      const stepCost = estimateCostCents({ inputTokens, outputTokens });
      tokensUsed += inputTokens + outputTokens;
      costUsed += stepCost;
      state.steps = step;
      state.attempts = stepsUsed;
      state.inputTokens += inputTokens;
      state.outputTokens += outputTokens;
      state.costCents += stepCost;

      // A resposta do modelo é revalidada antes de qualquer uso; inválida = falha fechada.
      const parsed = modelPartsSchema.safeParse(response.parts);
      const parts = parsed.success ? parsed.data : [];
      const calls = parts.filter((p) => p.functionCall !== undefined);
      await this.recordUsage(within, input, {
        step,
        attempts: response.attempts,
        inputTokens,
        outputTokens,
        toolUseTokens: response.usage.toolUseTokens,
        estimatedCostCents: stepCost,
        toolCostWeight: calls.reduce(
          (sum, p) => sum + (this.deps.registry.get(p.functionCall!.name)?.costWeight ?? 0),
          0,
        ),
      });

      await this.settleSpend(reservation, stepCost, within);
      // O custo do passo já foi contado e gravado; cancelado ou sem prazo, a resposta não é usada.
      if (cancelled()) return;
      if (timeLeft() <= 0) return yield this.stop(STOPS.timeout);

      if (response.blockReason) return yield this.stop(STOPS.blocked);
      if (!parsed.success) return yield this.stop(STOPS.invalidResponse);
      // Só STOP é resposta inteira: MAX_TOKENS, SAFETY, RECITATION, MALFORMED_FUNCTION_CALL etc. nunca publicam.
      if (response.finishReason !== 'STOP') return yield this.stop(STOPS.incomplete);
      if (tokensUsed > limits.maxRunTokens) return yield this.stop(STOPS.maxTokens);
      if (limits.costCeilingCents !== undefined && costUsed > limits.costCeilingCents) {
        return yield this.stop(STOPS.maxCost);
      }

      const text = parts
        .filter((p) => p.thought !== true && typeof p.text === 'string')
        .map((p) => p.text as string)
        .join('')
        .trim();
      if (!text && calls.length === 0) return yield this.stop(STOPS.invalidResponse);
      answerChars += text.length;
      if (answerChars > CHAT_MAX_MESSAGE_LENGTH) return yield this.stop(STOPS.tooLong);
      if (text && promisesSalesOrCommission(text)) return yield this.stop(STOPS.refused);
      if (text) yield { type: 'text', delta: text };

      if (calls.length === 0) {
        const sources = collector.list();
        if (sources.length > 0) yield { type: 'sources', sources };
        this.deps.logger.log(
          `chat_run_done promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} steps=${step} attempts=${stepsUsed} tokens=${tokensUsed}`,
        );
        return;
      }

      // Sem passo ou tempo para devolver a observação ao modelo, nem executa a ferramenta.
      if (stepsUsed >= limits.maxSteps) return yield this.stop(STOPS.maxSteps);
      if (timeLeft() <= 0) return yield this.stop(STOPS.timeout);

      // Parts do modelo voltam verbatim (thoughtSignature é obrigatório em function calling).
      contents.push({ role: 'model', parts: response.parts });

      const observations: GeminiPart[] = [];
      for (let i = 0; i < calls.length; i++) {
        if (cancelled()) return;
        const call = calls[i].functionCall!;
        const outcome = yield* this.runToolCall(
          input.userId,
          call,
          i,
          timeLeft,
          collector,
          externalCalls,
          input.signal,
          input.conversationId,
        );
        if (cancelled()) return;
        observations.push({
          functionResponse: {
            ...(call.id ? { id: call.id } : {}),
            name: call.name,
            response: outcome,
          },
        });
      }
      contents.push({ role: 'user', parts: observations });
    }
  }

  private buildContents(input: ChatRunInput, message: string): GeminiContent[] {
    const history = (input.history ?? [])
      .slice(-this.deps.limits.maxHistoryMessages)
      .map((turn) => ({ role: turn.role, text: sanitizeChatText(turn.text) }))
      .filter((turn) => turn.text.length > 0);
    return [
      ...history.map((turn): GeminiContent => ({
        role: turn.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: turn.text }],
      })),
      { role: 'user', parts: [{ text: sanitizeChatText(message) }] },
    ];
  }

  /** Executa uma chamada e devolve a observação (já delimitada como dado). Nunca lança. */
  private async *runToolCall(
    userId: string,
    call: NonNullable<ModelPart['functionCall']>,
    index: number,
    timeLeft: () => number,
    collector: ChatSourceCollector,
    externalCalls: { used: number },
    signal?: AbortSignal,
    conversationId?: string,
  ): AsyncGenerator<ChatStreamEvent, Record<string, unknown>> {
    const { limits, registry } = this.deps;
    const observe = (value: unknown) => ({ output: wrapToolData(value) });
    const fail = (stop: Stop, detail?: string) => ({
      error: wrapToolData(toolError(stop, detail)),
    });

    const tool = registry.get(call.name);
    if (!tool) return fail(TOOL_ERRORS.unknown);
    if (index >= limits.maxToolCallsPerStep) return fail(TOOL_ERRORS.tooMany);

    // `.strict()` recusa userId e qualquer chave fora do schema: o handler nunca roda com params do modelo inválidos.
    const params = tool.params.safeParse(call.args ?? {});
    if (!params.success) {
      return fail(TOOL_ERRORS.invalidParams, describeIssues(params.error));
    }

    // Teto técnico de chamadas externas por execução: recusa sem chamar o serviço; o modelo responde com o que tem.
    if (tool.external === true) {
      if (externalCalls.used >= limits.maxExternalToolCallsPerRun) {
        return fail(TOOL_ERRORS.tooManyExternal);
      }
      externalCalls.used += 1;
    }

    yield { type: 'tool', name: tool.name, status: 'started' };
    try {
      const result: ToolResult = isActTool(tool)
        ? yield* this.proposeAction(userId, tool, params.data, timeLeft, signal, conversationId)
        : await this.executeRead(userId, tool, params.data, timeLeft, signal);
      yield { type: 'tool', name: tool.name, status: 'done' };
      if ('stop' in result) return fail(result.stop);
      if (result.sources) collector.add(result.sources);
      return observe(result.value);
    } catch (err) {
      // Cancelado durante a ferramenta: sem log de falha nem evento; o loop vê o sinal e termina.
      if (err instanceof ToolAbortError) return fail(TOOL_ERRORS.failed);
      // Recusa prevista da proposta (BR-CHAT-016): o modelo recebe o motivo pt-BR seguro e explica ao usuário.
      if (err instanceof PendingActionRefusedError) {
        yield { type: 'tool', name: tool.name, status: 'done' };
        return fail(TOOL_ERRORS.refusedAction, err.message);
      }
      this.deps.logger.warn(
        `chat_tool_failed promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} tool=${tool.name} reason=${err instanceof Error ? err.name : typeof err}`,
      );
      yield { type: 'tool', name: tool.name, status: 'done' };
      return fail(err instanceof ToolTimeoutError ? TOOL_ERRORS.timeout : TOOL_ERRORS.failed);
    }
  }

  private async executeRead(
    userId: string,
    tool: ReadChatTool,
    params: Record<string, unknown>,
    timeLeft: () => number,
    signal?: AbortSignal,
  ): Promise<ToolResult> {
    // userId entra só aqui, do servidor.
    const raw = await withDeadline(
      Promise.resolve(tool.execute({ userId }, params)),
      Math.max(1, timeLeft()),
      signal,
    );
    const output = tool.output.safeParse(raw);
    if (!output.success) {
      this.deps.logger.warn(
        `chat_tool_invalid_output promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} tool=${tool.name}`,
      );
      return { ok: false, stop: TOOL_ERRORS.invalidOutput };
    }
    // Só o que o schema de output declara segue adiante (chaves extras, como userId ou e-mail, são descartadas).
    const size = (JSON.stringify(output.data) ?? '').length;
    if (size > this.deps.limits.maxToolResultChars)
      return { ok: false, stop: TOOL_ERRORS.tooLarge };
    return { ok: true, value: output.data, sources: this.toolSources(tool, output.data, raw) };
  }

  /** Fontes declaradas pela ferramenta (servidor, nunca o modelo). Falha aqui só é logada: a resposta segue sem fonte. */
  private toolSources(tool: ReadChatTool, output: unknown, raw: unknown): ChatSource[] {
    if (!tool.toSources) return [];
    try {
      return tool.toSources(output, raw);
    } catch (err) {
      this.deps.logger.warn(
        `chat_tool_sources_failed promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} tool=${tool.name} reason=${err instanceof Error ? err.name : typeof err}`,
      );
      return [];
    }
  }

  /** `act` só cria a ação pendente com o userId da sessão; o efeito real é da confirmação do usuário (#886). */
  private async *proposeAction(
    userId: string,
    tool: ChatTool,
    params: Record<string, unknown>,
    timeLeft: () => number,
    signal?: AbortSignal,
    conversationId?: string,
  ): AsyncGenerator<ChatStreamEvent, ToolResult> {
    // Mesmo prazo da leitura: um repositório que trava não prende a execução além do tempo total.
    const actionId = await withDeadline(
      Promise.resolve(
        this.deps.pendingActions.create(userId, tool.name as ChatToolName, params, {
          conversationId,
        }),
      ),
      Math.max(1, timeLeft()),
      signal,
    );
    if (!z.uuid().safeParse(actionId).success) return { ok: false, stop: TOOL_ERRORS.failed };
    yield { type: 'proposed_action', actionId, tool: tool.name, params };
    return { ok: true, value: { status: 'aguardando_confirmacao', actionId } };
  }

  /** Acerta a reserva do passo com o custo real. Falha ou prazo aqui só é logado: o custo já foi feito. */
  private async settleSpend(
    reservation: ChatBudgetReservation | undefined,
    cents: number,
    within: <T>(promise: Promise<T>) => Promise<T>,
  ): Promise<void> {
    if (!reservation) return;
    try {
      // Se a espera estourar, a escrita segue em segundo plano: a contabilidade não se perde.
      await within(Promise.resolve(reservation.settle(cents)));
    } catch (err) {
      this.deps.logger.warn(
        `chat_budget_spend_failed promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} reason=${err instanceof Error ? err.name : typeof err}`,
      );
    }
  }

  private async recordUsage(
    within: <T>(promise: Promise<T>) => Promise<T>,
    input: ChatRunInput,
    usage: Omit<
      Parameters<ChatUsageRecorder['record']>[0],
      'userId' | 'conversationId' | 'promptVersion'
    >,
  ): Promise<void> {
    try {
      await within(
        Promise.resolve(
          this.deps.usage.record({
            userId: input.userId,
            conversationId: input.conversationId,
            promptVersion: CHAT_SYSTEM_PROMPT_VERSION,
            ...usage,
          }),
        ),
      );
    } catch (err) {
      this.deps.logger.warn(
        `chat_usage_record_failed promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} reason=${err instanceof Error ? err.name : typeof err}`,
      );
    }
  }
}
