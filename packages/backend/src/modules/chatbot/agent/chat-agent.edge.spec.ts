import {
  buildAgent,
  callReply,
  collect,
  fakeActTool,
  fakeReadTool,
  FakeGemini,
  PRODUCT_ID,
  TEST_LIMITS,
  textReply,
  types,
} from './testing/chat-agent.test-utils';

describe('ChatAgent: casos de borda (QA #909)', () => {
  it('functionCall e texto no mesmo turno: texto sai, ferramenta roda, end por último', async () => {
    const tool = fakeReadTool();
    const gemini = new FakeGemini(
      {
        parts: [
          { text: 'Vou buscar.' },
          { functionCall: { id: 'c1', name: 'pesquisar_produto', args: { query: 'x' } } },
        ],
      },
      textReply('Achei.'),
    );
    const { agent } = buildAgent(gemini, [tool]);

    const events = await collect(agent);

    expect(types(events)).toEqual(['text', 'tool', 'tool', 'text', 'end']);
    expect(tool.execute).toHaveBeenCalledTimes(1);
  });

  it('texto com promessa de venda junto de functionCall: recusa e não executa a ferramenta', async () => {
    const tool = fakeReadTool();
    const gemini = new FakeGemini({
      parts: [
        { text: 'A venda é garantida!' },
        { functionCall: { name: 'pesquisar_produto', args: { query: 'x' } } },
      ],
    });
    const { agent } = buildAgent(gemini, [tool]);

    const events = await collect(agent);

    expect(tool.execute).not.toHaveBeenCalled();
    expect(types(events)).toEqual(['error', 'end']);
  });

  it.each([
    ['args string', 'abc'],
    ['args array', [1, 2]],
    ['args nulo', null],
  ])('functionCall malformado (%s): nunca executa e termina com end', async (_n, args) => {
    const tool = fakeReadTool();
    const gemini = new FakeGemini(
      { parts: [{ functionCall: { name: 'pesquisar_produto', args } as never }] },
      textReply('Ok.'),
    );
    const { agent } = buildAgent(gemini, [tool]);

    const events = await collect(agent);

    expect(tool.execute).not.toHaveBeenCalled();
    expect(events[events.length - 1]).toEqual({ type: 'end' });
  });

  it('functionCall sem args: valida {} contra o schema e não executa', async () => {
    const tool = fakeReadTool();
    const gemini = new FakeGemini(
      { parts: [{ functionCall: { name: 'pesquisar_produto' } }] },
      textReply('Ok.'),
    );
    const { agent } = buildAgent(gemini, [tool]);

    await collect(agent);

    expect(tool.execute).not.toHaveBeenCalled();
  });

  it('ferramenta que nunca responde: timeout vira observação de erro e a execução segue', async () => {
    const tool = fakeReadTool(() => new Promise(() => undefined));
    const gemini = new FakeGemini(callReply('pesquisar_produto', { query: 'x' }), textReply('Ok.'));
    const { agent } = buildAgent(gemini, [tool], {
      clock: () => 0,
      limits: { ...TEST_LIMITS, runTimeoutMs: 50 },
    });

    const events = await collect(agent);

    const turns = gemini.requests[1].contents;
    expect(JSON.stringify(turns[turns.length - 1])).toContain('tempo_esgotado');
    expect(events[events.length - 1]).toEqual({ type: 'end' });
  });

  it('uma ferramenta lança e a seguinte no mesmo passo ainda roda', async () => {
    const tool = fakeReadTool(async (_ctx, params) => {
      if ((params as { query: string }).query === 'a') throw new Error('boom');
      return { items: [{ id: 'p', name: 'ok' }] };
    });
    const gemini = new FakeGemini(
      {
        parts: [
          { functionCall: { name: 'pesquisar_produto', args: { query: 'a' } } },
          { functionCall: { name: 'pesquisar_produto', args: { query: 'b' } } },
        ],
      },
      textReply('Ok.'),
    );
    const { agent } = buildAgent(gemini, [tool]);

    await collect(agent);

    expect(tool.execute).toHaveBeenCalledTimes(2);
  });

  it('teto de passos exatamente no limite: ferramenta no passo 1 e texto no passo 2 passam (maxSteps 2)', async () => {
    const gemini = new FakeGemini(
      callReply('pesquisar_produto', { query: 'x' }),
      textReply('Fim.'),
    );
    const { agent } = buildAgent(gemini, [fakeReadTool()], {
      limits: { ...TEST_LIMITS, maxSteps: 2 },
    });

    expect(types(await collect(agent))).toEqual(['tool', 'tool', 'text', 'end']);
  });

  it('tokens: uso exatamente igual ao teto passa; um acima falha', async () => {
    const usage = (n: number) => ({ inputTokens: n, outputTokens: 0, toolUseTokens: 0 });
    const limits = { ...TEST_LIMITS, maxRunTokens: 30_000 };

    const ok = await collect(
      buildAgent(new FakeGemini(textReply('Ok.', { usage: usage(30_000) })), [], { limits }).agent,
    );
    expect(types(ok)).toEqual(['text', 'end']);

    const over = await collect(
      buildAgent(new FakeGemini(textReply('Ok.', { usage: usage(30_001) })), [], { limits }).agent,
    );
    expect(types(over)).toEqual(['error', 'end']);
  });

  it('act: store que nunca responde encerra a execução com tempo_esgotado e end', async () => {
    const gemini = new FakeGemini(
      callReply('agendar_post', { postId: PRODUCT_ID, scheduledAt: '2026-12-20T10:00:00-03:00' }),
      textReply('nunca'),
    );
    // Relógio real acelerado (x4): o prazo da ação (timer real) esgota o tempo da execução sem teste lento.
    const { agent } = buildAgent(gemini, [fakeActTool()], {
      clock: () => Date.now() * 4,
      limits: { ...TEST_LIMITS, runTimeoutMs: 300 },
      pendingActions: { create: jest.fn(() => new Promise<string>(() => undefined)) },
    });

    const events = await collect(agent);

    expect(types(events)).not.toContain('proposed_action');
    expect(gemini.requests).toHaveLength(1);
    expect(events[events.length - 2]).toMatchObject({ type: 'error', code: 'tempo_esgotado' });
    expect(events[events.length - 1]).toEqual({ type: 'end' });
  });

  it('act: store que devolve id não-uuid não emite proposed_action', async () => {
    const gemini = new FakeGemini(
      callReply('agendar_post', { postId: PRODUCT_ID, scheduledAt: '2026-12-20T10:00:00-03:00' }),
      textReply('Ok.'),
    );
    const { agent } = buildAgent(gemini, [fakeActTool()], {
      pendingActions: { create: jest.fn().mockResolvedValue('nao-uuid') },
    });

    const events = await collect(agent);

    expect(types(events)).not.toContain('proposed_action');
    expect(events[events.length - 1]).toEqual({ type: 'end' });
  });
});
