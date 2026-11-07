import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { WeChatPublisher } from './wechat.publisher';

describePublisherContract(
  'WeChatPublisher',
  () => new WeChatPublisher(),
  JSON.stringify({ appId: 'a', appSecret: 's', thumbMediaId: 't' }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: {
      body: '{"access_token":"t","media_id":"m","errcode":0,"publish_id":"100000001"}',
    },
  },
);

describe('WeChatPublisher: confirmação do passo final freepublish/submit (#97)', () => {
  const credential = JSON.stringify({ appId: 'a', appSecret: 's', thumbMediaId: 't' });

  const stubFlow = (submitBody: string) =>
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('{"access_token":"tok"}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"media_id":"draft-1"}', { status: 200 }))
      .mockResolvedValueOnce(new Response(submitBody, { status: 200 }));

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['{}', '{}'],
    ['errcode 0 sem publish_id', '{"errcode":0,"errmsg":"ok"}'],
    ['HTML de gateway', '<html>ok</html>'],
  ])(
    'rascunho criado, mas o envio responde 200 com %s: não confirma, sem retry',
    async (_nome, body) => {
      stubFlow(body);

      const result = await new WeChatPublisher().publish(credential, { message: 'oferta' });

      expect(result).toMatchObject({ success: false });
      expect(result.retryable).not.toBe(true);
    },
  );

  it('o envio devolve o publish_id da tarefa: sucesso', async () => {
    stubFlow('{"errcode":0,"errmsg":"ok","publish_id":"100000001"}');

    await expect(new WeChatPublisher().publish(credential, { message: 'oferta' })).resolves.toEqual(
      { success: true },
    );
  });
});
