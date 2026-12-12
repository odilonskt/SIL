import {
  GeminiError,
  type GeminiGenerator,
  type GeminiRequest,
} from '../../shared/ai/gemini.client';
import type { ChatStreamEvent } from '../contract';
import type { ChatRunSummary } from './chat-ports';
import { resolveGlobalDailyBudgetCents } from './chat-run-limits';
import {
  AllowAllQuota,
  buildAgent,
  callReply,
  collect,
  FakeBudget,
  fakeReadTool,
  FakeGemini,
  textReply,
  types,
  USER_ID,
} from './testing/chat-agent.test-utils';

const askTool = () => callReply('pesquisar_produto', { query: 'x' });

/** Modelo que só responde quando o sinal aborta: prova que o sinal chega ao cliente e que abortar o encerra. */
class HangingGemini implements GeminiGenerator {
  readonly signals: (AbortSignal | undefined)[] = [];
  calls = 0;
  started = new Promise<void>((resolve) => (this.resolveStarted = resolve));
  private resolveStarted!: () => void;

  generate(req: Omit<GeminiRequest, 'apiKey' | 'model'>): Promise<never> {
    this.calls += 1;
    this.signals.push(req.signal);
    this.resolveStarted();
    return new Promise((_, reject) => {
      req.signal?.addEventListener('abort', () => reject(new GeminiError('aborted', undefined, 1)));
    });
  }
}

/** Roda o agente e devolve os eventos e o resumo de `onFinish`. */
async function runWith(
  agent: ReturnType<typeof buildAgent>['agent'],
  extra: Partial<Parameters<typeof collect>[2]> = {},
) {
  const summaries: ChatRunSummary[] = [];
  const events = await collect(agent, 'Qual o melhor fone?', {
    ...extra,
    onFinish: (s) => summaries.push(s),
  });
  return { events, summaries };
}

