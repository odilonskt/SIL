import { UnauthorizedException } from '@nestjs/common';
import { groupPayload, makeMonitor, NOON, signOmni } from '../testing/fixtures';
import {
  FakeAbuseLedger,
  FakeAudit,
  FakeDeliveryLedger,
  FakeEndpoints,
  FakeFilter,
  FakeIngestLimiter,
  FakeMonitorRepo,
  FakeOfferRepo,
  FakePolicy,
} from '../testing/in-memory';
import { AbuseGuardService } from './abuse-guard.service';
import { GroupWebhookService, OmniDelivery } from './group-webhook.service';
import { OfferIntakeService } from './offer-intake.service';

const SECRET = 'segredo-de-teste-com-mais-de-trinta-e-dois-caracteres';
const KEY = 'webhook.delivery.event:0:100';
const GROUP = '120363430845284251-group';

describe('GroupWebhookService (webhook do Omni)', () => {
  let endpoints: FakeEndpoints;
  let monitors: FakeMonitorRepo;
  let offers: FakeOfferRepo;
  let ledger: FakeDeliveryLedger;
  let limiter: FakeIngestLimiter;
  let abuseLedger: FakeAbuseLedger;
  let service: GroupWebhookService;

  beforeEach(async () => {
    endpoints = new FakeEndpoints();
    endpoints.add({ id: 'ep1', userId: 'u1', signingSecret: SECRET });
    monitors = new FakeMonitorRepo();
    offers = new FakeOfferRepo();
    ledger = new FakeDeliveryLedger();
    limiter = new FakeIngestLimiter();
    abuseLedger = new FakeAbuseLedger();
    const policy = new FakePolicy();
    await monitors.create({
      userId: 'u1',
      name: 'm',
      destinationConnectionId: 'c1',
      intervalSeconds: 600,
      windowStartHour: 8,
      windowEndHour: 22,
      minDiscountPct: 0,
      keywords: [],
      stores: [],
      sources: [{ kind: 'WHATSAPP_GROUP', groupId: GROUP }],
    });
    service = new GroupWebhookService(
      endpoints,
      monitors,
      ledger,
      limiter,
      new AbuseGuardService(abuseLedger, policy, new FakeAudit()),
      new OfferIntakeService(offers, new FakeFilter(), policy),
      policy,
    );
  });

  const delivery = (
    payload: unknown,
    over: Partial<OmniDelivery> & { key?: string } = {},
  ): OmniDelivery => {
    const { key = KEY, ...rest } = over;
    const rawBody = JSON.stringify(payload);
    return {
      endpointId: 'ep1',
      signatureHeader: signOmni(SECRET, key, rawBody, NOON),
      idempotencyKey: key,
      rawBody,
      payload,
      ...rest,
    };
  };

  it('mensagem de grupo-fonte com link de loja entra na fila (só URL e hash)', async () => {
    const payload = groupPayload(GROUP, 'Corre! https://loja.com/p/9 só hoje');
    await expect(service.handle(delivery(payload), NOON)).resolves.toBe('PROCESSED');
    expect(offers.byStatus('QUEUED').map((o) => o.url)).toEqual(['https://loja.com/p/9']);
    const stored = JSON.stringify(offers.offers);
    for (const leaked of ['Fulano de Tal', '5531999990000', 'Ofertas Secretas', 'Corre!', '@lid']) {
      expect(stored).not.toContain(leaked);
    }
  });

  it('assinatura inválida: 401 e nada é gravado', async () => {
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    await expect(
      service.handle(
        delivery(payload, {
          signatureHeader: signOmni(
            'outro-segredo-qualquer-xxxxxxxxxxxxxxxx',
            KEY,
            JSON.stringify(payload),
            NOON,
          ),
        }),
        NOON,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(offers.offers).toHaveLength(0);
    expect(ledger.seen.size).toBe(0);
  });

  it('endpoint inexistente responde igual à assinatura inválida (não revela se existe)', async () => {
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    await expect(
      service.handle(delivery(payload, { endpointId: 'nao-existe' }), NOON),
    ).rejects.toThrow('Assinatura inválida');
  });

  it('corpo adulterado depois de assinado: 401', async () => {
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    const signed = delivery(payload);
    await expect(
      service.handle({ ...signed, rawBody: `${signed.rawBody} ` }, NOON),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('o x-webhook-delivery-id NÃO assinado não serve de brecha: trocar só ele não escapa do dedupe', async () => {
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    expect(await service.handle(delivery(payload), NOON)).toBe('PROCESSED');
    const replay = { ...delivery(payload), deliveryId: 'outro-id' } as OmniDelivery;
    expect(await service.handle(replay, NOON)).toBe('DUPLICATE');
  });

  it('o mesmo evento em OUTRO endpoint (outro usuário) não é tratado como repetido', async () => {
    endpoints.add({ id: 'ep2', userId: 'u2', signingSecret: SECRET });
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    expect(await service.handle(delivery(payload), NOON)).toBe('PROCESSED');
    expect(await service.handle(delivery(payload, { endpointId: 'ep2' }), NOON)).toBe('IGNORED');
  });

  it('sem chave de idempotência não há assinatura válida: 401', async () => {
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    await expect(
      service.handle(delivery(payload, { idempotencyKey: undefined }), NOON),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('relógio fora da tolerância (replay): 401', async () => {
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    const old = delivery(payload);
    const later = new Date(NOON.getTime() + 10 * 60_000);
    await expect(service.handle(old, later)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('entrega repetida (mesma chave de idempotência assinada) é aceita e ignorada', async () => {
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    expect(await service.handle(delivery(payload), NOON)).toBe('PROCESSED');
    expect(await service.handle(delivery(payload), NOON)).toBe('DUPLICATE');
    expect(offers.offers).toHaveLength(1);
  });

  it('grupo que nenhum monitor usa é descartado sem gravar nada', async () => {
    const payload = groupPayload('999999-group', 'https://loja.com/p/9');
    expect(await service.handle(delivery(payload), NOON)).toBe('IGNORED');
    expect(offers.offers).toHaveLength(0);
  });

  it('conversa individual e mensagem nossa são ignoradas (sem laço)', async () => {
    const own = groupPayload(GROUP, 'https://loja.com/p/9', {
      metadata: { from_me: true, middleware: 'Z_API_WHATSAPP' },
    });
    expect(await service.handle(delivery(own), NOON)).toBe('IGNORED');
    const direct = groupPayload(GROUP, 'https://loja.com/p/9');
    (direct.message.contents[0] as { internal_information: object }).internal_information = {};
    expect(
      await service.handle(delivery(direct, { key: 'webhook.delivery.event:0:200' }), NOON),
    ).toBe('IGNORED');
    expect(offers.offers).toHaveLength(0);
  });

  it('o grupo é do usuário do endpoint: o mesmo id de grupo de OUTRO usuário não recebe a oferta', async () => {
    endpoints.add({ id: 'ep2', userId: 'u2', signingSecret: SECRET });
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    expect(await service.handle(delivery(payload, { endpointId: 'ep2' }), NOON)).toBe('IGNORED');
    expect(offers.offers).toHaveLength(0);
  });

  it('usuário bloqueado por abuso é ignorado', async () => {
    abuseLedger.locked.add('u1');
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    expect(await service.handle(delivery(payload), NOON)).toBe('IGNORED');
  });

  it('acima da taxa de ingestão do grupo, o excesso é ignorado', async () => {
    limiter.allowed = false;
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    expect(await service.handle(delivery(payload), NOON)).toBe('IGNORED');
    expect(offers.offers).toHaveLength(0);
  });

  it('falha no processamento devolve a entrega, para a nova tentativa do Omni não ser descartada', async () => {
    const payload = groupPayload(GROUP, 'https://loja.com/p/9');
    jest.spyOn(offers, 'enqueue').mockRejectedValueOnce(new Error('banco fora'));
    await expect(service.handle(delivery(payload), NOON)).rejects.toThrow('banco fora');
    expect(ledger.seen.size).toBe(0);
    expect(await service.handle(delivery(payload), NOON)).toBe('PROCESSED');
  });

  it('monitor pausado não recebe oferta', async () => {
    for (const m of monitors.monitors.values()) m.status = 'PAUSED';
    expect(await service.handle(delivery(groupPayload(GROUP, 'https://loja.com/p/9')), NOON)).toBe(
      'IGNORED',
    );
  });

  it('vários monitores do mesmo usuário com o mesmo grupo recebem, cada um na sua fila', async () => {
    const second = makeMonitor({
      id: 'm-extra',
      userId: 'u1',
      sources: [
        {
          id: 's',
          kind: 'WHATSAPP_GROUP',
          groupId: GROUP,
          url: null,
          status: 'ACTIVE',
          lastError: null,
          lastRunAt: null,
        },
      ],
    });
    monitors.monitors.set(second.id, second);
    await service.handle(delivery(groupPayload(GROUP, 'https://loja.com/p/9')), NOON);
    expect(offers.offers.map((o) => o.monitorId).sort()).toEqual(['m-extra', 'm1']);
  });
});
