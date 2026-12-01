import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DEFAULT_SEND_POLICY } from '../domain/send-policy';
import { ZapiCredential, ZapiGroup, ZapiResult } from '../domain/zapi.types';
import { ZapiAccessService } from './zapi-access.service';
import { ZapiConnectionService } from './zapi-connection.service';
import { ZapiSendService } from './zapi-send.service';

const credential: ZapiCredential = {
  channelId: 'CHANNEL0001',
  groupId: '120363019502650977-group',
  adminDeclaredAt: '2026-11-18T12:00:00Z',
  botPhone: '5531999990000',
};
const GROUP_OK: ZapiGroup = {
  id: `${credential.groupId}@g.us`,
  name: 'Ofertas SIL',
  size: 120,
  botIsAdmin: true,
  adminOnlyMessages: true,
};
const context = { userId: 'u1', connectionId: 'c1' };

function sendService(
  overrides: {
    content?: unknown;
    quiet?: boolean;
    consent?: boolean;
    groups?: ZapiResult<ZapiGroup[]>;
  } = {},
) {
  const access = { hasAcceptedRisks: jest.fn().mockResolvedValue(overrides.consent ?? true) };
  const gateway = {
    listGroups: jest.fn().mockResolvedValue(overrides.groups ?? { ok: true, data: [GROUP_OK] }),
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

  it('o número perdeu o admin do grupo: não envia e não gasta a cota', async () => {
    const { service, gateway, throttle } = sendService({
      groups: { ok: true, data: [{ ...GROUP_OK, botIsAdmin: false }] },
    });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result).toMatchObject({
      success: false,
      errorMessage: expect.stringContaining('administrador'),
    });
    expect(throttle.reserve).not.toHaveBeenCalled();
    expect(gateway.sendToGroup).not.toHaveBeenCalled();
  });

  it('o grupo deixou de ser só-admin-fala ou sumiu da lista: não envia', async () => {
    for (const data of [[{ ...GROUP_OK, adminOnlyMessages: false }], []]) {
      const { service, gateway } = sendService({ groups: { ok: true, data } });
      const result = await service.publishToGroup(credential, { message: 'x' }, context);
      expect(result.success).toBe(false);
      expect(gateway.sendToGroup).not.toHaveBeenCalled();
    }
  });

  it('canal desconectado na conferência: falha permanente com orientação do QR Code', async () => {
    const { service, gateway } = sendService({ groups: { ok: false, reason: 'not_connected' } });
    const result = await service.publishToGroup(credential, { message: 'x' }, context);
    expect(result.retryable).toBeUndefined();
    expect(result.errorMessage).toContain('QR Code');
    expect(gateway.sendToGroup).not.toHaveBeenCalled();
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
    expect(gateway.listGroups).not.toHaveBeenCalled();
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

describe('ZapiSendService: regra de conteúdo (BR-CHAN-018)', () => {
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
      credential.groupId,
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
  opts: { canUse?: boolean; connected?: boolean; groups?: ZapiGroup[] } = {},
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
        isQrWhatsapp: true,
      },
    }),
    pairingQr: jest.fn().mockResolvedValue({ ok: true, data: { imageDataUrl: QR_PNG } }),
    listGroups: jest.fn().mockResolvedValue({ ok: true, data: opts.groups ?? [GROUP_OK] }),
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
  groupId: credential.groupId,
  label: 'Ofertas',
};

describe('ZapiConnectionService', () => {
  it('conecta o grupo conferido no WhatsApp, grava a data e o número do canal', async () => {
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

  it.each([
    ['número não é admin', { botIsAdmin: false }, 'BOT_NOT_ADMIN'],
    ['qualquer um pode falar', { adminOnlyMessages: false }, 'GROUP_NOT_ADMIN_ONLY'],
  ])('%s: 422 com o motivo e nada é gravado', async (_name, change, code) => {
    const { service, connections } = connectionService({ groups: [{ ...GROUP_OK, ...change }] });
    const error = await service.connect('u1', connectInput).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(JSON.stringify((error as UnprocessableEntityException).getResponse())).toContain(code);
    expect(connections.create).not.toHaveBeenCalled();
  });

  it('grupo que o número não enxerga: 422 GROUP_NOT_FOUND, nada é gravado', async () => {
    const { service, connections } = connectionService({ groups: [] });
    const error = await service.connect('u1', connectInput).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(JSON.stringify((error as UnprocessableEntityException).getResponse())).toContain(
      'GROUP_NOT_FOUND',
    );
    expect(connections.create).not.toHaveBeenCalled();
  });

  it('sem termo/plano: 403 antes de falar com o WhatsApp', async () => {
    const { service, gateway } = connectionService({ canUse: false });
    await expect(service.connect('u1', connectInput)).rejects.toThrow(ForbiddenException);
    expect(gateway.channelStatus).not.toHaveBeenCalled();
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

    it('sem termo/plano: 403 antes de falar com o WhatsApp', async () => {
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

  describe('groups (o que o número enxerga)', () => {
    it('devolve cada grupo com o veredito e marca o que já está conectado', async () => {
      const other = {
        ...GROUP_OK,
        id: '120363000000000002@g.us',
        name: 'Outro',
        botIsAdmin: false,
      };
      const { service, connections } = connectionService({ groups: [GROUP_OK, other] });
      connections.listCredentials.mockResolvedValue([credential]);
      const result = await service.groups('u1', { channelId: credential.channelId });
      expect(result).toEqual([
        expect.objectContaining({
          id: GROUP_OK.id,
          eligible: true,
          alreadyConnected: true,
          problems: [],
        }),
        expect.objectContaining({
          id: other.id,
          eligible: false,
          alreadyConnected: false,
          problems: [expect.objectContaining({ code: 'BOT_NOT_ADMIN' })],
        }),
      ]);
    });

    it('sem termo/plano: 403 antes de falar com o WhatsApp', async () => {
      const { service, gateway } = connectionService({ canUse: false });
      await expect(service.groups('u1', { channelId: credential.channelId })).rejects.toThrow(
        ForbiddenException,
      );
      expect(gateway.listGroups).not.toHaveBeenCalled();
    });

    it('canal desconectado: 400 com orientação do QR Code', async () => {
      const { service, gateway } = connectionService();
      gateway.listGroups.mockResolvedValue({ ok: false, reason: 'not_connected' });
      await expect(service.groups('u1', { channelId: credential.channelId })).rejects.toThrow(
        /QR Code/,
      );
    });
  });

  it('verify reprova quando o número perdeu o admin do grupo', async () => {
    const { service } = connectionService({ groups: [{ ...GROUP_OK, botIsAdmin: false }] });
    const result = await service.verify('u1', 'c1');
    expect(result.approved).toBe(false);
    expect(result.problems).toEqual([expect.objectContaining({ code: 'BOT_NOT_ADMIN' })]);
  });

  it('verify reprova quando o número saiu do grupo', async () => {
    const { service } = connectionService({ groups: [] });
    const result = await service.verify('u1', 'c1');
    expect(result.problems).toEqual([expect.objectContaining({ code: 'GROUP_NOT_FOUND' })]);
  });

  it('verify e remove de conexão que não é do usuário: 404', async () => {
    const { service, connections } = connectionService();
    connections.findCredential.mockResolvedValue(null);
    connections.remove.mockResolvedValue(false);
    await expect(service.verify('u2', 'c1')).rejects.toThrow(NotFoundException);
    await expect(service.remove('u2', 'c1')).rejects.toThrow(NotFoundException);
  });
});
