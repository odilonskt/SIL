import { z } from 'zod';
import type {
  GeminiGenerator,
  GeminiPart,
  GeminiRequest,
  GeminiResponse,
} from '../../../shared/ai/gemini.client';
import { CHAT_TOOLS, type ChatStreamEvent } from '../../contract';
import type { ActChatTool, ReadChatTool } from '../../tools';
import { ChatToolRegistry } from '../../tools';
import { ChatAgent, type ChatAgentDeps } from '../chat-agent';
import {
  ChatGlobalBudget,
  type ChatBudgetReservation,
  ChatQuotaGuard,
  ChatUsageRecorder,
  type ChatUsageRecord,
} from '../chat-ports';
import type { ChatRunLimits } from '../chat-run-limits';
import { InMemoryPendingActionStore } from './in-memory-pending-action.test-utils';

export const USER_ID = '11111111-1111-4111-8111-111111111111';
export const PRODUCT_ID = '22222222-2222-4222-8222-222222222222';

export type ScriptedReply = Partial<GeminiResponse> | Error;

/** Cliente Gemini falso: devolve as respostas na ordem e guarda o que recebeu. Nunca chama a rede. */
export class FakeGemini implements GeminiGenerator {
  readonly requests: GeminiRequest[] = [];
  private readonly queue: ScriptedReply[];

  constructor(...replies: ScriptedReply[]) {
    this.queue = [...replies];
  }

  async generate(req: Omit<GeminiRequest, 'apiKey' | 'model'>): Promise<GeminiResponse> {
    // Copia profunda: o loop muta o mesmo array de `contents` entre os passos.
    this.requests.push(JSON.parse(JSON.stringify({ ...req, apiKey: '', model: 'fake' })));
    const next = this.queue.shift();
    if (!next) throw new Error('FakeGemini sem resposta programada');
    if (next instanceof Error) throw next;
    return {
      parts: [],
      finishReason: 'STOP',
      usage: { inputTokens: 100, outputTokens: 20, toolUseTokens: 0 },
      attempts: 1,
      ...next,
    };
  }
}

export const textReply = (text: string, extra: Partial<GeminiResponse> = {}): ScriptedReply => ({
  parts: [{ text }],
  ...extra,
});

export const callReply = (
  name: string,
  args: Record<string, unknown>,
  extra: Partial<GeminiResponse> = {},
  part: Partial<GeminiPart> = {},
): ScriptedReply => ({
  parts: [{ functionCall: { id: `call-${name}`, name, args }, ...part }],
  ...extra,
});

export const searchOutput = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string() })),
});

/** Ferramenta falsa de leitura, com o schema do contrato (`pesquisar_produto`). */
export function fakeReadTool(execute?: ReadChatTool['execute']): ReadChatTool & {
  execute: jest.Mock;
} {
  return {
    name: 'pesquisar_produto',
    description: 'Pesquisa produtos do usuário.',
    effect: 'read',
    costWeight: 1,
    params: CHAT_TOOLS.pesquisar_produto.params,
    output: searchOutput,
    execute: jest.fn(execute ?? (async () => ({ items: [{ id: 'p1', name: 'Fone' }] }))),
  };
}

export function fakeProposeTool(): ReadChatTool & { execute: jest.Mock } {
  return {
    name: 'gerar_anuncio',
    description: 'Gera um anúncio para um produto.',
    effect: 'propose',
    costWeight: 3,
    params: CHAT_TOOLS.gerar_anuncio.params,
    output: z.object({ draft: z.string() }),
    execute: jest.fn(async () => ({ draft: 'Rascunho' })),
  };
}

/** Ferramenta `act` falsa; `effect` é um espião que prova que o efeito real nunca roda no núcleo. */
export function fakeActTool(): ActChatTool & { realEffect: jest.Mock } {
  return {
    name: 'agendar_post',
    description: 'Propõe o agendamento de um post.',
    effect: 'act',
    costWeight: 2,
    params: CHAT_TOOLS.agendar_post.params,
    realEffect: jest.fn(),
  };
}

export const TEST_LIMITS: ChatRunLimits = {
  maxSteps: 4,
  runTimeoutMs: 30_000,
  maxRunTokens: 30_000,
  maxOutputTokensPerCall: 1024,
  maxToolCallsPerStep: 3,
  maxExternalToolCallsPerRun: 3,
  maxToolResultChars: 2000,
  maxHistoryMessages: 20,
  callTimeoutMs: 20_000,
};

export class RecordingUsage extends ChatUsageRecorder {
  readonly records: ChatUsageRecord[] = [];
  async record(usage: ChatUsageRecord): Promise<void> {
    this.records.push(usage);
  }
}

export class AllowAllQuota extends ChatQuotaGuard {
  readonly calls: string[] = [];
  constructor(private readonly refuse?: Error) {
    super();
  }
  async assertCanChat(userId: string): Promise<void> {
    this.calls.push(userId);
    if (this.refuse) throw this.refuse;
  }
}

/** Orçamento global falso: `remainingCents` acaba quando o gasto somado o alcança; `failRead` simula Redis fora. */
export class FakeBudget extends ChatGlobalBudget {
  readonly spent: number[] = [];
  constructor(
    private readonly remainingCents = Infinity,
    private readonly failRead = false,
    private readonly failWrite = false,
  ) {
    super();
  }
  async assertAvailable(): Promise<void> {
    if (this.failRead) throw new Error('redis fora');
    if (this.spent.reduce((a, b) => a + b, 0) >= this.remainingCents) {
      throw new Error('orcamento esgotado');
    }
  }
  /** Reserva atômica falsa: confere o saldo e só grava o gasto real em `settle` (0 = nada despachado). */
  async reserve(_cents: number): Promise<ChatBudgetReservation> {
    await this.assertAvailable();
    return {
      settle: async (actual: number) => {
        if (this.failWrite) throw new Error('redis fora');
        if (actual > 0) this.spent.push(actual);
      },
    };
  }
}

export function buildAgent(
  gemini: GeminiGenerator,
  tools: ConstructorParameters<typeof ChatToolRegistry>[0] = [],
  overrides: Partial<ChatAgentDeps> = {},
) {
  const logs: string[] = [];
  const usage = new RecordingUsage();
  const pending = new InMemoryPendingActionStore();
  const quota = new AllowAllQuota();
  const agent = new ChatAgent({
    gemini,
    registry: new ChatToolRegistry(tools),
    pendingActions: pending,
    usage,
    quota,
    limits: TEST_LIMITS,
    logger: { log: (m) => logs.push(m), warn: (m) => logs.push(m) },
    ...overrides,
  });
  return { agent, logs, usage, pending, quota };
}

export async function collect(
  agent: ChatAgent,
  message = 'Qual o melhor fone?',
  extra: Partial<Parameters<ChatAgent['run']>[0]> = {},
): Promise<ChatStreamEvent[]> {
  const events: ChatStreamEvent[] = [];
  for await (const event of agent.run({ userId: USER_ID, message, ...extra })) events.push(event);
  return events;
}

export const types = (events: ChatStreamEvent[]) => events.map((e) => e.type);
