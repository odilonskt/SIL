import { GeminiError } from '../../shared/ai/gemini.client';
import {
  CHAT_MAX_EXTERNAL_TOOL_CALLS_PER_RUN,
  CHAT_MAX_RUN_TOKENS,
  CHAT_MAX_STEPS_CEILING,
  CHAT_RUN_TIMEOUT_MS_CEILING,
  CHAT_TOOLS,
} from '../contract';
import { resolveChatRunLimits } from './chat-run-limits';
import {
  buildAgent,
  callReply,
  collect,
  FakeBudget,
  fakeReadTool,
  FakeGemini,
  TEST_LIMITS,
  textReply,
  types,
} from './testing/chat-agent.test-utils';

const askTool = () => callReply('pesquisar_produto', { query: 'x' });

describe('ChatAgent: tetos rígidos e falha fechada', () => {
  it('teto de passos: para no máximo, sem executar a ferramenta do último passo; error e end', async () => {
    const tool = fakeReadTool();
    const gemini = new FakeGemini(askTool(), askTool(), askTool(), askTool(), askTool());
    const { agent } = buildAgent(gemini, [tool], { limits: { ...TEST_LIMITS, maxSteps: 3 } });

    const events = await collect(agent);

    expect(gemini.requests).toHaveLength(3);
    expect(tool.execute).toHaveBeenCalledTimes(2);
    expect(events[events.length - 2]).toMatchObject({ type: 'error', code: 'limite_passos' });
    expect(events[events.length - 1]).toEqual({ type: 'end' });
  });

  it('teto de tempo: relógio passa do limite, error e end sem nova chamada ao modelo', async () => {
    let now = 0;
    const gemini = new FakeGemini(askTool(), textReply('nunca'));
    const original = gemini.generate.bind(gemini);
    gemini.generate = async (req) => {
      const res = await original(req);
      now += 31_000;
      return res;
    };
    const tool = fakeReadTool();
    const { agent } = buildAgent(gemini, [tool], {
      clock: () => now,
      limits: { ...TEST_LIMITS, runTimeoutMs: 30_000 },
    });

    const events = await collect(agent);

    expect(gemini.requests).toHaveLength(1);
    expect(tool.execute).not.toHaveBeenCalled();
    expect(types(events)).toEqual(['error', 'end']);
    expect(events[0]).toMatchObject({ code: 'tempo_esgotado' });
  });

  it('o timeout de cada chamada é limitado pelo tempo que resta da execução', async () => {
    const gemini = new FakeGemini(textReply('Ok.'));
    const { agent } = buildAgent(gemini, [], {
      clock: () => 0,
      limits: { ...TEST_LIMITS, runTimeoutMs: 5_000, callTimeoutMs: 20_000 },
    });
    await collect(agent);
    expect(gemini.requests[0].timeoutMs).toBe(5_000);
  });

  it('retentativa não passa do tempo da execução: o prazo total de cada passo é o que resta', async () => {
    let now = 0;
    const gemini = new FakeGemini(askTool(), textReply('Ok.'));
    const original = gemini.generate.bind(gemini);
    gemini.generate = async (req) => {
      const res = await original(req);
      now += 4_000;
      return res;
    };
    const { agent } = buildAgent(gemini, [fakeReadTool()], {
      clock: () => now,
      limits: { ...TEST_LIMITS, runTimeoutMs: 10_000, callTimeoutMs: 20_000 },
    });

    await collect(agent);

    expect(gemini.requests[0].totalTimeoutMs).toBe(10_000);
    expect(gemini.requests[1].totalTimeoutMs).toBe(6_000);
    for (const req of gemini.requests) {
      expect(req.timeoutMs).toBeLessThanOrEqual(req.totalTimeoutMs as number);
    }
  });

  it('teto de tokens: o uso acumulado (com toolUsePromptTokenCount) passa o teto', async () => {
    const gemini = new FakeGemini(
      callReply(
        'pesquisar_produto',
        { query: 'x' },
        { usage: { inputTokens: 10_000, outputTokens: 1_000, toolUseTokens: CHAT_MAX_RUN_TOKENS } },
      ),
      textReply('nunca'),
    );
    const tool = fakeReadTool();
    const { agent } = buildAgent(gemini, [tool], {
      limits: { ...TEST_LIMITS, maxRunTokens: CHAT_MAX_RUN_TOKENS },
    });

    const events = await collect(agent);

    expect(events[0]).toMatchObject({ type: 'error', code: 'limite_tokens' });
    expect(events[1]).toEqual({ type: 'end' });
    expect(tool.execute).not.toHaveBeenCalled();
    expect(gemini.requests).toHaveLength(1);
  });

  it('teto de tokens vale antes da chamada: entrada enorme nem chega ao modelo', async () => {
    const gemini = new FakeGemini(textReply('nunca'));
    const { agent } = buildAgent(gemini, [], { limits: { ...TEST_LIMITS, maxRunTokens: 800 } });

    const events = await collect(agent, 'x'.repeat(1900));

    expect(gemini.requests).toHaveLength(0);
    expect(events[0]).toMatchObject({ code: 'limite_tokens' });
  });

  it('teto de custo: AI_COST_CEILING_CENTS definida e custo estimado acima, falha fechada', async () => {
    const gemini = new FakeGemini(
      callReply(
        'pesquisar_produto',
        { query: 'x' },
        { usage: { inputTokens: 1_000, outputTokens: 20_000, toolUseTokens: 0 } },
      ),
      textReply('nunca'),
    );
    const { agent } = buildAgent(gemini, [fakeReadTool()], {
      limits: { ...TEST_LIMITS, costCeilingCents: 5 },
    });

    const events = await collect(agent);

    expect(events[0]).toMatchObject({ type: 'error', code: 'limite_custo' });
    expect(events[1]).toEqual({ type: 'end' });
    expect(gemini.requests).toHaveLength(1);
  });

  it('teto de custo vale antes da chamada (projeção do passo inteiro)', async () => {
    const gemini = new FakeGemini(textReply('nunca'));
    // Mesmo sem uso anterior, entrada estimada + saída máxima do passo já passam de 0,001 centavo.
    const { agent } = buildAgent(gemini, [], {
      limits: { ...TEST_LIMITS, costCeilingCents: 0.001 },
    });

    const events = await collect(agent);

    expect(gemini.requests).toHaveLength(0);
    expect(events[0]).toMatchObject({ code: 'limite_custo' });
    expect(events[1]).toEqual({ type: 'end' });
  });

  it('sem AI_COST_CEILING_CENTS só valem os tetos de tokens', async () => {
    const gemini = new FakeGemini({
      parts: [{ text: 'Ok.' }],
      usage: { inputTokens: 5_000, outputTokens: 5_000, toolUseTokens: 0 },
    });
    const { agent } = buildAgent(gemini);
    expect(types(await collect(agent))).toEqual(['text', 'end']);
  });

  it('a retentativa do cliente conta nos passos: 2 tentativas esgotam o teto de 2', async () => {
    const tool = fakeReadTool();
    const gemini = new FakeGemini(
      callReply('pesquisar_produto', { query: 'x' }, { attempts: 2 }),
      textReply('nunca'),
    );
    const { agent } = buildAgent(gemini, [tool], { limits: { ...TEST_LIMITS, maxSteps: 2 } });

    const events = await collect(agent);

    expect(gemini.requests[0].retry).toBe(true);
    expect(gemini.requests).toHaveLength(1);
    expect(tool.execute).not.toHaveBeenCalled();
    expect(events[0]).toMatchObject({ code: 'limite_passos' });
  });

  it('retry só é ligado enquanto sobra passo para a tentativa extra', async () => {
    const gemini = new FakeGemini(askTool(), textReply('Ok.'));
    const { agent } = buildAgent(gemini, [fakeReadTool()], {
      limits: { ...TEST_LIMITS, maxSteps: 2 },
    });

    await collect(agent);

    expect(gemini.requests.map((r) => r.retry)).toEqual([true, false]);
  });

  it('maxOutputTokens e timeout de cada chamada vêm dos limites', async () => {
    const gemini = new FakeGemini(textReply('Ok.'));
    const { agent } = buildAgent(gemini, [], {
      limits: { ...TEST_LIMITS, maxOutputTokensPerCall: 300, callTimeoutMs: 7_000 },
    });
    await collect(agent);
    expect(gemini.requests[0]).toMatchObject({ maxOutputTokens: 300, timeoutMs: 7_000 });
  });

  it('erro do provedor 5xx: mensagem genérica', async () => {
    const { agent } = buildAgent(new FakeGemini(new GeminiError('http', 503, 2)));
    const events = await collect(agent);
    expect(events[0]).toMatchObject({ code: 'provedor_indisponivel' });
    expect(events[1]).toEqual({ type: 'end' });
  });
});

