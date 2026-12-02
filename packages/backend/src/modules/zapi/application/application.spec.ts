import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DEFAULT_SEND_POLICY } from '../domain/send-policy';
import { ZapiCredential, ZapiGroupInfo, ZapiResult } from '../domain/zapi.types';
import { ZapiAccessService } from './zapi-access.service';
import { ZapiConnectionService } from './zapi-connection.service';
import { ZapiSendService } from './zapi-send.service';

const GROUP_ID = '120363019502650977@g.us';
const credential: ZapiCredential = {
  channelId: 'CHANNEL0001',
  groupId: GROUP_ID,
  verifiedAt: '2026-11-18T12:00:00Z',
  botPhone: '5531999990000',
};
const adminGroup: ZapiGroupInfo = {
  groupId: GROUP_ID,
  subject: 'Ofertas',
  botIsAdmin: true,
  adminOnlyMessages: true,
};
const context = { userId: 'u1', connectionId: 'c1' };

function sendService(
  overrides: { content?: unknown; quiet?: boolean; consent?: boolean; groups?: ZapiResult<ZapiGroupInfo[]> } = {},
) {
  const access = { hasAcceptedRisks: jest.fn().mockResolvedValue(overrides.consent ?? true) };
  const gateway = {
    groups: jest.fn().mockResolvedValue(overrides.groups ?? { ok: true, data: [adminGroup] }),
    sendToGroup: jest.fn().mockResolvedValue({ ok: true, data: { messageId: 'M1' } }),
  };
  const throttle = { reserve: jest.fn().mockResolvedValue({ allowed: true, waitMs: 0 }) };
  const contentGuard = {
    check: jest.fn().mockResolvedValue(overrides.content ?? { allowed: true }),
    record: jest.fn().mockResolvedValue(undefined),
  };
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
    contentGuard as never,
    policy as never,
    planAccess as never,
  );
  return { service, gateway, throttle, contentGuard };
}

