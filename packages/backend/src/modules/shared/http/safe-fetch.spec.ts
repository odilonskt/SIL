import { EgressBlockedError, egressDns } from './egress-guard';
import { fetchWithTimeout } from './fetch-with-timeout';
import { egressTransport, guardedLookup, nodeHttpsFetch } from './safe-fetch';

type LookupResult = { err: unknown; address: unknown; family?: number };
const lookupOnce = (host: string, all = false): Promise<LookupResult> =>
  new Promise((resolve) => {
    guardedLookup(
      host,
      { all } as never,
      ((err: unknown, address: unknown, family?: number) =>
        resolve({ err, address, family })) as never,
    );
  });

describe('safe-fetch: egress contra SSRF (#808)', () => {
  afterEach(() => jest.restoreAllMocks());

  describe('IP literal recusado antes de abrir o socket', () => {
    it.each([
      ['127.0.0.1', 'https://127.0.0.1/'],
      ['metadata da nuvem', 'https://169.254.169.254/latest/meta-data/'],
      ['10.x', 'https://10.1.2.3/'],
      ['192.168.x', 'https://192.168.0.1/'],
      ['::1', 'https://[::1]/'],
      ['IPv4 mapeado em IPv6 (loopback)', 'https://[::ffff:127.0.0.1]/'],
      ['IPv4 mapeado em IPv6 (metadata)', 'https://[::ffff:169.254.169.254]/'],
      ['IPv4 em decimal (2130706433)', 'https://2130706433/'],
      ['fc00::/7', 'https://[fd00::1]/'],
    ])('%s', async (_name, url) => {
      await expect(nodeHttpsFetch(new URL(url))).rejects.toBeInstanceOf(EgressBlockedError);
    });

    it('recusa http, credencial na URL e corpo de tipo não suportado', async () => {
      await expect(nodeHttpsFetch(new URL('http://example.com/'))).rejects.toBeInstanceOf(
        EgressBlockedError,
      );
      await expect(nodeHttpsFetch(new URL('https://u:p@example.com/'))).rejects.toBeInstanceOf(
        EgressBlockedError,
      );
      await expect(
        nodeHttpsFetch(new URL('https://example.com/'), { body: {} as never }),
      ).rejects.toBeInstanceOf(TypeError);
    });
  });

  describe('validação no lookup da conexão (anti-rebinding)', () => {
    it('host que resolve para IP interno: a conexão nem começa', async () => {
      jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '10.0.0.7' }]);

      await expect(nodeHttpsFetch(new URL('https://evil.example/'))).rejects.toBeInstanceOf(
        EgressBlockedError,
      );
    });

    it('host que troca de IP: cada conexão revalida e a segunda (interna) é recusada', async () => {
      jest
        .spyOn(egressDns, 'lookup')
        .mockResolvedValueOnce([{ address: '93.184.216.34' }])
        .mockResolvedValue([{ address: '169.254.169.254' }]);

      const first = await lookupOnce('rebind.example');
      const second = await lookupOnce('rebind.example');

      expect(first.err).toBeNull();
      expect(first.address).toBe('93.184.216.34'); // o socket conecta no IP que passou na validação
      expect(first.family).toBe(4);
      expect(second.err).toBeInstanceOf(EgressBlockedError);
    });

    it('um único endereço proibido na resposta recusa o host inteiro (all: true)', async () => {
      jest
        .spyOn(egressDns, 'lookup')
        .mockResolvedValue([{ address: '93.184.216.34' }, { address: '::ffff:10.0.0.1' }]);

      expect((await lookupOnce('mixed.example', true)).err).toBeInstanceOf(EgressBlockedError);
    });

    it('endereços públicos voltam no formato pedido (all: true)', async () => {
      jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '2606:2800:220:1::1' }]);

      const result = await lookupOnce('ok.example', true);

      expect(result.err).toBeNull();
      expect(result.address).toEqual([{ address: '2606:2800:220:1::1', family: 6 }]);
    });

    it('host que não resolve vira EgressBlockedError, sem vazar o erro de DNS', async () => {
      jest.spyOn(egressDns, 'lookup').mockRejectedValue(new Error('ENOTFOUND secret.internal'));

      const { err } = await lookupOnce('nada.example');

      expect(err).toBeInstanceOf(EgressBlockedError);
      expect(String((err as Error).message)).not.toContain('secret.internal');
    });
  });

  describe('fetchWithTimeout', () => {
    it("egress 'public-only' usa o transporte seguro, com teto de bytes e sem o fetch global", async () => {
      const global = jest.spyOn(globalThis, 'fetch');
      const transport = jest
        .spyOn(egressTransport, 'fetch')
        .mockResolvedValue(
          new Response(null, { status: 302, headers: { location: 'http://10.0.0.1/' } }),
        );

      const response = await fetchWithTimeout('https://example.com/x', {
        egress: 'public-only',
        maxBytes: 1000,
      });

      expect(response.status).toBe(302); // 302 volta como está: quem segue revalida cada salto
      expect(global).not.toHaveBeenCalled();
      expect(transport.mock.calls[0]![1]).toMatchObject({ maxBytes: 1000 });
    });

    it.each(['http://example.com/', 'https://user:pw@example.com/', 'ftp://example.com/', 'x'])(
      'recusa URL fora de https sem credencial (%s), com ou sem egress',
      async (url) => {
        const global = jest.spyOn(globalThis, 'fetch');

        await expect(fetchWithTimeout(url)).rejects.toBeInstanceOf(EgressBlockedError);
        await expect(fetchWithTimeout(url, { egress: 'public-only' })).rejects.toBeInstanceOf(
          EgressBlockedError,
        );
        expect(global).not.toHaveBeenCalled();
      },
    );
  });
});
