import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { egressDns } from '../../shared/http/egress-guard';
import { egressTransport } from '../../shared/http/safe-fetch';
import { PostizPublisher } from './postiz.publisher';

describePublisherContract(
  'PostizPublisher',
  () => new PostizPublisher(),
  JSON.stringify({ apiKey: 'k', integrationId: 'i', type: 'x' }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: { body: '[{"postId":"p1","integration":"i"}]' },
  },
);

describe('PostizPublisher (baseUrl inválida)', () => {
  it.each([
    'nao-e-url',
    'localhost:3000',
    'ftp://x.example',
    `https://x.example/${'a'.repeat(2048)}`,
  ])('baseUrl %j: falha permanente sem chamar fetch', async (baseUrl) => {
    const fetchSpy = jest.spyOn(global, 'fetch');

    const result = await new PostizPublisher().publish(
      JSON.stringify({ apiKey: 'k', integrationId: 'i', type: 'x', baseUrl }),
      { message: 'oferta' },
    );

    expect(result).toMatchObject({ success: false });
    expect(result.retryable).not.toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe('PostizPublisher: baseUrl self-hosted (#28)', () => {
  const publish = (baseUrl: string) =>
    new PostizPublisher().publish(
      JSON.stringify({ apiKey: 'k', integrationId: 'i', type: 'x', baseUrl }),
      { message: 'oferta' },
    );
  let fetchSpy: jest.SpyInstance;
  let lookupSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
    lookupSpy = jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '93.184.216.34' }]);
    // O transporte de URL do usuário (node:https) não existe em teste: os mocks de `fetch` continuam valendo.
    jest
      .spyOn(egressTransport, 'fetch')
      .mockImplementation((url, init) =>
        fetch(url, { ...init, redirect: 'manual' } as RequestInit),
      );
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    lookupSpy.mockRestore();
  });

  it.each(['https://169.254.169.254', 'https://10.0.0.5/api', 'http://postiz.example'])(
    'baseUrl %s: credencial inválida sem chamar fetch',
    async (baseUrl) => {
      const result = await publish(baseUrl);

      expect(result).toMatchObject({ success: false });
      expect(result.retryable).not.toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );

  it('baseUrl com exatamente 2048 caracteres passa da checagem de tamanho; 2049 não', async () => {
    const pad = (n: number) =>
      'https://postiz.example/' + 'a'.repeat(n - 'https://postiz.example/'.length);
    fetchSpy.mockResolvedValue({ status: 200, text: async () => '[]', headers: new Headers() });

    await publish(pad(2048));
    expect(fetchSpy).toHaveBeenCalled();

    fetchSpy.mockClear();
    await expect(publish(pad(2049))).resolves.toMatchObject({ success: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('host cujo DNS aponta para a rede interna é recusado', async () => {
    lookupSpy.mockResolvedValue([{ address: '192.168.0.10' }]);

    await expect(publish('https://postiz.example')).resolves.toMatchObject({ success: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('host público vai ao fetch sem seguir redirecionamento', async () => {
    fetchSpy.mockResolvedValue(
      new Response('[{"postId":"p1","integration":"i"}]', { status: 200 }),
    );

    await expect(publish('https://postiz.example/public/v1')).resolves.toMatchObject({
      success: true,
    });
    expect(String(fetchSpy.mock.calls[0][0])).toBe('https://postiz.example/public/v1/posts');
    expect(fetchSpy.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
  });
});
