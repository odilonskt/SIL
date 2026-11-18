import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DEFAULT_SEND_POLICY } from '../domain/send-policy';
import { ZapiCredential } from '../domain/zapi.types';
import { ZapiConnectionService } from './zapi-connection.service';
import { ZapiSendService } from './zapi-send.service';

const credential: ZapiCredential = {
  channelId: 'CHANNEL0001',
  secretKey: 'sk_live-0123456789abcdef',
  groupId: '120363019502650977-group',
  adminDeclaredAt: '2026-11-18T12:00:00Z',
  botPhone: '5531999990000',
};
const context = { userId: 'u1', connectionId: 'c1' };

function sendService(overrides: { quiet?: boolean; consent?: boolean } = {}) {
  const access = { hasAcceptedRisks: jest.fn().mockResolvedValue(overrides.consent ?? true) };
  const gateway = {
    sendToGroup: jest.fn().mockResolvedValue({ ok: true, data: { messageId: 'M1' } }),
  };
  const throttle = { reserve: jest.fn().mockResolvedValue({ allowed: true, waitMs: 0 }) };
  // Silêncio configurável pela política: 0-24h = sempre quieto; 0-0 = nunca.
  const policy = {
    get: () => ({
      ...DEFAULT_SEND_POLICY,
      quietStartHour: 0,
      quietEndHour: overrides.quiet ? 24 : 0,
    }),
  };
  const planAccess = { getZapiDailyLimit: jest.fn().mockResolvedValue(40) };
  const service = new ZapiSendService(
    access as never,
    gateway as never,
    throttle as never,
    policy as never,
    planAccess as never,
  );
  return { service, gateway, throttle };
}

