import {
  DEFAULT_FETCH_TIMEOUT_MS,
  configureFetchTimeout,
  fetchWithTimeout,
} from './fetch-with-timeout';

describe('fetchWithTimeout', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    jest.useRealTimers();
  });

  it('aborta a chamada quando o destino nunca responde', async () => {
    fetchSpy.mockImplementation(() => new Promise(() => {}));

    const result = fetchWithTimeout('https://api.telegram.org/x', undefined, 1000);
    const assertion = expect(result).rejects.toBeDefined();

    await jest.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('resolve normalmente quando a resposta chega antes do limite', async () => {
    const response = new Response('ok', { status: 200 });
    fetchSpy.mockImplementation(() => Promise.resolve(response));

    const result = await fetchWithTimeout('https://api.telegram.org/x', undefined, 1000);

    expect(result).toBe(response);
  });

  it('usa o timeout configurado via configureFetchTimeout quando o chamador não passa timeoutMs', async () => {
    fetchSpy.mockImplementation(() => new Promise(() => {}));
    configureFetchTimeout(2000);

    try {
      const result = fetchWithTimeout('https://api.telegram.org/x');
      const assertion = expect(result).rejects.toBeDefined();

      await jest.advanceTimersByTimeAsync(2000);
      await assertion;
    } finally {
      configureFetchTimeout(DEFAULT_FETCH_TIMEOUT_MS);
    }
  });

  it('combina o signal do chamador com o do helper: o abort do chamador funciona antes do timeout', async () => {
    fetchSpy.mockImplementation(() => new Promise(() => {}));
    const controller = new AbortController();

    const result = fetchWithTimeout(
      'https://api.telegram.org/x',
      { signal: controller.signal },
      10_000,
    );
    const assertion = expect(result).rejects.toBeDefined();

    await jest.advanceTimersByTimeAsync(100);
    controller.abort();
    await assertion;

    // o fetch nativo recebeu um signal (combinado), não o signal original do chamador
    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.signal).toBeDefined();
    expect(init?.signal).not.toBe(controller.signal);
  });

  it('sem signal do chamador, o timeout interno do helper ainda aborta a chamada', async () => {
    fetchSpy.mockImplementation(() => new Promise(() => {}));

    const result = fetchWithTimeout('https://api.telegram.org/x', {}, 500);
    const assertion = expect(result).rejects.toBeDefined();

    await jest.advanceTimersByTimeAsync(500);
    await assertion;
  });

  it.each([
    ['host fora da lista de APIs oficiais', 'https://exemplo.invalido/x'],
    ['loopback', 'https://127.0.0.1/x'],
    ['metadata da nuvem', 'https://169.254.169.254/latest/meta-data'],
    ['IPv6 loopback', 'https://[::1]/x'],
    ['http puro', 'http://api.telegram.org/x'],
    ['credencial embutida', 'https://u:p@api.telegram.org/x'],
    ['porta fora do padrão', 'https://api.telegram.org:8443/x'],
    ['subdomínio parecido', 'https://api.telegram.org.evil.example/x'],
    ['URL inválida', 'não é url'],
  ])('recusa %s sem chamar fetch', async (_label, url) => {
    await expect(fetchWithTimeout(url)).rejects.toThrow(/Destino de saída recusado/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
