import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { LinePublisher } from './line.publisher';

describePublisherContract(
  'LinePublisher',
  () => new LinePublisher(),
  JSON.stringify({ channelAccessToken: 'tok' }),
);

describe('LinePublisher: limitação conhecida da confirmação (#97)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  // O broadcast do LINE responde 200 com um objeto vazio (sem id) e a doc cita 200 sem envio: não há campo para
  // exigir. Se a API passar a devolver um identificador, troque este teste por uma exigência de confirmação.
  it('200 com objeto vazio é sucesso, porque a API não devolve um identificador para conferir', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));

    await expect(
      new LinePublisher().publish(JSON.stringify({ channelAccessToken: 'tok' }), {
        message: 'oferta',
      }),
    ).resolves.toEqual({ success: true });
  });
});