describe('ZapiSendService.publishToGroup', () => {
  it('caminho feliz: confere o grupo, reserva na guarda e envia', async () => {
    const { service, gateway, throttle } = sendService();
    expect(await service.publishToGroup(credential, { message: 'oferta' }, context)).toEqual({
      success: true,
    });
    expect(gateway.groups).toHaveBeenCalledWith(credential);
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

  it('silêncio noturno: falha sem retry e sem consultar o grupo', async () => {
    const { service, gateway } = sendService({ quiet: true });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('horário'),
    });
    expect(result.retryable).toBeUndefined();
    expect(gateway.groups).not.toHaveBeenCalled();
    expect(gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it('o número perdeu o admin do grupo: não envia e não gasta a cota', async () => {
    const { service, gateway, throttle } = sendService({
      groups: { ok: true, data: [{ ...adminGroup, botIsAdmin: false }] },
    });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('administrador'),
    });
    expect(throttle.reserve).not.toHaveBeenCalled();
    expect(gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it('o grupo deixou de ser só-admin-fala: não envia', async () => {
    const { service, gateway } = sendService({
      groups: { ok: true, data: [{ ...adminGroup, adminOnlyMessages: false }] },
    });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('apenas'),
    });
    expect(gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it('o grupo sumiu da lista do número: não envia', async () => {
    const { service, gateway } = sendService({ groups: { ok: true, data: [] } });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result.success).toBe(false);
    expect(gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it('canal desconectado na conferência: falha permanente com orientação do QR Code', async () => {
    const { service, gateway } = sendService({
      groups: { ok: false, reason: 'not_connected' },
    });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result.retryable).toBeUndefined();
    expect(result.errorMessage).toContain('QR Code');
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

  it('5xx e 429 do WhatsApp são transitórios; 400 e canal desconectado são permanentes', async () => {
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

  it('mensagens de erro nunca repassam o id do canal', async () => {
    const { service, gateway } = sendService();
    gateway.sendToGroup.mockResolvedValue({ ok: false, reason: 'unauthorized', status: 401 });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result.errorMessage).not.toContain(credential.channelId);
  });
});

describe('ZapiSendService: regra de conteúdo', () => {
  const send = (s: ReturnType<typeof sendService>) =>
    s.service.publishToGroup(credential, { message: 'oferta' }, context);

  it('duplicata no grupo: falha sem retry, sem reservar cota nem enviar', async () => {
    const s = sendService({ content: { allowed: false, reason: 'DUPLICATE_GROUP' } });
    const result = await send(s);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('24 horas'),
    });
    expect(result.retryable).toBeUndefined();
    expect(s.throttle.reserve).not.toHaveBeenCalled();
    expect(s.gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it('espalhamento: retryable, sem reservar cota nem enviar', async () => {
    const s = sendService({ content: { allowed: false, reason: 'SPREAD_LIMIT', waitMs: 1 } });
    expect(await send(s)).toMatchObject({ success: false, retryable: true });
    expect(s.throttle.reserve).not.toHaveBeenCalled();
    expect(s.gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it('sucesso registra o conteúdo (hash, não o texto)', async () => {
    const s = sendService();
    await send(s);
    expect(s.contentGuard.record).toHaveBeenCalledWith(
      credential.channelId,
      GROUP_ID,
      expect.stringMatching(/^[0-9a-f]{64}$/),
      expect.anything(),
      expect.any(Date),
    );
  });

  it('envio falho não registra', async () => {
    const s = sendService();
    s.gateway.sendToGroup.mockResolvedValue({ ok: false, reason: 'network' });
    await send(s);
    expect(s.contentGuard.record).not.toHaveBeenCalled();
  });

  it('Redis fora do ar na checagem: falha fechado, retryable, não envia', async () => {
    const s = sendService();
    s.contentGuard.check.mockRejectedValue(new Error('ECONNREFUSED'));
    expect(await send(s)).toMatchObject({ success: false, retryable: true });
    expect(s.gateway.sendToGroup).not.toHaveBeenCalled();
  });
});

describe('ZapiAccessService.getLimits', () => {
  it('expõe as regras de conteúdo', async () => {
    const access = new ZapiAccessService(
      {} as never,
      { getZapiDailyLimit: jest.fn().mockResolvedValue(40) } as never,
      { get: () => DEFAULT_SEND_POLICY } as never,
    );
    expect((await access.getLimits('u1')).contentRules).toEqual({
      duplicateWindowHours: 24,
      spreadMaxGroups: 3,
      spreadWindowMinutes: 60,
    });
  });
});

const QR_PNG = 'data:image/png;base64,AAAA';

function connectionService(
  opts: { canUse?: boolean; connected?: boolean; groups?: ZapiGroupInfo[] } = {},
) {
  const access = {
    assertCanUse:
      opts.canUse === false
        ? jest.fn().mockRejectedValue(new ForbiddenException('sem termo'))
        : jest.fn().mockResolvedValue(undefined),
  };
  const connected = opts.connected ?? true;
  const gateway = {
    channelStatus: jest.fn().mockResolvedValue({
      ok: true,
      data: { connected, phone: '5531999990000', isQrWhatsapp: true },
    }),
    pairingQr: jest.fn().mockResolvedValue({ ok: true, data: { imageDataUrl: QR_PNG } }),
    groups: jest
      .fn()
      .mockResolvedValue(
        connected
          ? { ok: true, data: opts.groups ?? [adminGroup] }
          : { ok: false, reason: 'not_connected' },
      ),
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

const connectInput = { channelId: credential.channelId, groupId: GROUP_ID, label: 'Ofertas' };

describe('ZapiConnectionService.connect', () => {
  it('conecta um grupo verificado e grava a data da verificação e o número do canal', async () => {
    const { service, connections } = connectionService();
    await service.connect('u1', connectInput);
    expect(connections.create).toHaveBeenCalledWith(
      'u1',
      'Ofertas',
      expect.objectContaining({
        channelId: credential.channelId,
        groupId: GROUP_ID,
        botPhone: '5531999990000',
        verifiedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      }),
    );
  });

  it('grava o id do grupo na forma canônica, mesmo se o cliente mandar só os dígitos', async () => {
    const { service, connections } = connectionService();
    await service.connect('u1', { ...connectInput, groupId: '120363019502650977' });
    expect(connections.create).toHaveBeenCalledWith(
      'u1',
      'Ofertas',
      expect.objectContaining({ groupId: GROUP_ID }),
    );
  });

  it('id que não é de grupo: 400 antes de falar com o WhatsApp', async () => {
    const { service, gateway, connections } = connectionService();
    await expect(
      service.connect('u1', { ...connectInput, groupId: '5531999990000@s.whatsapp.net' }),
    ).rejects.toThrow(BadRequestException);
    expect(gateway.groups).not.toHaveBeenCalled();
    expect(connections.create).not.toHaveBeenCalled();
  });

  it.each([
    ['BOT_NOT_ADMIN', [{ ...adminGroup, botIsAdmin: false }]],
    ['GROUP_NOT_ADMIN_ONLY', [{ ...adminGroup, adminOnlyMessages: false }]],
    ['GROUP_NOT_FOUND', []],
  ])('falta %s: 422 com o motivo, sem gravar', async (code, groups) => {
    const { service, connections } = connectionService({ groups });
    const error = await service.connect('u1', connectInput).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect((error as UnprocessableEntityException).getResponse()).toMatchObject({
      problems: [{ code, message: expect.any(String) }],
    });
    expect(connections.create).not.toHaveBeenCalled();
  });

  it('sem termo/plano: 403 antes de falar com o WhatsApp', async () => {
    const { service, gateway } = connectionService({ canUse: false });
    await expect(service.connect('u1', connectInput)).rejects.toThrow(ForbiddenException);
    expect(gateway.groups).not.toHaveBeenCalled();
  });

  it('canal desconectado: 400 com orientação do QR Code', async () => {
    const { service } = connectionService({ connected: false });
    await expect(service.connect('u1', connectInput)).rejects.toThrow(/QR Code/);
  });

  it('grupo já conectado pelo mesmo usuário: 409', async () => {
    const { service, connections } = connectionService();
    connections.listCredentials.mockResolvedValue([credential]);
    await expect(service.connect('u1', connectInput)).rejects.toThrow(ConflictException);
  });
});

describe('ZapiConnectionService.listGroups', () => {
  it('lista o nome e os problemas de cada grupo, sem participantes nem telefones', async () => {
    const { service } = connectionService({
      groups: [adminGroup, { ...adminGroup, groupId: '2@g.us', botIsAdmin: false }],
    });
    const result = await service.listGroups('u1', credential.channelId);
    expect(result).toEqual({
      groups: [
        { groupId: GROUP_ID, subject: 'Ofertas', problems: [] },
        {
          groupId: '2@g.us',
          subject: 'Ofertas',
          problems: [expect.objectContaining({ code: 'BOT_NOT_ADMIN' })],
        },
      ],
      truncated: false,
    });
  });

  it('corta em 200 grupos e avisa que a lista foi truncada', async () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ ...adminGroup, groupId: `${i}@g.us` }));
    const { service } = connectionService({ groups: many });
    const result = await service.listGroups('u1', credential.channelId);
    expect(result.groups).toHaveLength(200);
    expect(result.truncated).toBe(true);
  });

  it('sem termo/plano: 403 antes de falar com o WhatsApp', async () => {
    const { service, gateway } = connectionService({ canUse: false });
    await expect(service.listGroups('u1', credential.channelId)).rejects.toThrow(
      ForbiddenException,
    );
    expect(gateway.groups).not.toHaveBeenCalled();
  });
});

describe('ZapiConnectionService.pairing (QR Code)', () => {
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

  it('sem termo/plano: 403 antes de falar com o WhatsApp', async () => {
    const { service, gateway } = connectionService({ canUse: false });
    await expect(service.pairing('u1', connectInput)).rejects.toThrow(ForbiddenException);
    expect(gateway.channelStatus).not.toHaveBeenCalled();
  });
});

describe('ZapiConnectionService.verify', () => {
  it('grupo ainda admin e só-admin-fala: aprovado, sem problemas', async () => {
    const { service } = connectionService();
    expect(await service.verify('u1', 'c1')).toMatchObject({ approved: true, problems: [] });
  });

  it('número perdeu o admin: não aprovado, com o motivo', async () => {
    const { service } = connectionService({ groups: [{ ...adminGroup, botIsAdmin: false }] });
    expect(await service.verify('u1', 'c1')).toMatchObject({
      approved: false,
      problems: [{ code: 'BOT_NOT_ADMIN' }],
    });
  });

  it('grupo não está mais na lista do número: não aprovado', async () => {
    const { service } = connectionService({ groups: [] });
    expect(await service.verify('u1', 'c1')).toMatchObject({
      approved: false,
      problems: [{ code: 'GROUP_NOT_FOUND' }],
    });
  });

  it('canal desconectado: não aprovado com CHANNEL_DISCONNECTED, sem lançar erro', async () => {
    const { service } = connectionService({ connected: false });
    expect(await service.verify('u1', 'c1')).toMatchObject({
      approved: false,
      problems: [{ code: 'CHANNEL_DISCONNECTED' }],
    });
  });

  it('conexão que não é do usuário: 404 em verify e remove', async () => {
    const { service, connections } = connectionService();
    connections.findCredential.mockResolvedValue(null);
    connections.remove.mockResolvedValue(false);
    await expect(service.verify('u2', 'c1')).rejects.toThrow(NotFoundException);
    await expect(service.remove('u2', 'c1')).rejects.toThrow(NotFoundException);
  });
});
