import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { InstagramPublisher } from './instagram.publisher';

describePublisherContract(
  'InstagramPublisher',
  () => new InstagramPublisher(),
  JSON.stringify({ igUserId: '1', accessToken: 'tok' }),
  { message: 'oferta', imageUrl: 'https://img.example/a.png' },
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: { body: '{"id":"17920238422030506"}' },
  },
);

describe('InstagramPublisher: confirmação do passo final media_publish (#97)', () => {
  const credential = JSON.stringify({ igUserId: '1', accessToken: 'tok' });
  const payload = { message: 'oferta', imageUrl: 'https://img.example/a.png' };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['{}', '{}'],
    ['HTML de gateway', '<html>ok</html>'],
    ['null', 'null'],
  ])(
    'container criado, mas media_publish responde 200 com %s: não confirma, sem retry',
    async (_nome, body) => {
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(new Response('{"id":"container-1"}', { status: 200 }))
        .mockResolvedValueOnce(new Response(body, { status: 200 }));

      const result = await new InstagramPublisher().publish(credential, payload);

      expect(result).toMatchObject({ success: false });
      expect(result.retryable).not.toBe(true);
    },
  );

  it('container criado e media_publish devolve o id da mídia: sucesso', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('{"id":"container-1"}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"id":"17920238422030506"}', { status: 200 }));

    await expect(new InstagramPublisher().publish(credential, payload)).resolves.toEqual({
      success: true,
    });
  });
});