describe('ChatAgent: cancelamento (signal)', () => {
  it('aborta no meio da chamada ao modelo: termina em silêncio, sem error nem end, e o sinal chegou ao cliente', async () => {
    const gemini = new HangingGemini();
    const controller = new AbortController();
    const { agent, logs, usage } = buildAgent(gemini);

    const running = runWith(agent, { signal: controller.signal });
    await gemini.started;
    controller.abort();
    const { events, summaries } = await running;

    expect(gemini.signals[0]).toBe(controller.signal);
    expect(events).toEqual([]);
    expect(summaries).toEqual([expect.objectContaining({ outcome: 'aborted', steps: 0 })]);
    expect(summaries[0].errorCode).toBeUndefined();
    expect(usage.records).toHaveLength(0);
    // Cancelamento não é falha do provedor: nenhuma linha de erro.
    expect(logs.some((l) => l.includes('chat_provider_failed'))).toBe(false);
    expect(logs.some((l) => l.includes('chat_run_aborted'))).toBe(true);
  });

  it('aborta no meio da chamada: o resumo conta a tentativa despachada (sem estorno) e o orçamento global é cobrado', async () => {
    const gemini = new HangingGemini();
    const controller = new AbortController();
    const budget = new FakeBudget();
    const { agent } = buildAgent(gemini, [], { budget });

    const running = runWith(agent, { signal: controller.signal });
    await gemini.started;
    controller.abort();
    const { summaries } = await running;

    expect(summaries[0]).toMatchObject({ outcome: 'aborted', steps: 0, attempts: 1 });
    expect(budget.spent.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  it.each([
    ['timeout', new GeminiError('timeout', undefined, 2)],
    ['5xx', new GeminiError('http', 503, 2)],
    ['rede', new GeminiError('network', undefined, 1)],
  ])('falha do provedor (%s) sem resposta: attempts > 0 no resumo', async (_n, error) => {
    const budget = new FakeBudget();
    const { agent } = buildAgent(new FakeGemini(error), [], { budget });
    const { events, summaries } = await runWith(agent);
    expect(types(events)).toEqual(['error', 'end']);
    expect(summaries[0]).toMatchObject({ outcome: 'error', steps: 0 });
    expect(summaries[0].attempts).toBeGreaterThan(0);
    expect(budget.spent.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  it('sem chave do modelo (nada despachado): attempts 0, sem custo no orçamento', async () => {
    const budget = new FakeBudget();
    const { agent } = buildAgent(new FakeGemini(new GeminiError('no_api_key', undefined, 0)), [], {
      budget,
    });
    const { summaries } = await runWith(agent);
    expect(summaries[0]).toMatchObject({ outcome: 'error', attempts: 0 });
    expect(budget.spent).toEqual([]);
  });

  it('falha antes de despachar (cota recusada): attempts 0', async () => {
    const gemini = new FakeGemini(textReply('nunca'));
    const { agent } = buildAgent(gemini, [], { quota: new AllowAllQuota(new Error('negado')) });
    const { summaries } = await runWith(agent);
    expect(gemini.requests).toHaveLength(0);
    expect(summaries[0]).toMatchObject({ outcome: 'error', attempts: 0 });
  });

  it('sinal já abortado: não chama quota nem modelo', async () => {
    const gemini = new FakeGemini(textReply('nunca'));
    const controller = new AbortController();
    controller.abort();
    const { agent, quota } = buildAgent(gemini);

    const { events, summaries } = await runWith(agent, { signal: controller.signal });

    expect(events).toEqual([]);
    expect(gemini.requests).toHaveLength(0);
    expect(quota.calls).toHaveLength(0);
    expect(summaries[0].outcome).toBe('aborted');
  });

  it('aborta no meio da ferramenta: para de esperar, não chama o modelo de novo e não emite error', async () => {
    const controller = new AbortController();
    let release!: () => void;
    const tool = fakeReadTool(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ items: [] });
          controller.abort();
        }),
    );
    const gemini = new FakeGemini(askTool(), textReply('nunca'));
    const { agent, logs } = buildAgent(gemini, [tool]);

    const { events, summaries } = await runWith(agent, { signal: controller.signal });
    release();

    expect(tool.execute).toHaveBeenCalledTimes(1);
    expect(gemini.requests).toHaveLength(1);
    expect(types(events)).toEqual(['tool']);
    expect(events.some((e) => e.type === 'error' || e.type === 'end')).toBe(false);
    expect(summaries[0]).toMatchObject({ outcome: 'aborted', steps: 1 });
    expect(logs.some((l) => l.includes('chat_tool_failed'))).toBe(false);
  });

  it('resposta que chega junto do cancelamento: o custo do passo conta, o texto não é emitido', async () => {
    const controller = new AbortController();
    const gemini = new FakeGemini(textReply('Resposta'));
    const original = gemini.generate.bind(gemini);
    gemini.generate = async (req) => {
      const res = await original(req);
      controller.abort();
      return res;
    };
    const { agent, usage } = buildAgent(gemini);

    const { events, summaries } = await runWith(agent, { signal: controller.signal });

    expect(events).toEqual([]);
    expect(usage.records).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ outcome: 'aborted', steps: 1, inputTokens: 100 });
  });

  it('abort não é retentado: erro "aborted" do cliente não vira provedor_indisponivel nem nova chamada', async () => {
    const gemini = new FakeGemini(new GeminiError('aborted', undefined, 1), textReply('nunca'));
    const { agent, logs } = buildAgent(gemini);

    const { events, summaries } = await runWith(agent, { signal: new AbortController().signal });

    expect(events).toEqual([]);
    expect(gemini.requests).toHaveLength(1);
    expect(summaries[0].outcome).toBe('aborted');
    expect(logs.some((l) => l.includes('chat_provider_failed'))).toBe(false);
  });

  it('sem sinal o comportamento é o de sempre', async () => {
    const { agent } = buildAgent(new FakeGemini(textReply('Oi.')));
    const { events, summaries } = await runWith(agent);
    expect(types(events)).toEqual(['text', 'end']);
    expect(summaries[0].outcome).toBe('completed');
  });
});

