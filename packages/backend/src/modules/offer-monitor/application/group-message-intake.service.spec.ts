import { makeMonitor, NOON } from '../testing/fixtures';
import {
  FakeAbuseLedger,
  FakeAudit,
  FakeFilter,
  FakeIngestLimiter,
  FakeMonitorRepo,
  FakeOfferRepo,
  FakePolicy,
} from '../testing/in-memory';
import { AbuseGuardService } from './abuse-guard.service';
import { GroupMessageIntakeService } from './group-message-intake.service';
import { OfferIntakeService } from './offer-intake.service';

const GROUP = '120363430845284251@g.us';
const OLD_GROUP = '120363430845284251-group';

describe('GroupMessageIntakeService', () => {
  let monitors: FakeMonitorRepo;
  let offers: FakeOfferRepo;
  let limiter: FakeIngestLimiter;
  let abuseLedger: FakeAbuseLedger;
  let service: GroupMessageIntakeService;

  const source = (groupId: string) => ({
    id: 's1',
    kind: 'WHATSAPP_GROUP' as const,
    groupId,
    url: null,
    status: 'ACTIVE' as const,
    lastError: null,
    lastRunAt: null,
  });
  const message = (text: string, over: { userId?: string; groupId?: string } = {}) => ({
    userId: 'u1',
    groupId: GROUP,
    text,
    receivedAt: NOON,
    ...over,
  });

  beforeEach(() => {
    monitors = new FakeMonitorRepo();
    offers = new FakeOfferRepo();
    limiter = new FakeIngestLimiter();
    abuseLedger = new FakeAbuseLedger();
    const policy = new FakePolicy();
    monitors.monitors.set('m1', makeMonitor({ id: 'm1', sources: [source(GROUP)] }));
    service = new GroupMessageIntakeService(
      monitors,
      limiter,
      new AbuseGuardService(abuseLedger, policy, new FakeAudit()),
      new OfferIntakeService(offers, new FakeFilter(), policy),
      policy,
    );
  });

  it('mensagem de grupo-fonte com link de loja entra na fila (só URL e hash, nada do texto)', async () => {
    await expect(service.handle(message('Corre! https://loja.com/p/9 só hoje'))).resolves.toBe(
      'PROCESSED',
    );
    expect(offers.byStatus('QUEUED').map((o) => o.url)).toEqual(['https://loja.com/p/9']);
    expect(JSON.stringify(offers.offers)).not.toContain('Corre!');
  });

  it('monitor salvo com o id antigo (...-group) continua recebendo', async () => {
    const monitor = monitors.monitors.get('m1');
    if (monitor) monitor.sources = [source(OLD_GROUP)];
    expect(await service.handle(message('https://loja.com/p/9'))).toBe('PROCESSED');
    expect(offers.offers).toHaveLength(1);
  });

  it('texto sem link, grupo sem monitor e grupo de OUTRO usuário são ignorados', async () => {
    expect(await service.handle(message('sem link'))).toBe('IGNORED');
    expect(await service.handle(message('https://loja.com/p/9', { groupId: '999999@g.us' }))).toBe(
      'IGNORED',
    );
    expect(await service.handle(message('https://loja.com/p/9', { userId: 'u2' }))).toBe('IGNORED');
    expect(offers.offers).toHaveLength(0);
  });

  it('usuário bloqueado por abuso é ignorado', async () => {
    abuseLedger.locked.add('u1');
    expect(await service.handle(message('https://loja.com/p/9'))).toBe('IGNORED');
    expect(offers.offers).toHaveLength(0);
  });

  it('acima da taxa de ingestão do grupo, o excesso é ignorado', async () => {
    limiter.allowed = false;
    expect(await service.handle(message('https://loja.com/p/9'))).toBe('IGNORED');
    expect(offers.offers).toHaveLength(0);
  });
});