describe('resolveChatRunLimits: env só baixa o teto', () => {
  const read = (values: Record<string, unknown>) => ({
    get: <T>(key: string) => values[key] as T | undefined,
  });

  it('sem env vale o teto', () => {
    const limits = resolveChatRunLimits(read({}));
    expect(limits.maxSteps).toBe(CHAT_MAX_STEPS_CEILING);
    expect(limits.runTimeoutMs).toBe(CHAT_RUN_TIMEOUT_MS_CEILING);
    expect(limits.costCeilingCents).toBeUndefined();
  });

  it('valor menor baixa; maior ou inválido não sobe o teto', () => {
    expect(
      resolveChatRunLimits(read({ CHAT_MAX_STEPS: 2, CHAT_RUN_TIMEOUT_MS: 5000 })),
    ).toMatchObject({ maxSteps: 2, runTimeoutMs: 5000 });
    expect(
      resolveChatRunLimits(
        read({ CHAT_MAX_STEPS: CHAT_MAX_STEPS_CEILING + 5, CHAT_RUN_TIMEOUT_MS: 10 ** 9 }),
      ),
    ).toMatchObject({
      maxSteps: CHAT_MAX_STEPS_CEILING,
      runTimeoutMs: CHAT_RUN_TIMEOUT_MS_CEILING,
    });
    expect(resolveChatRunLimits(read({ CHAT_MAX_STEPS: 0 })).maxSteps).toBe(CHAT_MAX_STEPS_CEILING);
    expect(resolveChatRunLimits(read({ CHAT_MAX_STEPS: 'abc' })).maxSteps).toBe(
      CHAT_MAX_STEPS_CEILING,
    );
  });

  it('AI_COST_CEILING_CENTS definida é lida pelo agente', () => {
    expect(resolveChatRunLimits(read({ AI_COST_CEILING_CENTS: 25 })).costCeilingCents).toBe(25);
  });
});