describe('ChatAgent: totais da execução (onFinish)', () => {
  it('soma passos, tentativas, tokens e custo, e chama onFinish antes do end', async () => {
    const order: string[] = [];
    const gemini = new FakeGemini(
      callReply(
        'pesquisar_produto',
        { query: 'x' },
        {
          usage: { inputTokens: 100, outputTokens: 20, toolUseTokens: 10 },
          attempts: 2,
        },
      ),
      textReply('Achei.', { usage: { inputTokens: 200, outputTokens: 30, toolUseTokens: 0 } }),
    );
    const { agent, usage } = buildAgent(gemini, [fakeReadTool()]);
    const events: ChatStreamEvent[] = [];
    let summary: ChatRunSummary | undefined;
    for await (const e of agent.run({
      userId: USER_ID,
      message: 'oi',
      onFinish: (s) => {
        summary = s;
        order.push('finish');
      },
    })) {
      events.push(e);
      order.push(e.type);
    }

    expect(order[order.length - 2]).toBe('finish');
    expect(order[order.length - 1]).toBe('end');
    expect(summary).toMatchObject({
      outcome: 'completed',
      steps: 2,
      attempts: 3,
      inputTokens: 310,
      outputTokens: 50,
    });
    const recorded = usage.records.reduce((sum, r) => sum + r.estimatedCostCents, 0);
    expect(summary!.estimatedCostCents).toBeCloseTo(recorded, 10);
    expect(summary!.estimatedCostCents).toBeGreaterThan(0);
  });

  it('erro: outcome error com o code do evento e totais até ali; exceção do onFinish é engolida', async () => {
    const gemini = new FakeGemini(textReply('Corte', { finishReason: 'MAX_TOKENS' }));
    const { agent } = buildAgent(gemini);
    let summary: ChatRunSummary | undefined;

    const events = await collect(agent, 'oi', {
      onFinish: (s) => {
        summary = s;
        throw new Error('falha do serviço');
      },
    });

    expect(types(events)).toEqual(['error', 'end']);
    expect(summary).toMatchObject({
      outcome: 'error',
      errorCode: 'resposta_incompleta',
      steps: 1,
      inputTokens: 100,
    });
  });
});

describe('ChatAgent: orçamento global diário', () => {
  it('porta nega: error orcamento_global, sem chamar o modelo, e end', async () => {
    const gemini = new FakeGemini(textReply('nunca'));
    const { agent } = buildAgent(gemini, [], { budget: new FakeBudget(0) });

    const events = await collect(agent);

    expect(gemini.requests).toHaveLength(0);
    expect(types(events)).toEqual(['error', 'end']);
    expect(events[0]).toMatchObject({ code: 'orcamento_global' });
  });

  it('porta com erro (Redis fora) também nega', async () => {
    const gemini = new FakeGemini(textReply('nunca'));
    const { agent } = buildAgent(gemini, [], { budget: new FakeBudget(Infinity, true) });

    const events = await collect(agent);

    expect(gemini.requests).toHaveLength(0);
    expect(events[0]).toMatchObject({ code: 'orcamento_global' });
  });

  it('soma o custo de cada passo e para antes do passo seguinte quando o dia acaba', async () => {
    const budget = new FakeBudget(0.0001);
    const gemini = new FakeGemini(askTool(), textReply('nunca'));
    const { agent } = buildAgent(gemini, [fakeReadTool()], { budget });

    const events = await collect(agent);

    expect(gemini.requests).toHaveLength(1);
    expect(budget.spent).toHaveLength(1);
    expect(budget.spent[0]).toBeGreaterThan(0);
    expect(events[events.length - 2]).toMatchObject({ type: 'error', code: 'orcamento_global' });
  });

  it('falha ao somar o gasto não derruba a execução', async () => {
    const budget = new FakeBudget(Infinity, false, true);
    const { agent, logs } = buildAgent(new FakeGemini(textReply('Oi.')), [], { budget });

    const events = await collect(agent);

    expect(types(events)).toEqual(['text', 'end']);
    expect(logs.some((l) => l.includes('chat_budget_spend_failed'))).toBe(true);
  });

  it('sem orçamento injetado só vale o teto por execução', async () => {
    const { agent } = buildAgent(new FakeGemini(textReply('Oi.')));
    expect(types(await collect(agent))).toEqual(['text', 'end']);
  });

  it('CHAT_GLOBAL_DAILY_COST_CENTS: só inteiro >= 1 vale; ausente ou inválido = sem orçamento', () => {
    const read = (v: unknown) => resolveGlobalDailyBudgetCents({ get: () => v as never });
    expect(read(500)).toBe(500);
    expect(read(undefined)).toBeUndefined();
    expect(read(0)).toBeUndefined();
    expect(read(1.5)).toBeUndefined();
    expect(read('500')).toBeUndefined();
  });
});
