import { DiscordPublisher } from './discord.publisher';
import { InstagramPublisher } from './instagram.publisher';
import { LinePublisher } from './line.publisher';
import { NotionPublisher } from './notion.publisher';
import { PostizPublisher } from './postiz.publisher';
import { TelegramPublisher } from './telegram.publisher';
import { VkPublisher } from './vk.publisher';
import { WeChatPublisher } from './wechat.publisher';
import { WeiboPublisher } from './weibo.publisher';
import { egressDns } from '../../shared/http/egress-guard';
import { egressTransport } from '../../shared/http/safe-fetch';
import { WhatsAppPublisher } from './whatsapp.publisher';
import { XPublisher } from './x.publisher';
import { SocialPublisher } from './social-publisher.interface';

// QA: matriz independente (11 publishers x falhas de rede/HTTP/corpo) para a change
// make-sales-post-dispatch-retry-safe. Verifica contrato, classificação e vazamento.
const SECRET = 'SECRET-TOKEN-QA-123';
const THIRD_PARTY_BODY = 'THIRD-PARTY-BODY-QA';
const THIRD_PARTY_ERROR = 'THIRD-PARTY-ERROR-QA';

const publishers: Array<[string, SocialPublisher, Record<string, unknown>]> = [
  ['telegram', new TelegramPublisher(), { botToken: SECRET, chatId: '1' }],
  [
    'discord',
    new DiscordPublisher(),
    { webhookUrl: `https://discord.com/api/webhooks/1/${SECRET}` },
  ],
  ['whatsapp', new WhatsAppPublisher(), { phoneNumberId: '1', accessToken: SECRET, to: '5511' }],
  [
    'x',
    new XPublisher(),
    { consumerKey: 'ck', consumerSecret: SECRET, accessToken: 'at', accessTokenSecret: SECRET },
  ],
  ['instagram', new InstagramPublisher(), { igUserId: '1', accessToken: SECRET }],
  ['line', new LinePublisher(), { channelAccessToken: SECRET }],
  ['notion', new NotionPublisher(), { token: SECRET, parentPageId: 'p' }],
  ['postiz', new PostizPublisher(), { apiKey: SECRET, integrationId: 'i', type: 'x' }],
  ['vk', new VkPublisher(), { accessToken: SECRET }],
  ['wechat', new WeChatPublisher(), { appId: 'a', appSecret: SECRET, thumbMediaId: 't' }],
  ['weibo', new WeiboPublisher(), { accessToken: SECRET }],
];

const payload = { message: 'Oferta', imageUrl: 'https://img.test/a.png' };

// Sem DNS real nos testes: o guard de saída (#28) consulta o host da imagem do Weibo.
beforeEach(() => {
  jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '93.184.216.34' }]);
  // O transporte de URL do usuário (node:https) não existe em teste: os mocks de `fetch` continuam valendo.
  jest
    .spyOn(egressTransport, 'fetch')
    .mockImplementation((url, init) => fetch(url, { ...init, redirect: 'manual' } as RequestInit));
});

