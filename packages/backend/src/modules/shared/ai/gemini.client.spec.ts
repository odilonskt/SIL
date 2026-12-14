import { callGemini, GeminiError, type GeminiDeps, type GeminiRequest } from './gemini.client';

const API_KEY = 'synthetic-key-0123';

function ok(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

function http(status: number): Response {
  return {
    ok: false,
    status,
    json: async () => ({ error: { message: 'segredo do provedor' } }),
  } as Response;
}

function timeoutError(): Error {
  const err = new Error('timed out');
  err.name = 'TimeoutError';
  return err;
}

function setup(...responses: (Response | Error)[]) {
  const fetch = jest.fn(async (_url: string, _init: RequestInit) => {
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next as Response;
  });
  const sleep = jest.fn(async (_ms: number) => undefined);
  const deps: GeminiDeps = { fetch, sleep, random: () => 0 };
  return { fetch, sleep, deps };
}

function request(overrides: Partial<GeminiRequest> = {}): GeminiRequest {
  return {
    model: 'gemini-3.5-flash-lite',
    apiKey: API_KEY,
    contents: [{ role: 'user', parts: [{ text: 'oi' }] }],
    maxOutputTokens: 256,
    timeoutMs: 5000,
    ...overrides,
  };
}

const textBody = {
  candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'ola' }] } }],
  usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 4, thoughtsTokenCount: 6 },
};

