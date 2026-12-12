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
  type ChatStreamEvent,
  type ChatToolName,
} from '../contract';
import { isActTool, type ChatTool, type ChatToolRegistry, type ReadChatTool } from '../tools';
import { modelPartsSchema, type ModelPart } from './chat-model-response';
import type { ChatQuotaGuard, ChatUsageRecorder, PendingActionStore } from './chat-ports';
import { estimateCostCents, type ChatRunLimits } from './chat-run-limits';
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
  timeout: { code: 'tempo_esgotado', message: 'A ferramenta demorou demais.' },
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

type ToolResult = { ok: true; value: unknown } | { ok: false; stop: Stop };

class ToolTimeoutError extends Error {}

async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ToolTimeoutError()), ms);
    timer.unref?.();
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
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
 * O modelo nunca recebe tool, userId, e-mail ou segredo; recebe só as declarações do registry (vazio neste PR).
 * O núcleo não conhece Prisma: o que toca dado do usuário é a ferramenta, com `where: { userId }`.
 */
export class ChatAgent {
  private readonly clock: () => number;

  constructor(private readonly deps: ChatAgentDeps) {
    this.clock = deps.clock ?? Date.now;
  }

  /** Emite eventos validados pelo contrato; `end` é sempre o último, inclusive em erro. */
  async *run(input: ChatRunInput): AsyncGenerator<ChatStreamEvent> {
    try {
      for await (const event of this.execute(input)) {
        yield chatStreamEventSchema.parse(event);
      }
    } catch (err) {
      this.deps.logger.warn(
        `chat_run_failed promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} reason=${err instanceof Error ? err.name : typeof err}`,
      );
      yield { type: 'error', ...STOPS.internal };
    }
    yield END_EVENT;
  }

  private stop(stop: Stop): ChatStreamEvent {
    this.deps.logger.log(
      `chat_run_stop promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} code=${stop.code}`,
    );
    return { type: 'error', code: stop.code, message: stop.message };
  }

  private async *execute(input: ChatRunInput): AsyncGenerator<ChatStreamEvent> {
    const { limits, registry, gemini } = this.deps;
    const startedAt = this.clock();
    this.deps.logger.log(
      `chat_run_start promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} tools=${registry.size}`,
    );

    const message = textInput.safeParse(input.message);
    if (!message.success || !input.userId) return yield this.stop(STOPS.invalidInput);

    // Cota antes de qualquer chamada ao modelo (BR-CHAT-008 aberta: o padrão só exige conta ativa e assinatura).
    try {
      await this.deps.quota.assertCanChat(input.userId);
    } catch (err) {
      this.deps.logger.warn(
        `chat_quota_refused promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} reason=${err instanceof Error ? err.name : typeof err}`,
      );
      return yield this.stop(STOPS.notAllowed);
    }

    const contents = this.buildContents(input, message.data);
    const declarations = registry.declarations();
    let stepsUsed = 0;
    let step = 0;
    let tokensUsed = 0;
    let costUsed = 0;
    let answerChars = 0;

    const timeLeft = () => limits.runTimeoutMs - (this.clock() - startedAt);

    for (;;) {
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
        });
      } catch (err) {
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

      // A resposta do modelo é revalidada antes de qualquer uso; inválida = falha fechada.
      const parsed = modelPartsSchema.safeParse(response.parts);
      const parts = parsed.success ? parsed.data : [];
      const calls = parts.filter((p) => p.functionCall !== undefined);
      await this.recordUsage(input, {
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
        const call = calls[i].functionCall!;
        const outcome = yield* this.runToolCall(input.userId, call, i, timeLeft);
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

    yield { type: 'tool', name: tool.name, status: 'started' };
    try {
      const result: ToolResult = isActTool(tool)
        ? yield* this.proposeAction(userId, tool, params.data, timeLeft)
        : await this.executeRead(userId, tool, params.data, timeLeft);
      yield { type: 'tool', name: tool.name, status: 'done' };
      return 'stop' in result ? fail(result.stop) : observe(result.value);
    } catch (err) {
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
  ): Promise<ToolResult> {
    // userId entra só aqui, do servidor.
    const raw = await withDeadline(
      Promise.resolve(tool.execute({ userId }, params)),
      Math.max(1, timeLeft()),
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
    return { ok: true, value: output.data };
  }

  /** `act` só cria a ação pendente com o userId da sessão; o efeito real é da confirmação do usuário (#886). */
  private async *proposeAction(
    userId: string,
    tool: ChatTool,
    params: Record<string, unknown>,
    timeLeft: () => number,
  ): AsyncGenerator<ChatStreamEvent, ToolResult> {
    // Mesmo prazo da leitura: um repositório que trava não prende a execução além do tempo total.
    const actionId = await withDeadline(
      Promise.resolve(this.deps.pendingActions.create(userId, tool.name as ChatToolName, params)),
      Math.max(1, timeLeft()),
    );
    if (!z.uuid().safeParse(actionId).success) return { ok: false, stop: TOOL_ERRORS.failed };
    yield { type: 'proposed_action', actionId, tool: tool.name, params };
    return { ok: true, value: { status: 'aguardando_confirmacao', actionId } };
  }

  private async recordUsage(
    input: ChatRunInput,
    usage: Omit<
      Parameters<ChatUsageRecorder['record']>[0],
      'userId' | 'conversationId' | 'promptVersion'
    >,
  ): Promise<void> {
    try {
      await this.deps.usage.record({
        userId: input.userId,
        conversationId: input.conversationId,
        promptVersion: CHAT_SYSTEM_PROMPT_VERSION,
        ...usage,
      });
    } catch (err) {
      this.deps.logger.warn(
        `chat_usage_record_failed promptVersion=${CHAT_SYSTEM_PROMPT_VERSION} reason=${err instanceof Error ? err.name : typeof err}`,
      );
    }
  }
}
