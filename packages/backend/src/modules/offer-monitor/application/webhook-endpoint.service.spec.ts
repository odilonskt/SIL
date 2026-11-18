import { FakeAudit, FakeEndpoints } from '../testing/in-memory';
import { WebhookEndpointService } from './webhook-endpoint.service';

describe('WebhookEndpointService', () => {
  let endpoints: FakeEndpoints;
  let audit: FakeAudit;
  let service: WebhookEndpointService;

  beforeEach(() => {
    endpoints = new FakeEndpoints();
    audit = new FakeAudit();
    service = new WebhookEndpointService(endpoints, audit);
  });

  it('sem endpoint, o estado diz que não está configurado', async () => {
    expect(await service.getStatus('u1')).toEqual({
      configured: false,
      path: null,
      createdAt: null,
    });
  });

  it('criar devolve o caminho e o segredo (64 hex) uma única vez; o estado nunca traz o segredo', async () => {
    const setup = await service.createOrRotate('u1');
    expect(setup.path).toBe('/monitors/webhooks/omni/ep-u1');
    expect(setup.signingSecret).toMatch(/^[0-9a-f]{64}$/);
    const status = await service.getStatus('u1');
    expect(status).toMatchObject({ configured: true, path: setup.path });
    expect(JSON.stringify(status)).not.toContain(setup.signingSecret);
  });

  it('girar troca o segredo, mantém a URL e audita sem o segredo', async () => {
    const first = await service.createOrRotate('u1');
    const second = await service.createOrRotate('u1');
    expect(second.path).toBe(first.path);
    expect(second.signingSecret).not.toBe(first.signingSecret);
    expect((await endpoints.findById('ep-u1'))?.signingSecret).toBe(second.signingSecret);
    expect(audit.actions()).toEqual(['MONITOR_WEBHOOK_ROTATED', 'MONITOR_WEBHOOK_ROTATED']);
    expect(JSON.stringify(audit.records)).not.toContain(second.signingSecret);
  });

  it('o endpoint é do usuário: o estado de outro usuário não vaza', async () => {
    await service.createOrRotate('u1');
    expect((await service.getStatus('u2')).configured).toBe(false);
  });
});