describe.each(publishers)('QA publisher %s', (_name, publisher, cred) => {
  const credential = JSON.stringify(cred);
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
  });
  afterEach(() => jest.restoreAllMocks());

  const expectNoLeak = (result: unknown) => {
    const text = JSON.stringify(result);
    for (const s of [SECRET, THIRD_PARTY_BODY, THIRD_PARTY_ERROR]) {
      expect(text).not.toContain(s);
    }
  };

  it.each([
    [
      'rejeição assíncrona',
      () => Promise.reject(new TypeError(`fetch failed ${THIRD_PARTY_ERROR} ${SECRET}`)),
    ],
    [
      'throw síncrono',
      () => {
        throw new Error(`${THIRD_PARTY_ERROR} ${SECRET}`);
      },
    ],
  ])('rede caída (%s): resolve success:false retryable, sem vazar', async (_l, impl) => {
    fetchSpy.mockImplementation(impl as never);
    const result = await publisher.publish(credential, payload);
    expect(result).toMatchObject({ success: false, retryable: true });
    expectNoLeak(result);
  });

  it.each([429, 500, 502, 503, 504, 599])('HTTP %d é retryable', async (status) => {
    fetchSpy.mockImplementation(async () => new Response(THIRD_PARTY_BODY, { status }));
    const result = await publisher.publish(credential, payload);
    expect(result.success).toBe(false);
    expect(result.retryable).toBe(true);
    expectNoLeak(result);
  });

  it.each([400, 401, 403, 404, 422])('HTTP %d é permanente', async (status) => {
    fetchSpy.mockImplementation(
      async () => new Response(JSON.stringify({ error: THIRD_PARTY_BODY }), { status }),
    );
    const result = await publisher.publish(credential, payload);
    expect(result.success).toBe(false);
    expect(result.retryable).not.toBe(true);
    expectNoLeak(result);
  });

  it.each([['nao-e-json'], [''], ['null'], ['123'], ['"str"'], ['{']])(
    'credencial %j: não lança nem vaza',
    async (bad) => {
      fetchSpy.mockResolvedValue(new Response('{}', { status: 200 }));
      const result = await publisher.publish(bad, payload);
      expect(typeof result.success).toBe('boolean');
      expectNoLeak(result);
    },
  );

  it('credencial não-JSON: success:false, não retryable, fetch não chamado', async () => {
    const result = await publisher.publish('nao-e-json', payload);
    expect(result.success).toBe(false);
    expect(result.retryable).not.toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('credencial objeto vazio / array: não lança', async () => {
    fetchSpy.mockImplementation(async () => new Response('{}', { status: 200 }));
    for (const c of ['{}', '[]']) {
      await expect(publisher.publish(c, payload)).resolves.toBeDefined();
    }
  });

  it('200 com corpo HTML ou vazio e json() que lança: não lança', async () => {
    const bodies = [
      () => new Response('<html>oops</html>', { status: 200 }),
      () => new Response('', { status: 200 }),
      () =>
        ({
          ok: true,
          status: 200,
          // Response real sempre rejeita (nunca lança de forma síncrona) ao ler o corpo.
          json: () => Promise.reject(new SyntaxError(THIRD_PARTY_ERROR)),
          blob: () => Promise.reject(new Error(THIRD_PARTY_ERROR)),
          text: () => Promise.reject(new Error(THIRD_PARTY_ERROR)),
        }) as unknown as Response,
    ];
    for (const make of bodies) {
      fetchSpy.mockImplementation(async () => make());
      const result = await publisher.publish(credential, payload);
      expect(typeof result.success).toBe('boolean');
      expectNoLeak(result);
    }
  });

  it('sem imageUrl: não lança sob erro de rede', async () => {
    fetchSpy.mockRejectedValue(new TypeError('fetch failed'));
    await expect(publisher.publish(credential, { message: 'só texto' })).resolves.toMatchObject({
      success: false,
    });
  });
});