describe('ChatAgent: teto técnico de chamadas externas por execução (BR-CHAT-009)', () => {
  const searchCall = (n: number) => ({
    functionCall: { name: 'pesquisar_produto', args: { query: `q${n}` } },
  });
  const externalTool = () => ({ ...fakeReadTool(), external: true });

  it('o teto é uma constante técnica de 3 e vale em resolveChatRunLimits (sem env)', () => {
    expect(CHAT_MAX_EXTERNAL_TOOL_CALLS_PER_RUN).toBe(3);
    expect(resolveChatRunLimits({ get: () => undefined }).maxExternalToolCallsPerRun).toBe(3);
  });

  it('a 4a busca da execução (entre passos) é recusada sem chamar o serviço; a execução segue e responde', async () => {
    const tool = externalTool();
    const gemini = new FakeGemini(
      { parts: [searchCall(1), searchCall(2)] },
      { parts: [searchCall(3), searchCall(4)] },
      textReply('Com o que achei: Fone.'),
    );
    const { agent } = buildAgent(gemini, [tool], { limits: { ...TEST_LIMITS, maxSteps: 6 } });

    const events = await collect(agent);

    expect(tool.execute).toHaveBeenCalledTimes(3);
    const refused = gemini.requests[2].contents[4].parts;
    expect(refused).toHaveLength(2);
    expect(JSON.stringify(refused[0])).not.toContain('limite_buscas');
    expect(JSON.stringify(refused[1])).toContain('limite_buscas');
    expect(events.some((e) => e.type === 'error')).toBe(false);
    expect(events[events.length - 1]).toEqual({ type: 'end' });
    expect(events).toContainEqual({ type: 'text', delta: 'Com o que achei: Fone.' });
  });

  it('recusada, a chamada nem emite evento de ferramenta', async () => {
    const tool = externalTool();
    const gemini = new FakeGemini(
      { parts: [searchCall(1), searchCall(2), searchCall(3)] },
      { parts: [searchCall(4)] },
      textReply('Ok.'),
    );
    const { agent } = buildAgent(gemini, [tool], { limits: { ...TEST_LIMITS, maxSteps: 6 } });

    const events = await collect(agent);

    const started = events.filter((e) => e.type === 'tool' && e.status === 'started');
    expect(started).toHaveLength(3);
    expect(tool.execute).toHaveBeenCalledTimes(3);
  });

  it('ferramenta que não é externa (tendencias_mercado) não conta para o teto', async () => {
    const trends = {
      ...fakeReadTool(async () => ({ items: [{ id: 't', name: 'Moda' }] })),
      name: 'tendencias_mercado' as const,
      params: CHAT_TOOLS.tendencias_mercado.params,
      costWeight: 1,
    };
    const search = externalTool();
    const trendCall = { functionCall: { name: 'tendencias_mercado', args: {} } };
    const gemini = new FakeGemini(
      { parts: [trendCall, trendCall, trendCall] },
      { parts: [trendCall, trendCall, trendCall] },
      { parts: [searchCall(1), searchCall(2), searchCall(3)] },
      textReply('Pronto.'),
    );
    const { agent } = buildAgent(gemini, [trends, search], {
      limits: { ...TEST_LIMITS, maxSteps: 6 },
    });

    await collect(agent);

    expect(trends.execute).toHaveBeenCalledTimes(6);
    expect(search.execute).toHaveBeenCalledTimes(3);
  });
});

