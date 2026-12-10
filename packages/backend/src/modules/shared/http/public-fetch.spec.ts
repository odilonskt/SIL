import { EventEmitter } from 'node:events';
import * as https from 'node:https';
import { Readable } from 'node:stream';
import { egressDns } from './egress-guard';
import { fetchPublic, guardedLookup, publicTransport } from './public-fetch';

jest.mock('node:https', () => {
  const actual = jest.requireActual('node:https');
  return { ...actual, request: jest.fn((...args: unknown[]) => actual.request(...args)) };
});

const PUBLIC_IP = '93.184.216.34';

describe('fetchPublic (SSRF, alerta #19)', () => {
  let lookupSpy: jest.SpyInstance;

  beforeEach(() => {
    lookupSpy = jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: PUBLIC_IP }]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    (https.request as unknown as jest.Mock).mockClear();
  });

  it.each([
    ['loopback', 'https://127.0.0.1/x'],
    ['rede privada 10.x', 'https://10.0.0.5/x'],
    ['rede privada 192.168.x', 'https://192.168.1.1/x'],
    ['metadata da nuvem', 'https://169.254.169.254/latest/meta-data'],
    ['IPv6 loopback', 'https://[::1]/x'],
    ['IPv4 mapeado em IPv6', 'https://[::ffff:127.0.0.1]/x'],
    ['http puro', 'http://exemplo.com/x'],
    ['credencial embutida', 'https://u:p@exemplo.com/x'],
  ])('recusa %s antes de abrir conexão', async (_label, url) => {
    const transport = jest.spyOn(publicTransport, 'fetch');
    await expect(fetchPublic(url)).rejects.toThrow(/Destino de saída recusado/);
    expect(transport).not.toHaveBeenCalled();
  });

  it('recusa host cujo DNS resolve para IP privado (inclusive se só um dos IPs for privado)', async () => {
    lookupSpy.mockResolvedValue([{ address: PUBLIC_IP }, { address: '10.0.0.7' }]);
    const transport = jest.spyOn(publicTransport, 'fetch');
    await expect(fetchPublic('https://interno.exemplo.com/x')).rejects.toThrow(/recusado/);
    expect(transport).not.toHaveBeenCalled();
  });

  it('DNS rebinding: IP público na validação e privado na conexão não chega a conectar', async () => {
    lookupSpy.mockReset();
    lookupSpy
      .mockResolvedValueOnce([{ address: PUBLIC_IP }]) // validação prévia
      .mockResolvedValueOnce([{ address: '127.0.0.1' }]); // lookup da própria conexão
    await expect(fetchPublic('https://rebinding.exemplo.com/x')).rejects.toThrow(/recusado/);
    expect(lookupSpy).toHaveBeenCalledTimes(2);
  });

  it('guardedLookup só entrega endereços validados e recusa a lista com IP reservado', async () => {
    const run = (options: object) =>
      new Promise<unknown[]>((resolve) => {
        guardedLookup('h.exemplo.com', options, (...args) => resolve(args));
      });
    expect(await run({ all: true })).toEqual([null, [{ address: PUBLIC_IP, family: 4 }]]);
    expect(await run({})).toEqual([null, PUBLIC_IP, 4]);

    lookupSpy.mockResolvedValue([{ address: PUBLIC_IP }, { address: '169.254.169.254' }]);
    const [error] = await run({ all: true });
    expect((error as Error).name).toBe('EgressBlockedError');
  });

  it('nunca segue redirecionamento: devolve o 3xx e pede redirect manual ao transporte', async () => {
    const redirect = new Response(null, {
      status: 302,
      headers: { location: 'https://127.0.0.1/interno' },
    });
    const transport = jest.spyOn(publicTransport, 'fetch').mockResolvedValue(redirect);

    const response = await fetchPublic('https://exemplo.com/a', { redirect: 'follow' });

    expect(response.status).toBe(302);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
  });

  describe('transporte https', () => {
    const fakeRequest = (chunks: Buffer[], status = 200, headers = {}) =>
      (https.request as unknown as jest.Mock).mockImplementationOnce(((
        _url: unknown,
        options: unknown,
        cb: unknown,
      ) => {
        const req = new EventEmitter() as EventEmitter & { end: () => void };
        req.end = () => {
          const res = Object.assign(Readable.from(chunks), {
            statusCode: status,
            statusMessage: 'x',
            headers: { 'content-type': 'text/plain', ...headers },
          });
          (cb as (r: unknown) => void)(res);
        };
        (fakeRequest as unknown as { options: unknown }).options = options;
        return req;
      }) as never);

    it('liga o lookup validado à conexão e entrega o corpo', async () => {
      fakeRequest([Buffer.from('ola')]);
      const response = await fetchPublic('https://exemplo.com/a');
      expect(await response.text()).toBe('ola');
      expect((fakeRequest as unknown as { options: { lookup: unknown } }).options.lookup).toBe(
        guardedLookup,
      );
    });

    it('corta a resposta que passa do limite de bytes', async () => {
      fakeRequest([Buffer.from('0123456789'), Buffer.from('0123456789')]);
      const response = await fetchPublic('https://exemplo.com/a', {}, { maxBytes: 15 });
      await expect(response.text()).rejects.toThrow();
    });

    it('recusa de cara quando o content-length declarado passa do limite', async () => {
      fakeRequest([Buffer.from('x')], 200, { 'content-length': '999' });
      await expect(fetchPublic('https://exemplo.com/a', {}, { maxBytes: 15 })).rejects.toThrow();
    });
  });
});
