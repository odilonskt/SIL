import { egressDns } from '../../shared/http/egress-guard';
import { publicTransport } from '../../shared/http/public-fetch';
import { BaileysGateway } from './baileys.gateway';
import { BaileysSessionManager, NotConnectedError } from './baileys-session.manager';

const credential = {
  channelId: 'user-0001-abcd',
  groupId: '120363019502650977',
  adminDeclaredAt: '2026-11-18T12:00:00Z',
};

function gateway(sessions: Partial<jest.Mocked<BaileysSessionManager>>) {
  return new BaileysGateway(sessions as unknown as BaileysSessionManager);
}

describe('BaileysGateway', () => {
  it('status: conectado devolve o número', async () => {
    const result = await gateway({
      status: jest.fn().mockResolvedValue({ connected: true, phone: '5531999990000' }),
    }).channelStatus({ channelId: 'u' });
    expect(result).toEqual({
      ok: true,
      data: { connected: true, phone: '5531999990000', isQrWhatsapp: true },
    });
  });

  it('QR: devolve imagem PNG em data URL; já conectado devolve null', async () => {
    const qr = jest.fn().mockResolvedValueOnce('2@abc,def').mockResolvedValueOnce(null);
    const gw = gateway({ qr });
    const first = await gw.pairingQr({ channelId: 'u' });
    expect(first.ok && first.data.imageDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(await gw.pairingQr({ channelId: 'u' })).toEqual({
      ok: true,
      data: { imageDataUrl: null },
    });
  });

  it('QR: sem QR a tempo vira falha, sem detalhe de terceiro', async () => {
    const result = await gateway({ qr: jest.fn().mockRejectedValue(new Error('boom')) }).pairingQr({
      channelId: 'u',
    });
    expect(result).toEqual({ ok: false, reason: 'unexpected' });
  });

  it('envia texto ao grupo com o sufixo @g.us', async () => {
    const send = jest.fn().mockResolvedValue('MSG1');
    const result = await gateway({ send }).sendToGroup(credential, { text: 'oi' });
    expect(send).toHaveBeenCalledWith('user-0001-abcd', '120363019502650977@g.us', { text: 'oi' });
    expect(result).toEqual({ ok: true, data: { messageId: 'MSG1' } });
  });

  it('imagem de host interno é ignorada: segue só o texto (sem SSRF)', async () => {
    const send = jest.fn().mockResolvedValue('MSG2');
    await gateway({ send }).sendToGroup(credential, {
      text: 'oi',
      imageUrl: 'https://169.254.169.254/latest/meta-data',
    });
    expect(send.mock.calls[0][2]).toEqual({ text: 'oi' });
  });

  it('host público cujo DNS aponta para a rede interna é ignorado (rebinding)', async () => {
    const lookup = jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '10.0.0.5' }]);
    const transport = jest.spyOn(publicTransport, 'fetch');
    const send = jest.fn().mockResolvedValue('MSG3');
    await gateway({ send }).sendToGroup(credential, {
      text: 'oi',
      imageUrl: 'https://cdn.exemplo.test/a.png',
    });
    expect(transport).not.toHaveBeenCalled();
    expect(send.mock.calls[0][2]).toEqual({ text: 'oi' });
    lookup.mockRestore();
    transport.mockRestore();
  });

  it('imagem pública baixa pelo transporte seguro e vai como legenda', async () => {
    const lookup = jest
      .spyOn(egressDns, 'lookup')
      .mockResolvedValue([{ address: '93.184.216.34' }]);
    const transport = jest
      .spyOn(publicTransport, 'fetch')
      .mockResolvedValue(
        new Response(Buffer.from('png'), { status: 200, headers: { 'content-type': 'image/png' } }),
      );
    const send = jest.fn().mockResolvedValue('MSG4');
    await gateway({ send }).sendToGroup(credential, {
      text: 'oi',
      imageUrl: 'https://cdn.exemplo.test/a.png',
    });
    expect(transport).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][2]).toEqual({ image: Buffer.from('png'), caption: 'oi' });
    lookup.mockRestore();
    transport.mockRestore();
  });

  it('sessão fechada vira not_connected; outro erro vira unexpected', async () => {
    const send = jest
      .fn()
      .mockRejectedValueOnce(new NotConnectedError())
      .mockRejectedValueOnce(new Error('x'));
    const gw = gateway({ send });
    expect(await gw.sendToGroup(credential, { text: 'a' })).toEqual({
      ok: false,
      reason: 'not_connected',
    });
    expect(await gw.sendToGroup(credential, { text: 'a' })).toEqual({
      ok: false,
      reason: 'unexpected',
    });
  });
});