describe('ChatAgent: prazo nas esperas por dependência', () => {
  it('modelo volta em 900 ms e o orçamento leva mais 200 ms (prazo 1000): não publica o texto, tempo_esgotado', async () => {
    let now = 0;
    const gemini = new FakeGemini(textReply('Resposta tardia'));
    const original = gemini.generate.bind(gemini);
    gemini.generate = async (req) => {
      const res = await original(req);
      now += 900;
      return res;
    };
    class SlowSettleBudget extends FakeBudget {
      override async reserve(cents: number) {
        const reservation = await super.reserve(cents);
        return {
          settle: async (actual: number) => {
            now += 200;
            await reservation.settle(actual);
          },
        };
      }
    }
    const budget = new SlowSettleBudget();
    const { agent } = buildAgent(gemini, [], {
      clock: () => now,
      budget,
      limits: { ...TEST_LIMITS, runTimeoutMs: 1000 },
    });

    const events = await collect(agent);

    expect(types(events)).toEqual(['error', 'end']);
    expect(events[0]).toMatchObject({ code: 'tempo_esgotado' });
    // O custo da chamada já feita continua contabilizado.
    expect(budget.spent.length).toBe(1);
  });

  it('cota que nunca responde: nega no prazo (tempo_esgotado) sem chamar o modelo', async () => {
    jest.useFakeTimers();
    try {
      const gemini = new FakeGemini(textReply('nunca'));
      const { agent, quota } = buildAgent(gemini, [], {
        limits: { ...TEST_LIMITS, runTimeoutMs: 1000 },
      });
      quota.assertCanChat = () => new Promise(() => undefined);
      const running = collect(agent);
      await jest.advanceTimersByTimeAsync(1100);
      const events = await running;
      expect(events[0]).toMatchObject({ type: 'error', code: 'tempo_esgotado' });
      expect(gemini.requests).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('orçamento global estourado pela reserva: nega antes de despachar o modelo', async () => {
    const gemini = new FakeGemini(textReply('nunca'));
    const { agent } = buildAgent(gemini, [], { budget: new FakeBudget(0) });
    const events = await collect(agent);
    expect(events[0]).toMatchObject({ type: 'error' });
    expect(gemini.requests).toHaveLength(0);
  });
});
