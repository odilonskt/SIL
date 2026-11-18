import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ZapiConnectionService } from './zapi-connection.service';
import { ZapiSendService } from './zapi-send.service';
import { DEFAULT_SEND_POLICY } from '../domain/send-policy';
import { ZapiCredential, ZapiGroupMetadata } from '../domain/zapi.types';

const BOT = '5531999990000';
const credential: ZapiCredential = {
  instanceId: 'INSTANCE01',
  token: 'TOKEN00001',
  clientToken: 'client-token-1',
  groupId: '120363019502650977-group',
  botPhone: BOT,
};
const approvedGroup: ZapiGroupMetadata = {
  phone: credential.groupId,
  subject: 'Ofertas',
  adminOnlyMessage: true,
  participants: [{ phone: BOT, isAdmin: true, isSuperAdmin: false }],
};
const context = { userId: 'u1', connectionId: 'c1' };

function sendService(overrides: { quiet?: boolean; consent?: boolean } = {}) {
  const access = { hasAcceptedRisks: jest.fn().mockResolvedValue(overrides.consent ?? true) };
  const gateway = {
    groupMetadata: jest.fn().mockResolvedValue({ ok: true, data: approvedGroup }),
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
  return { service, access, gateway, throttle };
}

describe('ZapiSendService.publishToGroup', () => {
  it('caminho feliz: verifica o grupo, reserva e envia', async () => {
    const { service, gateway, throttle } = sendService();
    expect(await service.publishToGroup(credential, { message: 'oferta' }, context)).toEqual({
      success: true,
    });
    expect(throttle.reserve).toHaveBeenCalledWith(
      { userId: 'u1', instanceId: 'INSTANCE01', planDailyLimit: 40 },
      expect.anything(),
      expect.any(Date),
    );
    expect(gateway.sendToGroup).toHaveBeenCalledWith(
      credential,
      expect.objectContaining({ text: 'oferta' }),
    );
  });

  it('sem aceite do termo de risco: nada é consultado nem enviado', async () => {
    const { service, gateway } = sendService({ consent: false });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('termo de risco'),
    });
    expect(gateway.groupMetadata).not.toHaveBeenCalled();
  });

  it('silêncio noturno: falha sem retry e sem tocar na Z-API', async () => {
    const { service, gateway } = sendService({ quiet: true });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('horário'),
    });
    expect(result.retryable).toBeUndefined();
    expect(gateway.groupMetadata).not.toHaveBeenCalled();
  });

  it('bot deixou de ser admin: recusa antes de gastar cota', async () => {
    const { service, gateway, throttle } = sendService();
    gateway.groupMetadata.mockResolvedValue({
      ok: true,
      data: {
        ...approvedGroup,
        participants: [{ phone: BOT, isAdmin: false, isSuperAdmin: false }],
      },
    });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('administrador'),
    });
    expect(throttle.reserve).not.toHaveBeenCalled();
    expect(gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it('grupo liberado para todos falarem: recusa', async () => {
    const { service, gateway } = sendService();
    gateway.groupMetadata.mockResolvedValue({
      ok: true,
      data: { ...approvedGroup, adminOnlyMessage: false },
    });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('apenas administradores'),
    });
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

  it('erro 5xx da Z-API no envio é transitório; 400 é permanente', async () => {
    const { service, gateway } = sendService();
    gateway.sendToGroup.mockResolvedValue({ ok: false, reason: 'http', status: 503 });
    expect(await service.publishToGroup(credential, { message: 'x' }, context)).toMatchObject({
      retryable: true,
    });
    gateway.sendToGroup.mockResolvedValue({ ok: false, reason: 'http', status: 400 });
    const permanent = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(permanent.success).toBe(false);
    expect(permanent.retryable).toBeUndefined();
  });

  it('mensagens de erro nunca repassam corpo de terceiro', async () => {
    const { service, gateway } = sendService();
    gateway.sendToGroup.mockResolvedValue({ ok: false, reason: 'unauthorized', status: 401 });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result.errorMessage).not.toContain(credential.token);
    expect(result.errorMessage).not.toContain(credential.clientToken);
  });
});

