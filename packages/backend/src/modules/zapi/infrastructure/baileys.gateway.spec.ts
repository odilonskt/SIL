import { BaileysGateway } from './baileys.gateway';
import { BaileysSessionManager, NotConnectedError } from './baileys-session.manager';

const credential = {
  channelId: 'user-0001-abcd',
  groupId: '120363019502650977@g.us',
  verifiedAt: '2026-11-18T12:00:00Z',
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

  it('grupos: devolve os grupos da sessão; sessão fechada vira not_connected', async () => {
    const info = {
      groupId: '120363019502650977@g.us',
      subject: 'Ofertas',
      botIsAdmin: true,
      adminOnlyMessages: true,
    };
    const groups = jest
      .fn()
      .mockResolvedValueOnce([info])
      .mockRejectedValueOnce(new NotConnectedError());
    const gw = gateway({ groups });
    expect(await gw.groups({ channelId: 'u' })).toEqual({ ok: true, data: [info] });
    expect(await gw.groups({ channelId: 'u' })).toEqual({ ok: false, reason: 'not_connected' });
  });

  it('grupos: outra falha vira unexpected, sem repassar a mensagem', async () => {
    const groups = jest.fn().mockRejectedValue(new Error('detalhe do WhatsApp'));
    expect(await gateway({ groups }).groups({ channelId: 'u' })).toEqual({
      ok: false,
      reason: 'unexpected',
    });
  });

  it('envia texto ao grupo pelo id canônico', async () => {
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