describe('QA publishers: 2o passo de publishers multi-etapa', () => {
  afterEach(() => jest.restoreAllMocks());

  it('instagram: media_publish com 503 após container criado é retryable', async () => {
    const spy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'c1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response('x', { status: 503 }));
    const result = await new InstagramPublisher().publish(
      JSON.stringify({ igUserId: '1', accessToken: SECRET }),
      payload,
    );
    expect(spy).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ success: false, retryable: true });
  });

  it('wechat: rede cai no freepublish/submit é retryable e sem vazar', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: SECRET }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ media_id: 'm' }), { status: 200 }))
      .mockRejectedValueOnce(new TypeError(THIRD_PARTY_ERROR));
    const result = await new WeChatPublisher().publish(
      JSON.stringify({ appId: 'a', appSecret: SECRET, thumbMediaId: 't' }),
      payload,
    );
    expect(result).toMatchObject({ success: false, retryable: true });
    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(JSON.stringify(result)).not.toContain(THIRD_PARTY_ERROR);
  });

  it('wechat: errcode com HTTP 200 é permanente com mensagem fixa', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 't' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ media_id: 'm' }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ errcode: 40001, errmsg: THIRD_PARTY_BODY }), { status: 200 }),
      );
    const result = await new WeChatPublisher().publish(
      JSON.stringify({ appId: 'a', appSecret: 's', thumbMediaId: 't' }),
      payload,
    );
    expect(result.success).toBe(false);
    expect(result.retryable).not.toBe(true);
    expect(result.errorMessage).not.toContain(THIRD_PARTY_BODY);
    expect(result.errorMessage).toBe('WeChat recusou a publicação');
  });

  it('vk/weibo: erro de aplicação com HTTP 200 é falha permanente e mensagem fixa', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: THIRD_PARTY_BODY, error_msg: THIRD_PARTY_BODY }), {
          status: 200,
        }),
    );
    const vk = await new VkPublisher().publish(JSON.stringify({ accessToken: 't' }), payload);
    const weibo = await new WeiboPublisher().publish(JSON.stringify({ accessToken: 't' }), payload);
    for (const r of [vk, weibo]) {
      expect(r.success).toBe(false);
      expect(r.retryable).not.toBe(true);
      expect(r.errorMessage).not.toContain(THIRD_PARTY_BODY);
    }
    expect(vk.errorMessage).toBe('VK recusou a publicação');
    expect(weibo.errorMessage).toBe('Weibo recusou a publicação');
  });

  it('postiz: 200 com corpo não-JSON ou [] retorna success:false', async () => {
    const spy = jest.spyOn(global, 'fetch');
    for (const body of ['<html>', '[]', '']) {
      spy.mockResolvedValueOnce(new Response(body, { status: 200 }));
      const r = await new PostizPublisher().publish(
        JSON.stringify({ apiKey: 'k', integrationId: 'i', type: 'x' }),
        payload,
      );
      expect(r.success).toBe(false);
      expect(r.retryable).not.toBe(true);
    }
  });

  it('postiz: baseUrl inválida não lança', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('Invalid URL'));
    await expect(
      new PostizPublisher().publish(
        JSON.stringify({ apiKey: 'k', integrationId: 'i', type: 'x', baseUrl: 'não é url' }),
        payload,
      ),
    ).resolves.toMatchObject({ success: false });
  });
});

// Rodada 2: credencial com campos de tipo errado / ausentes nunca lança (nem fora do safeFetch).
describe.each(publishers)(
  'QA2 publisher %s: credencial com campos malformados',
  (_n, publisher, cred) => {
    afterEach(() => jest.restoreAllMocks());

    const variants: Array<[string, Record<string, unknown>]> = [
      ['campos numéricos', Object.fromEntries(Object.keys(cred).map((k) => [k, 123]))],
      ['campos null', Object.fromEntries(Object.keys(cred).map((k) => [k, null]))],
      ['campos objeto', Object.fromEntries(Object.keys(cred).map((k) => [k, { a: 1 }]))],
      ['campos array', Object.fromEntries(Object.keys(cred).map((k) => [k, ['x']]))],
      ['campos string vazia', Object.fromEntries(Object.keys(cred).map((k) => [k, '']))],
      ['sem nenhum campo', {}],
      ...Object.keys(cred).map((k): [string, Record<string, unknown>] => [
        `sem ${k}`,
        Object.fromEntries(Object.entries(cred).filter(([key]) => key !== k)),
      ]),
    ];

    it.each(variants)('%s: resolve sem lançar', async (_l, bad) => {
      jest
        .spyOn(global, 'fetch')
        .mockImplementation(async () => new Response('{}', { status: 200 }));
      const result = await publisher.publish(JSON.stringify(bad), payload);
      expect(typeof result.success).toBe('boolean');
    });

    it.each(variants)('%s com rede caída: resolve sem lançar', async (_l, bad) => {
      jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
      const result = await publisher.publish(JSON.stringify(bad), payload);
      expect(result.success).toBe(false);
    });
  },
);

