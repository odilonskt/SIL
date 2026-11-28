import { GroupMessageHandler, GroupMessageSource } from '../domain/monitor.ports';
import { makeMonitor } from '../testing/fixtures';
import { FakeConsent, FakeMonitorRepo } from '../testing/in-memory';
import { GroupListeningService } from './group-listening.service';
import { GroupMessageIntakeService } from './group-message-intake.service';

class FakeSource extends GroupMessageSource {
  readonly listening = new Map<string, readonly string[]>();
  starts = 0;
  handler?: GroupMessageHandler;
  ready?: (userId: string) => void;
  subscribe(handler: GroupMessageHandler) {
    this.handler = handler;
  }
  onReady(handler: (userId: string) => void) {
    this.ready = handler;
  }
  async listen(userId: string, groupIds: readonly string[]) {
    if (!this.listening.has(userId)) this.starts += 1;
    this.listening.set(userId, groupIds);
    return true;
  }
  stop(userId: string) {
    this.listening.delete(userId);
  }
}

const group = (groupId: string) => ({
  id: `s-${groupId}`,
  kind: 'WHATSAPP_GROUP' as const,
  groupId,
  url: null,
  status: 'ACTIVE' as const,
  lastError: null,
  lastRunAt: null,
});

describe('GroupListeningService', () => {
  let monitors: FakeMonitorRepo;
  let consent: FakeConsent;
  let source: FakeSource;
  let service: GroupListeningService;

  beforeEach(() => {
    monitors = new FakeMonitorRepo();
    consent = new FakeConsent();
    source = new FakeSource();
    service = new GroupListeningService(monitors, consent, source, {
      handle: jest.fn(),
    } as unknown as GroupMessageIntakeService);
    monitors.monitors.set('m1', makeMonitor({ id: 'm1', sources: [group('1@g.us')] }));
  });

  it('com monitor ativo e termo aceito, escuta uma vez só mesmo se chamado de novo', async () => {
    await service.sync('u1');
    await service.sync('u1');
    expect(source.starts).toBe(1);
    expect(source.listening.get('u1')).toEqual(['1@g.us']);
  });

  it('sem o termo de risco não escuta', async () => {
    consent.accepted = false;
    await service.sync('u1');
    expect(source.listening.size).toBe(0);
  });

  it('para quando o último monitor de grupo é pausado', async () => {
    await service.sync('u1');
    const monitor = monitors.monitors.get('m1');
    if (monitor) monitor.status = 'PAUSED';
    await service.sync('u1');
    expect(source.listening.size).toBe(0);
  });

  it('sessão que conecta depois de o monitor existir liga a escuta sozinha', async () => {
    service.onModuleInit();
    expect(source.listening.size).toBe(0);
    source.ready?.('u1');
    await new Promise((resolve) => setImmediate(resolve));
    expect(source.listening.get('u1')).toEqual(['1@g.us']);
  });

  it('sessão que conecta de quem não tem monitor de grupo não liga nada', async () => {
    service.onModuleInit();
    source.ready?.('sem-monitor');
    await new Promise((resolve) => setImmediate(resolve));
    expect(source.listening.size).toBe(0);
  });

  it('ao subir, retoma só quem tem monitor de grupo ativo', async () => {
    monitors.monitors.set('m2', makeMonitor({ id: 'm2', userId: 'u2', sources: [] }));
    service.onApplicationBootstrap();
    await new Promise((resolve) => setImmediate(resolve));
    expect([...source.listening.keys()]).toEqual(['u1']);
  });
});