describe('callGemini', () => {
  describe('corpo e cabeçalhos', () => {
    it('envia multi-turno, systemInstruction, tools e maxOutputTokens; chave só no cabeçalho', async () => {
      const { fetch, deps } = setup(ok(textBody));
      const declaration = {
        name: 'pesquisar_produto',
        description: 'Pesquisa',
        parameters: { type: 'object', properties: { query: { type: 'string' } } },
      };
      const contents = [
        { role: 'user' as const, parts: [{ text: 'pergunta' }] },
        {
          role: 'model' as const,
          parts: [{ functionCall: { name: 'pesquisar_produto', args: {} } }],
        },
        {
          role: 'user' as const,
          parts: [{ functionResponse: { name: 'pesquisar_produto', response: { ok: true } } }],
        },
      ];

      await callGemini(
        request({ systemInstruction: 'sistema', contents, functionDeclarations: [declaration] }),
        deps,
      );

      const [url, init] = fetch.mock.calls[0];
      expect(url).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      );
      expect(url).not.toContain(API_KEY);
      expect(init.headers).toMatchObject({ 'x-goog-api-key': API_KEY });
      const body = JSON.parse(String(init.body));
      expect(body.systemInstruction).toEqual({ parts: [{ text: 'sistema' }] });
      expect(body.contents).toEqual(contents);
      expect(body.tools).toEqual([{ functionDeclarations: [declaration] }]);
      expect(body.generationConfig).toEqual({ maxOutputTokens: 256 });
    });

    it('omite tools quando não há declarações', async () => {
      const { fetch, deps } = setup(ok(textBody), ok(textBody));
      await callGemini(request(), deps);
      await callGemini(request({ functionDeclarations: [] }), deps);
      for (const [, init] of fetch.mock.calls) {
        expect(JSON.parse(String(init.body))).not.toHaveProperty('tools');
      }
    });

    it('sem chave não chama a rede', async () => {
      const { fetch, deps } = setup();
      await expect(callGemini(request({ apiKey: '' }), deps)).rejects.toMatchObject({
        kind: 'no_api_key',
      });
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('resposta', () => {
    it('devolve as parts verbatim (thoughtSignature incluso), finishReason, blockReason e uso', async () => {
      const parts = [
        { functionCall: { id: 'c1', name: 'x', args: { a: 1 } }, thoughtSignature: 'sig-opaca' },
        { text: 'oi', extra: 'campo novo' },
      ];
      const { deps } = setup(
        ok({
          candidates: [{ finishReason: 'STOP', content: { parts } }],
          promptFeedback: { blockReason: 'SAFETY' },
          usageMetadata: {
            promptTokenCount: 100,
            candidatesTokenCount: 10,
            thoughtsTokenCount: 5,
            toolUsePromptTokenCount: 7,
          },
        }),
      );

      const res = await callGemini(request(), deps);

      expect(res.parts).toEqual(parts);
      expect(res.finishReason).toBe('STOP');
      expect(res.blockReason).toBe('SAFETY');
      expect(res.usage).toEqual({ inputTokens: 100, outputTokens: 15, toolUseTokens: 7 });
      expect(res.attempts).toBe(1);
    });

    it('sem candidatos devolve parts vazias e o bloqueio', async () => {
      const { deps } = setup(ok({ promptFeedback: { blockReason: 'OTHER' } }));
      const res = await callGemini(request(), deps);
      expect(res.parts).toEqual([]);
      expect(res.blockReason).toBe('OTHER');
      expect(res.usage).toEqual({ inputTokens: 0, outputTokens: 0, toolUseTokens: 0 });
    });
  });

  describe('retry opt-in', () => {
    it('desligado por padrão: 503 vira erro na primeira chamada', async () => {
      const { fetch, sleep, deps } = setup(http(503), ok(textBody));
      await expect(callGemini(request(), deps)).rejects.toMatchObject({
        kind: 'http',
        status: 503,
      });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    });

    it('uma falha e sucesso: exatamente 2 chamadas, com espera entre elas', async () => {
      const { fetch, sleep, deps } = setup(http(503), ok(textBody));
      const res = await callGemini(request({ retry: true }), deps);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(sleep).toHaveBeenCalledTimes(1);
      expect(res.attempts).toBe(2);
      expect(res.usage.inputTokens).toBe(10);
    });

    it('duas falhas 429: exatamente 2 chamadas e o erro é propagado', async () => {
      const { fetch, deps } = setup(http(429), http(429), ok(textBody));
      const error = await callGemini(request({ retry: true }), deps).catch((e: unknown) => e);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(error).toBeInstanceOf(GeminiError);
      expect(error).toMatchObject({ kind: 'http', status: 429, attempts: 2 });
    });

    it('timeout é retentado uma vez', async () => {
      const { fetch, deps } = setup(timeoutError(), timeoutError(), ok(textBody));
      await expect(callGemini(request({ retry: true }), deps)).rejects.toMatchObject({
        kind: 'timeout',
      });
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    describe('prazo total (totalTimeoutMs)', () => {
      afterEach(() => jest.restoreAllMocks());

      it('cada tentativa e o backoff cabem no prazo: a 2a tentativa recebe só o que resta', async () => {
        let now = 0;
        const timeoutSpy = jest.spyOn(AbortSignal, 'timeout');
        const { fetch, sleep, deps } = setup(ok(textBody));
        fetch.mockImplementationOnce(async () => {
          now += 3000;
          return http(503);
        });
        deps.now = () => now;
        sleep.mockImplementation(async (ms: number) => {
          now += ms;
        });

        await callGemini(request({ retry: true, timeoutMs: 5000, totalTimeoutMs: 6000 }), deps);

        // 1a: min(5000, 6000). Depois 3000 + backoff 500: sobram 2500 para a 2a.
        expect(timeoutSpy.mock.calls.map(([ms]) => ms)).toEqual([5000, 2500]);
      });

      it('sem tempo para o backoff: não dorme nem tenta de novo e propaga a falha', async () => {
        let now = 0;
        const { fetch, sleep, deps } = setup(ok(textBody));
        fetch.mockImplementationOnce(async () => {
          now += 5800;
          return http(503);
        });
        deps.now = () => now;

        await expect(
          callGemini(request({ retry: true, timeoutMs: 5000, totalTimeoutMs: 6000 }), deps),
        ).rejects.toMatchObject({ kind: 'http', status: 503, attempts: 1 });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(sleep).not.toHaveBeenCalled();
      });

      it('sem totalTimeoutMs o comportamento é o de sempre (timeout cheio por tentativa)', async () => {
        const timeoutSpy = jest.spyOn(AbortSignal, 'timeout');
        const { deps } = setup(http(503), ok(textBody));
        await callGemini(request({ retry: true, timeoutMs: 5000 }), deps);
        expect(timeoutSpy.mock.calls.map(([ms]) => ms)).toEqual([5000, 5000]);
      });
    });

    it.each([400, 401, 402, 403, 404])('nunca retenta %i', async (status) => {
      const { fetch, deps } = setup(http(status), ok(textBody));
      await expect(callGemini(request({ retry: true }), deps)).rejects.toMatchObject({ status });
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('falha de rede que não é timeout não é retentada', async () => {
      const { fetch, deps } = setup(new Error('ECONNRESET'), ok(textBody));
      await expect(callGemini(request({ retry: true }), deps)).rejects.toMatchObject({
        kind: 'network',
      });
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('cancelamento (signal)', () => {
    function abortError(): Error {
      const err = new Error('aborted');
      err.name = 'AbortError';
      return err;
    }

    it('o sinal do chamador chega ao fetch combinado com o timeout', async () => {
      const { fetch, deps } = setup(ok(textBody));
      const controller = new AbortController();

      await callGemini(request({ signal: controller.signal }), deps);

      const sent = fetch.mock.calls[0][1].signal as AbortSignal;
      expect(sent).not.toBe(controller.signal);
      expect(sent.aborted).toBe(false);
      controller.abort();
      expect(sent.aborted).toBe(true);
    });

    it('sinal já abortado: não chama a rede', async () => {
      const { fetch, deps } = setup(ok(textBody));
      const controller = new AbortController();
      controller.abort();

      await expect(callGemini(request({ signal: controller.signal }), deps)).rejects.toMatchObject({
        kind: 'aborted',
      });
      expect(fetch).not.toHaveBeenCalled();
    });

    it('abort no meio da chamada com retry ligado: uma chamada só, sem espera nem retentativa', async () => {
      const controller = new AbortController();
      const fetch = jest.fn(async () => {
        controller.abort();
        throw abortError();
      });
      const sleep = jest.fn(async () => undefined);
      const deps: GeminiDeps = { fetch, sleep, random: () => 0 };

      const err = await callGemini(request({ signal: controller.signal, retry: true }), deps).catch(
        (e: unknown) => e,
      );

      expect(err).toBeInstanceOf(GeminiError);
      expect((err as GeminiError).kind).toBe('aborted');
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    });

    it('abort durante o backoff: não faz a segunda tentativa', async () => {
      const controller = new AbortController();
      const fetch = jest.fn(async () => http(503));
      const sleep = jest.fn(async () => controller.abort());
      const deps: GeminiDeps = { fetch, sleep, random: () => 0 };

      await expect(
        callGemini(request({ signal: controller.signal, retry: true }), deps),
      ).rejects.toMatchObject({ kind: 'aborted' });
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('timeout próprio continua sendo timeout (e retentável), não abort', async () => {
      const { fetch, deps } = setup(timeoutError(), ok(textBody));
      const controller = new AbortController();

      await callGemini(request({ signal: controller.signal, retry: true }), deps);

      expect(fetch).toHaveBeenCalledTimes(2);
    });
  });

  it('o erro não carrega corpo do provedor nem a chave', async () => {
    const { deps } = setup(http(500));
    const error = (await callGemini(request(), deps).catch((e: unknown) => e)) as Error;
    expect(error.message).toBe('gemini http 500');
    expect(JSON.stringify(error)).not.toContain(API_KEY);
    expect(error.message).not.toContain('segredo');
  });
});