function connectionService(
  opts: { canUse?: boolean; connected?: boolean; group?: ZapiGroupMetadata } = {},
) {
  const access = {
    assertCanUse:
      opts.canUse === false
        ? jest.fn().mockRejectedValue(new ForbiddenException('sem termo'))
        : jest.fn().mockResolvedValue(undefined),
  };
  const gateway = {
    status: jest.fn().mockResolvedValue({ ok: true, data: { connected: opts.connected ?? true } }),
    device: jest.fn().mockResolvedValue({ ok: true, data: { phone: BOT } }),
    listGroups: jest
      .fn()
      .mockResolvedValue({ ok: true, data: [{ phone: credential.groupId, name: 'Ofertas' }] }),
    groupMetadata: jest.fn().mockResolvedValue({ ok: true, data: opts.group ?? approvedGroup }),
    pairingQr: jest.fn().mockResolvedValue({
      ok: true,
      data: { kind: 'qr', imageDataUrl: 'data:image/png;base64,AAAA' },
    }),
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
  return { service, access, gateway, connections };
}

const connectInput = {
  instanceId: credential.instanceId,
  token: credential.token,
  clientToken: credential.clientToken,
  groupId: credential.groupId,
  label: 'Ofertas',
};

describe('ZapiConnectionService', () => {
  it('conecta grupo aprovado e grava a credencial com o número do bot descoberto na Z-API', async () => {
    const { service, connections } = connectionService();
    await service.connect('u1', connectInput);
    expect(connections.create).toHaveBeenCalledWith('u1', 'Ofertas', credential);
  });

  it('sem termo/plano: 403 antes de falar com a Z-API', async () => {
    const { service, gateway } = connectionService({ canUse: false });
    await expect(service.connect('u1', connectInput)).rejects.toThrow(ForbiddenException);
    expect(gateway.status).not.toHaveBeenCalled();
  });

  it('instância desconectada do WhatsApp: 400 com orientação do QR Code', async () => {
    const { service } = connectionService({ connected: false });
    await expect(service.connect('u1', connectInput)).rejects.toThrow(/QR Code/);
  });

  it('grupo que não é só-admin-fala: 422 com a lista de problemas, sem gravar', async () => {
    const { service, connections } = connectionService({
      group: { ...approvedGroup, adminOnlyMessage: false },
    });
    await expect(service.connect('u1', connectInput)).rejects.toThrow(UnprocessableEntityException);
    expect(connections.create).not.toHaveBeenCalled();
  });

  it('grupo já conectado pelo mesmo usuário: 409', async () => {
    const { service, connections } = connectionService();
    connections.listCredentials.mockResolvedValue([credential]);
    await expect(service.connect('u1', connectInput)).rejects.toThrow(ConflictException);
  });

  describe('pairing (QR Code)', () => {
    it('instância desconectada: devolve o QR e não chama device', async () => {
      const { service, gateway } = connectionService({ connected: false });
      expect(await service.pairing('u1', connectInput)).toEqual({
        connected: false,
        qrCode: 'data:image/png;base64,AAAA',
      });
      expect(gateway.device).not.toHaveBeenCalled();
    });

    it('já conectada: devolve o número do bot e não pede QR', async () => {
      const { service, gateway } = connectionService({ connected: true });
      expect(await service.pairing('u1', connectInput)).toEqual({ connected: true, botPhone: BOT });
      expect(gateway.pairingQr).not.toHaveBeenCalled();
    });

    it('aparelho com Passkey: avisa que se conclui no painel da Z-API', async () => {
      const { service, gateway } = connectionService({ connected: false });
      gateway.pairingQr.mockResolvedValue({ ok: true, data: { kind: 'passkey' } });
      expect(await service.pairing('u1', connectInput)).toEqual({
        connected: false,
        passkeyRequired: true,
      });
    });

    it('sem termo/plano: 403 antes de falar com a Z-API', async () => {
      const { service, gateway } = connectionService({ canUse: false });
      await expect(service.pairing('u1', connectInput)).rejects.toThrow(ForbiddenException);
      expect(gateway.status).not.toHaveBeenCalled();
    });
  });

  it('discoverGroups devolve o número do bot e os grupos, sem gravar nada', async () => {
    const { service, connections } = connectionService();
    expect(await service.discoverGroups('u1', connectInput)).toEqual({
      botPhone: BOT,
      groups: [{ phone: credential.groupId, name: 'Ofertas' }],
    });
    expect(connections.create).not.toHaveBeenCalled();
  });

  it('verify: aprovado e reprovado', async () => {
    const ok = connectionService();
    expect(await ok.service.verify('u1', 'c1')).toEqual({ approved: true, problems: [] });
    const bad = connectionService({ group: { ...approvedGroup, adminOnlyMessage: false } });
    expect(await bad.service.verify('u1', 'c1')).toMatchObject({
      approved: false,
      problems: [{ code: 'GROUP_NOT_ADMIN_ONLY' }],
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