describe('ZapiSendService.publishToGroup', () => {
  it('caminho feliz: reserva na guarda e envia', async () => {
    const { service, gateway, throttle } = sendService();
    expect(await service.publishToGroup(credential, { message: 'oferta' }, context)).toEqual({
      success: true,
    });
    expect(throttle.reserve).toHaveBeenCalledWith(
      { userId: 'u1', channelId: 'CHANNEL0001', planDailyLimit: 40 },
      expect.anything(),
      expect.any(Date),
    );
    expect(gateway.sendToGroup).toHaveBeenCalledWith(credential, {
      text: 'oferta',
      imageUrl: undefined,
    });
  });

  it('sem aceite do termo de risco: nada é enviado', async () => {
    const { service, gateway, throttle } = sendService({ consent: false });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('termo de risco'),
    });
    expect(throttle.reserve).not.toHaveBeenCalled();
    expect(gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it('silêncio noturno: falha sem retry e sem tocar no Omni', async () => {
    const { service, gateway } = sendService({ quiet: true });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('horário'),
    });
    expect(result.retryable).toBeUndefined();
    expect(gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it.each([
    ['PLAN_DAILY_LIMIT', undefined],
    ['HOURLY_LIMIT', undefined],
    ['WARMUP_DAILY_LIMIT', undefined],
    ['TOO_SOON', true],
    ['GUARD_UNAVAILABLE', true],
  ])('guarda recusou por %s: não envia (retryable=%s)', async (reason, retryable) => {
    const { service, throttle, gateway } = sendService();
    throttle.reserve.mockResolvedValue({ allowed: false, reason });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result.success).toBe(false);
    expect(result.retryable).toBe(retryable);
    expect(gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it('5xx e 429 do Omni são transitórios; 400 e canal desconectado são permanentes', async () => {
    const { service, gateway } = sendService();
    gateway.sendToGroup.mockResolvedValue({ ok: false, reason: 'http', status: 503 });
    expect(await service.publishToGroup(credential, { message: 'x' }, context)).toMatchObject({
      retryable: true,
    });
    gateway.sendToGroup.mockResolvedValue({ ok: false, reason: 'http', status: 429 });
    expect(await service.publishToGroup(credential, { message: 'x' }, context)).toMatchObject({
      retryable: true,
    });
    gateway.sendToGroup.mockResolvedValue({ ok: false, reason: 'http', status: 400 });
    expect(
      (await service.publishToGroup(credential, { message: 'x' }, context)).retryable,
    ).toBeUndefined();
    gateway.sendToGroup.mockResolvedValue({ ok: false, reason: 'not_connected', status: 422 });
    const disconnected = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(disconnected.retryable).toBeUndefined();
    expect(disconnected.errorMessage).toContain('QR Code');
  });

  it('mensagens de erro nunca repassam a Secret Key', async () => {
    const { service, gateway } = sendService();
    gateway.sendToGroup.mockResolvedValue({ ok: false, reason: 'unauthorized', status: 401 });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result.errorMessage).not.toContain(credential.secretKey);
  });
});

const QR_PNG = 'data:image/png;base64,AAAA';

function connectionService(
  opts: { canUse?: boolean; connected?: boolean; qrWhatsapp?: boolean } = {},
) {
  const access = {
    assertCanUse:
      opts.canUse === false
        ? jest.fn().mockRejectedValue(new ForbiddenException('sem termo'))
        : jest.fn().mockResolvedValue(undefined),
  };
  const gateway = {
    channelStatus: jest.fn().mockResolvedValue({
      ok: true,
      data: {
        connected: opts.connected ?? true,
        phone: '5531999990000',
        isQrWhatsapp: opts.qrWhatsapp ?? true,
      },
    }),
    pairingQr: jest.fn().mockResolvedValue({ ok: true, data: { imageDataUrl: QR_PNG } }),
  };
  const connections = {
    create: jest
      .fn()
      .mockResolvedValue({ id: 'c1', label: 'Ofertas', isActive: true, createdAt: new Date() }),
    list: jest.fn().mockResolvedValue([]),
    listCredentials: jest.fn().mockResolvedValue([]),
    findCredential: jest.fn().mockResolvedValue(credential),
    remove: jest.fn().mockResolvedValue(true),
  };
  const service = new ZapiConnectionService(
    access as never,
    gateway as never,
    connections as never,
  );
  return { service, gateway, connections };
}

const connectInput = {
  channelId: credential.channelId,
  secretKey: credential.secretKey,
  groupId: credential.groupId,
  label: 'Ofertas',
  botIsAdmin: true,
  adminOnlyMessages: true,
};

describe('ZapiConnectionService', () => {
  it('conecta com a declaração, grava a data dela e o número do canal', async () => {
    const { service, connections } = connectionService();
    await service.connect('u1', connectInput);
    expect(connections.create).toHaveBeenCalledWith(
      'u1',
      'Ofertas',
      expect.objectContaining({
        channelId: credential.channelId,
        groupId: credential.groupId,
        botPhone: '5531999990000',
        adminDeclaredAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      }),
    );
  });

  it('sem declarar as duas condições: 422 com os motivos, sem falar com o Omni nem gravar', async () => {
    const { service, gateway, connections } = connectionService();
    await expect(
      service.connect('u1', { ...connectInput, adminOnlyMessages: false }),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(gateway.channelStatus).not.toHaveBeenCalled();
    expect(connections.create).not.toHaveBeenCalled();
  });

  it('sem termo/plano: 403 antes de falar com o Omni', async () => {
    const { service, gateway } = connectionService({ canUse: false });
    await expect(service.connect('u1', connectInput)).rejects.toThrow(ForbiddenException);
    expect(gateway.channelStatus).not.toHaveBeenCalled();
  });

  it('canal desconectado: 400 com orientação do QR Code', async () => {
    const { service } = connectionService({ connected: false });
    await expect(service.connect('u1', connectInput)).rejects.toThrow(/QR Code/);
  });

  it('canal que não é WhatsApp por QR Code: 400', async () => {
    const { service } = connectionService({ qrWhatsapp: false });
    await expect(service.connect('u1', connectInput)).rejects.toThrow(BadRequestException);
  });

  it('grupo já conectado pelo mesmo usuário: 409', async () => {
    const { service, connections } = connectionService();
    connections.listCredentials.mockResolvedValue([credential]);
    await expect(service.connect('u1', connectInput)).rejects.toThrow(ConflictException);
  });

  describe('pairing (QR Code)', () => {
    it('canal desconectado: devolve o QR', async () => {
      const { service } = connectionService({ connected: false });
      expect(await service.pairing('u1', connectInput)).toEqual({
        connected: false,
        qrCode: QR_PNG,
      });
    });

    it('já conectado: devolve o número e não pede QR', async () => {
      const { service, gateway } = connectionService({ connected: true });
      expect(await service.pairing('u1', connectInput)).toEqual({
        connected: true,
        botPhone: '5531999990000',
      });
      expect(gateway.pairingQr).not.toHaveBeenCalled();
    });

    it('QR sumiu porque conectou no meio: devolve conectado', async () => {
      const { service, gateway } = connectionService({ connected: false });
      gateway.pairingQr.mockResolvedValue({ ok: true, data: { imageDataUrl: null } });
      expect(await service.pairing('u1', connectInput)).toMatchObject({ connected: true });
    });

    it('sem termo/plano: 403 antes de falar com o Omni', async () => {
      const { service, gateway } = connectionService({ canUse: false });
      await expect(service.pairing('u1', connectInput)).rejects.toThrow(ForbiddenException);
      expect(gateway.channelStatus).not.toHaveBeenCalled();
    });
  });

  it('verify: canal conectado aprova; desconectado reprova com o motivo', async () => {
    const ok = connectionService({ connected: true });
    expect(await ok.service.verify('u1', 'c1')).toMatchObject({ approved: true, problems: [] });
    const bad = connectionService({ connected: false });
    expect(await bad.service.verify('u1', 'c1')).toMatchObject({
      approved: false,
      problems: [{ code: 'CHANNEL_DISCONNECTED' }],
    });
  });

  it('verify e remove de conexão que não é do usuário: 404', async () => {
    const { service, connections } = connectionService();
    connections.findCredential.mockResolvedValue(null);
    connections.remove.mockResolvedValue(false);
    await expect(service.verify('u2', 'c1')).rejects.toThrow(NotFoundException);
    await expect(service.remove('u2', 'c1')).rejects.toThrow(NotFoundException);
  });
});
