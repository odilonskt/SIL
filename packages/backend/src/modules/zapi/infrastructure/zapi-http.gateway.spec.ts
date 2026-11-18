import { ZapiHttpGateway, toImageDataUrl } from './zapi-http.gateway';

const auth = { instanceId: 'INSTANCE01', token: 'TOKEN00001', clientToken: 'client-token-1' };
const credential = { ...auth, groupId: '120363019502650977-group', botPhone: '5531999990000' };

function respond(status: number, body: unknown) {
  return jest
    .spyOn(global, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

describe('ZapiHttpGateway', () => {
  const gateway = new ZapiHttpGateway();
  afterEach(() => jest.restoreAllMocks());

  it('chama só o host da Z-API, com o Client-Token no cabeçalho', async () => {
    const fetchMock = respond(200, { connected: true });
    await gateway.status(auth);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://api.z-api.io/instances/INSTANCE01/token/TOKEN00001/status');
    expect((init?.headers as Record<string, string>)['Client-Token']).toBe('client-token-1');
  });

  it('status: connected só quando é true', async () => {
    respond(200, { connected: false });
    expect(await gateway.status(auth)).toEqual({ ok: true, data: { connected: false } });
  });

  it('401 vira unauthorized e 500 vira http com o status', async () => {
    respond(401, {});
    expect(await gateway.status(auth)).toEqual({ ok: false, reason: 'unauthorized', status: 401 });
    respond(500, {});
    expect(await gateway.status(auth)).toEqual({ ok: false, reason: 'http', status: 500 });
  });

  it('falha de rede vira network', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('boom'));
    expect(await gateway.status(auth)).toEqual({ ok: false, reason: 'network' });
  });

  it('device devolve só os dígitos do telefone', async () => {
    respond(200, { phone: '+55 (31) 99999-0000' });
    expect(await gateway.device(auth)).toEqual({ ok: true, data: { phone: '5531999990000' } });
  });

  it('listGroups filtra o que não é grupo', async () => {
    respond(200, [
      { phone: '120363019502650977-group', name: 'Ofertas' },
      { phone: '5511999999999', name: 'Contato' },
    ]);
    expect(await gateway.listGroups(auth)).toEqual({
      ok: true,
      data: [{ phone: '120363019502650977-group', name: 'Ofertas' }],
    });
  });

  it('groupMetadata sem adminOnlyMessage booleano é resposta inesperada (não dá para provar só-admin)', async () => {
    respond(200, { participants: [] });
    expect(await gateway.groupMetadata(auth, '120363019502650977-group')).toEqual({
      ok: false,
      reason: 'unexpected',
    });
  });

  it('groupMetadata normaliza participantes', async () => {
    respond(200, {
      adminOnlyMessage: true,
      participants: [{ phone: '5531999990000', isAdmin: true }],
    });
    const result = await gateway.groupMetadata(auth, '120363019502650977-group');
    expect(result).toMatchObject({
      ok: true,
      data: {
        adminOnlyMessage: true,
        participants: [{ phone: '5531999990000', isAdmin: true, isSuperAdmin: false }],
      },
    });
  });

  it('groupMetadata recusa id de grupo malformado sem chamar a rede', async () => {
    const fetchMock = respond(200, {});
    expect(await gateway.groupMetadata(auth, '../x')).toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sendToGroup texto: send-text com atrasos; id da mensagem confirma', async () => {
    const fetchMock = respond(200, { messageId: 'ABC123', zaapId: 'z' });
    const result = await gateway.sendToGroup(credential, {
      text: 'oferta',
      delayMessageSeconds: 5,
      delayTypingSeconds: 3,
    });
    expect(result).toEqual({ ok: true, data: { messageId: 'ABC123' } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/send-text$/);
    expect(JSON.parse(String(init?.body))).toEqual({
      phone: credential.groupId,
      message: 'oferta',
      delayMessage: 5,
      delayTyping: 3,
    });
  });

  it('sendToGroup com imagem usa send-image e a mensagem vira legenda', async () => {
    const fetchMock = respond(200, { messageId: 'ABC123' });
    await gateway.sendToGroup(credential, {
      text: 'legenda',
      imageUrl: 'https://img.example/a.png',
      delayMessageSeconds: 5,
      delayTypingSeconds: 3,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/send-image$/);
    expect(JSON.parse(String(init?.body))).toMatchObject({
      image: 'https://img.example/a.png',
      caption: 'legenda',
    });
  });

  it('200 sem id de mensagem não conta como enviado', async () => {
    respond(200, { ok: true });
    expect(
      await gateway.sendToGroup(credential, {
        text: 'x',
        delayMessageSeconds: 1,
        delayTypingSeconds: 1,
      }),
    ).toEqual({ ok: false, reason: 'unexpected' });
  });

  describe('pairingQr', () => {
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk';

    it('chama qr-code/image e devolve o QR como data URL', async () => {
      const fetchMock = respond(200, { value: png });
      expect(await gateway.pairingQr(auth)).toEqual({
        ok: true,
        data: { kind: 'qr', imageDataUrl: png },
      });
      expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/qr-code\/image$/);
    });

    it('aparelho com Passkey: avisa, sem repassar o desafio', async () => {
      respond(200, { challenge: { challenge: 'segredo-do-desafio' } });
      const result = await gateway.pairingQr(auth);
      expect(result).toEqual({ ok: true, data: { kind: 'passkey' } });
      expect(JSON.stringify(result)).not.toContain('segredo-do-desafio');
    });

    it('valor que não é imagem (ex.: javascript:) é resposta inesperada', async () => {
      respond(200, { value: 'javascript:alert(1)' });
      expect(await gateway.pairingQr(auth)).toEqual({ ok: false, reason: 'unexpected' });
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
