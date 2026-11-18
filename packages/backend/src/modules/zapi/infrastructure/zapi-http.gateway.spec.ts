import { ZapiHttpGateway, toImageDataUrl } from './zapi-http.gateway';

const auth = { channelId: 'CHANNEL0001', secretKey: 'sk_live-0123456789abcdef' };
const credential = {
  ...auth,
  groupId: '120363019502650977-group',
  adminDeclaredAt: '2026-11-18T12:00:00Z',
};
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk';

function respond(status: number, body: unknown) {
  return jest
    .spyOn(global, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

describe('ZapiHttpGateway (Omni Z-API)', () => {
  const gateway = new ZapiHttpGateway();
  afterEach(() => jest.restoreAllMocks());

  it('chama só o host do Omni, com a Secret Key como Bearer', async () => {
    const fetchMock = respond(200, { type: 'Z_API_WHATSAPP', whatsappConnected: true });
    await gateway.channelStatus(auth);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://api.omni.z-api.io/v1/channels/CHANNEL0001');
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${auth.secretKey}`,
    );
  });

  describe('channelStatus', () => {
    it('conectado, com número e tipo QR', async () => {
      respond(200, {
        type: 'Z_API_WHATSAPP',
        whatsappConnected: true,
        phoneConnected: true,
        phoneNumberConnected: '+55 (31) 99999-0000',
      });
      expect(await gateway.channelStatus(auth)).toEqual({
        ok: true,
        data: { connected: true, phone: '5531999990000', isQrWhatsapp: true },
      });
    });

    it('whatsapp desconectado ou celular offline não conta como conectado', async () => {
      respond(200, { type: 'Z_API_WHATSAPP', whatsappConnected: false });
      expect(await gateway.channelStatus(auth)).toMatchObject({ data: { connected: false } });
      respond(200, { type: 'Z_API_WHATSAPP', whatsappConnected: true, phoneConnected: false });
      expect(await gateway.channelStatus(auth)).toMatchObject({ data: { connected: false } });
    });

    it('canal de outro tipo (ex.: API oficial) não é WhatsApp por QR', async () => {
      respond(200, { type: 'META_WHATSAPP', whatsappConnected: true });
      expect(await gateway.channelStatus(auth)).toMatchObject({ data: { isQrWhatsapp: false } });
    });

    it('401 vira unauthorized, 404 not_found, 500 http com o status', async () => {
      respond(401, {});
      expect(await gateway.channelStatus(auth)).toEqual({
        ok: false,
        reason: 'unauthorized',
        status: 401,
      });
      respond(404, {});
      expect(await gateway.channelStatus(auth)).toEqual({
        ok: false,
        reason: 'not_found',
        status: 404,
      });
      respond(500, {});
      expect(await gateway.channelStatus(auth)).toEqual({ ok: false, reason: 'http', status: 500 });
    });

    it('falha de rede vira network', async () => {
      jest.spyOn(global, 'fetch').mockRejectedValue(new Error('boom'));
      expect(await gateway.channelStatus(auth)).toEqual({ ok: false, reason: 'network' });
    });
  });

  describe('pairingQr', () => {
    it('chama zapi/qr-code/image e devolve o QR como data URL', async () => {
      const fetchMock = respond(200, { qrcode: PNG, connected: false });
      expect(await gateway.pairingQr(auth)).toEqual({ ok: true, data: { imageDataUrl: PNG } });
      expect(String(fetchMock.mock.calls[0][0])).toMatch(
        /\/channels\/CHANNEL0001\/zapi\/qr-code\/image$/,
      );
    });

    it('já conectado: sem QR', async () => {
      respond(200, { connected: true });
      expect(await gateway.pairingQr(auth)).toEqual({ ok: true, data: { imageDataUrl: null } });
    });

    it('valor que não é imagem (ex.: javascript:) é resposta inesperada', async () => {
      respond(200, { qrcode: 'javascript:alert(1)', connected: false });
      expect(await gateway.pairingQr(auth)).toEqual({ ok: false, reason: 'unexpected' });
    });
  });

  describe('sendToGroup', () => {
    it('texto: POST /messages com recipient.identifier = grupo; id da mensagem confirma', async () => {
      const fetchMock = respond(200, { messageId: 'ABC123' });
      const result = await gateway.sendToGroup(credential, { text: 'oferta' });
      expect(result).toEqual({ ok: true, data: { messageId: 'ABC123' } });
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe('https://api.omni.z-api.io/v1/channels/CHANNEL0001/messages');
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toEqual({
        recipient: { identifier: credential.groupId },
        content: { type: 'TEXT', body: { message: 'oferta' } },
      });
    });

    it('imagem: attachments com url e a mensagem vira legenda', async () => {
      const fetchMock = respond(200, { messageId: 'ABC123' });
      await gateway.sendToGroup(credential, {
        text: 'legenda',
        imageUrl: 'https://img.example/a.png',
      });
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).content).toEqual({
        type: 'IMAGE',
        attachments: [{ url: 'https://img.example/a.png', caption: 'legenda' }],
      });
    });

    it('422 CHANNEL_DISCONNECTED vira not_connected; outro 422 vira http', async () => {
      respond(422, { code: 'BUSINESS_RULE_VIOLATION', subCode: 'CHANNEL_DISCONNECTED' });
      expect(await gateway.sendToGroup(credential, { text: 'x' })).toEqual({
        ok: false,
        reason: 'not_connected',
        status: 422,
      });
      respond(422, { code: 'BUSINESS_RULE_VIOLATION', message: 'outra regra' });
      expect(await gateway.sendToGroup(credential, { text: 'x' })).toEqual({
        ok: false,
        reason: 'http',
        status: 422,
      });
    });

    it('200 sem id de mensagem não conta como enviado', async () => {
      respond(200, { ok: true });
      expect(await gateway.sendToGroup(credential, { text: 'x' })).toEqual({
        ok: false,
        reason: 'unexpected',
      });
    });
  });
});

describe('toImageDataUrl', () => {
  it('aceita data URL png/jpeg e base64 puro; recusa o resto', () => {
    expect(toImageDataUrl('data:image/jpeg;base64,AAAA')).toBe('data:image/jpeg;base64,AAAA');
    expect(toImageDataUrl('A'.repeat(120))).toBe(`data:image/png;base64,${'A'.repeat(120)}`);
    expect(toImageDataUrl('data:text/html;base64,AAAA')).toBeNull();
    expect(toImageDataUrl('data:image/svg+xml;base64,AAAA')).toBeNull();
    expect(toImageDataUrl('<img src=x onerror=1>')).toBeNull();
    expect(toImageDataUrl(42)).toBeNull();
  });
});
