import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { egressDns } from '../../shared/http/egress-guard';
import { egressTransport } from '../../shared/http/safe-fetch';
import { WeiboPublisher } from './weibo.publisher';

describePublisherContract(
  'WeiboPublisher',
  () => new WeiboPublisher(),
  JSON.stringify({ accessToken: 'tok' }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: { body: '{"idstr":"4297000000000000","text":"oferta"}' },
  },
);

describe('WeiboPublisher: imagem do post (#28)', () => {
  const publish = (imageUrl: string) =>
    new WeiboPublisher().publish(JSON.stringify({ accessToken: 'tok' }), {
      message: 'oferta',
      imageUrl,
    });
  const shareOk = () => new Response('{"idstr":"1"}', { status: 200 });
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

  const sentPic = () => (fetchSpy.mock.calls.at(-1)?.[1]?.body as FormData).get('pic');

  it.each([
    'https://169.254.169.254/latest/meta-data/iam/security-credentials/role',
    'http://img.example/a.png',
    'https://127.0.0.1/a.png',
  ])('URL interna ou sem https (%s): não busca a imagem e publica sem ela', async (imageUrl) => {
    fetchSpy.mockResolvedValue(shareOk());

    await expect(publish(imageUrl)).resolves.toEqual({ success: true });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(sentPic()).toBeNull();
  });

  it('host público cujo DNS aponta para a rede interna: não busca a imagem', async () => {
    lookupSpy.mockResolvedValue([{ address: '10.0.0.7' }]);
    fetchSpy.mockResolvedValue(shareOk());

    await publish('https://img.example/a.png');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('image/png público entra como pic, sem seguir redirecionamento', async () => {
    fetchSpy
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }),
      )
      .mockResolvedValueOnce(shareOk());

    await expect(publish('https://img.example/a.png')).resolves.toEqual({ success: true });

    expect(fetchSpy.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
    expect(sentPic()).toBeInstanceOf(Blob);
  });

  it.each([
    ['text/html', new Response('<html>', { headers: { 'content-type': 'text/html' } })],
    [
      'acima de 5 MiB',
      new Response(new Uint8Array(5 * 1024 * 1024 + 1), {
        headers: { 'content-type': 'image/png' },
      }),
    ],
    ['3xx', new Response(null, { status: 302, headers: { location: 'http://10.0.0.1/' } })],
  ])('resposta %s: publica sem imagem', async (_caso, imageResponse) => {
    fetchSpy.mockResolvedValueOnce(imageResponse).mockResolvedValueOnce(shareOk());

    await expect(publish('https://img.example/a.png')).resolves.toEqual({ success: true });

    expect(sentPic()).toBeNull();
  });
});