describe('QA2 correções da rodada 2', () => {
  afterEach(() => jest.restoreAllMocks());
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

  it.each([
    'nao-e-url',
    'localhost:3000',
    'ftp://x.test',
    '',
    'javascript:alert(1)',
    'file:///etc/passwd',
  ])('postiz baseUrl %j: credencial inválida, sem fetch, sem retryable', async (baseUrl) => {
    const spy = jest.spyOn(global, 'fetch');
    const r = await new PostizPublisher().publish(
      JSON.stringify({ apiKey: 'k', integrationId: 'i', type: 'x', baseUrl }),
      payload,
    );
    expect(r).toEqual({ success: false, errorMessage: 'Credencial de Postiz inválida' });
    expect(spy).not.toHaveBeenCalled();
  });

  // #28: self-hosted só em https público; http://localhost virou credencial inválida (ver postiz.publisher.spec.ts).
  it('postiz baseUrl https pública (com barra final) chama fetch na URL certa', async () => {
    const spy = jest.spyOn(global, 'fetch').mockResolvedValue(json([{ postId: 'p' }]));
    const r = await new PostizPublisher().publish(
      JSON.stringify({
        apiKey: 'k',
        integrationId: 'i',
        type: 'x',
        baseUrl: 'https://postiz.example:5000/api/',
      }),
      payload,
    );
    expect(r.success).toBe(true);
    expect(String(spy.mock.calls[0][0])).toBe('https://postiz.example:5000/api/posts');
  });

  const goodX = { consumerKey: 'a', consumerSecret: 'b', accessToken: 'c', accessTokenSecret: 'd' };
  it.each(Object.keys(goodX))(
    'x: %s ausente / não-string / vazio => credencial inválida sem fetch',
    async (field) => {
      const spy = jest.spyOn(global, 'fetch');
      for (const v of [undefined, 1, null, {}, [], '', false]) {
        const cred = { ...goodX, [field]: v };
        const r = await new XPublisher().publish(JSON.stringify(cred), payload);
        expect(r).toEqual({ success: false, errorMessage: 'Credencial de X inválida' });
      }
      expect(spy).not.toHaveBeenCalled();
    },
  );

  it('x: credencial completa assina e publica', async () => {
    // Resposta real de POST /2/tweets: o post criado, com `data.id` (é isso que confirma a publicação).
    const spy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(json({ data: { id: '1445880548472328192', text: 'oferta' } }, 201));
    const r = await new XPublisher().publish(JSON.stringify(goodX), payload);
    expect(r.success).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('wechat: 200 sem access_token / sem media_id => recusa permanente; 5xx => retryable', async () => {
    const cred = JSON.stringify({ appId: 'a', appSecret: 's', thumbMediaId: 't' });
    const spy = jest.spyOn(global, 'fetch');
    spy.mockResolvedValueOnce(json({ errcode: 40013, errmsg: THIRD_PARTY_BODY }));
    let r = await new WeChatPublisher().publish(cred, payload);
    expect(r).toEqual({ success: false, errorMessage: 'WeChat recusou a publicação' });
    expect(spy).toHaveBeenCalledTimes(1);

    spy.mockReset();
    spy
      .mockResolvedValueOnce(json({ access_token: 't' }))
      .mockResolvedValueOnce(json({ errcode: 1, errmsg: THIRD_PARTY_BODY }));
    r = await new WeChatPublisher().publish(cred, payload);
    expect(r).toEqual({ success: false, errorMessage: 'WeChat recusou a publicação' });
    expect(spy).toHaveBeenCalledTimes(2);

    for (const step of [1, 2]) {
      spy.mockReset();
      spy.mockResolvedValueOnce(step === 1 ? json({}, 503) : json({ access_token: 't' }));
      if (step === 2) spy.mockResolvedValueOnce(json({}, 502));
      r = await new WeChatPublisher().publish(cred, payload);
      expect(r).toMatchObject({ success: false, retryable: true });
    }

    spy.mockReset();
    spy.mockResolvedValueOnce(json({}, 401));
    r = await new WeChatPublisher().publish(cred, payload);
    expect(r.success).toBe(false);
    expect(r.retryable).not.toBe(true);
    expect(r.errorMessage).toBe('WeChat respondeu 401');
  });

  it('vk/weibo: !ok segue httpFailure (401 permanente, 503 retryable) mesmo com corpo de erro', async () => {
    for (const P of [VkPublisher, WeiboPublisher]) {
      const spy = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(json({ error: THIRD_PARTY_BODY }, 401));
      let r = await new P().publish(JSON.stringify({ accessToken: 't' }), { message: 'm' });
      expect(r.errorMessage).toMatch(/respondeu 401$/);
      expect(r.retryable).not.toBe(true);
      spy.mockResolvedValue(json({ error: THIRD_PARTY_BODY }, 503));
      r = await new P().publish(JSON.stringify({ accessToken: 't' }), { message: 'm' });
      expect(r).toMatchObject({ success: false, retryable: true });
      jest.restoreAllMocks();
    }
  });
});
