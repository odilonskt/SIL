import { makeMonitor, NOON } from '../testing/fixtures';
import {
  FakeAbuseLedger,
  FakeAudit,
  FakeFetcher,
  FakeFilter,
  FakeHostGate,
  FakeMonitorRepo,
  FakeOfferRepo,
  FakePolicy,
} from '../testing/in-memory';
import { AbuseGuardService } from './abuse-guard.service';
import { OfferIntakeService } from './offer-intake.service';
import { PageScanService } from './page-scan.service';

describe('PageScanService (leitura de páginas de listagem)', () => {
  let monitors: FakeMonitorRepo;
  let offers: FakeOfferRepo;
  let fetcher: FakeFetcher;
  let gate: FakeHostGate;
  let abuseLedger: FakeAbuseLedger;
  let service: PageScanService;

  const addMonitor = (urls: string[], over = {}) => {
    const monitor = makeMonitor({
      id: `p${monitors.monitors.size + 1}`,
      sources: urls.map((url, i) => ({
        id: `src-${monitors.monitors.size}-${i}`,
        kind: 'PAGE_SCAN' as const,
        groupId: null,
        url,
        status: 'ACTIVE' as const,
        lastError: null,
        lastRunAt: null,
      })),
      ...over,
    });
    monitors.monitors.set(monitor.id, monitor);
    return monitor;
  };

  beforeEach(() => {
    monitors = new FakeMonitorRepo();
    offers = new FakeOfferRepo();
    fetcher = new FakeFetcher();
    gate = new FakeHostGate();
    abuseLedger = new FakeAbuseLedger();
    const policy = new FakePolicy();
    service = new PageScanService(
      monitors,
      fetcher,
      gate,
      new OfferIntakeService(offers, new FakeFilter(), policy),
      new AbuseGuardService(abuseLedger, policy, new FakeAudit()),
      policy,
    );
  });

  it('lê a listagem e manda os links para a fila do monitor', async () => {
    const m = addMonitor(['https://blog.exemplo.com/ofertas']);
    fetcher.next = () => ({ ok: true, urls: ['https://loja.com/p/1', 'https://loja.com/p/2'] });
    expect(await service.scanDue(NOON)).toBe(1);
    expect(offers.byStatus('QUEUED').map((o) => o.url)).toEqual([
      'https://loja.com/p/1',
      'https://loja.com/p/2',
    ]);
    expect(m.sources[0]).toMatchObject({ lastRunAt: NOON, lastError: null, status: 'ACTIVE' });
  });

  it('só LÊ a página de listagem informada (nunca a página de produto da loja)', async () => {
    addMonitor(['https://blog.exemplo.com/ofertas']);
    fetcher.next = () => ({ ok: true, urls: ['https://loja.com/p/1'] });
    await service.scanDue(NOON);
    expect(fetcher.fetched).toEqual(['https://blog.exemplo.com/ofertas']);
  });

  it.each(['ROBOTS_DISALLOW', 'BLOCKED', 'UNSAFE_URL', 'TOO_LARGE'] as const)(
    '%s: PARA a página (BLOCKED_BY_SITE) e não tenta de novo sozinho',
    async (reason) => {
      const m = addMonitor(['https://blog.exemplo.com/ofertas']);
      fetcher.next = () => ({ ok: false, reason });
      await service.scanDue(NOON);
      expect(m.sources[0]).toMatchObject({ status: 'BLOCKED_BY_SITE', lastError: reason });
      fetcher.fetched.length = 0;
      await service.scanDue(new Date(NOON.getTime() + 24 * 3_600_000));
      expect(fetcher.fetched).toHaveLength(0);
    },
  );

  it('erro passageiro (HTTP_ERROR) mantém a página ativa para a próxima rodada', async () => {
    const m = addMonitor(['https://blog.exemplo.com/ofertas']);
    fetcher.next = () => ({ ok: false, reason: 'HTTP_ERROR' });
    await service.scanDue(NOON);
    expect(m.sources[0]).toMatchObject({
      status: 'ACTIVE',
      lastError: 'HTTP_ERROR',
      lastRunAt: NOON,
    });
  });

  it('respeita o intervalo mínimo por página (15 min)', async () => {
    addMonitor(['https://blog.exemplo.com/ofertas']);
    fetcher.next = () => ({ ok: true, urls: [] });
    await service.scanDue(NOON);
    gate.taken.clear();
    await service.scanDue(new Date(NOON.getTime() + 14 * 60_000));
    expect(fetcher.fetched).toHaveLength(1);
    await service.scanDue(new Date(NOON.getTime() + 15 * 60_000 + 1000));
    expect(fetcher.fetched).toHaveLength(2);
  });

  it('um site por vez entre todos os usuários: o segundo do mesmo host espera a próxima rodada', async () => {
    addMonitor(['https://blog.exemplo.com/a']);
    addMonitor(['https://blog.exemplo.com/b']);
    addMonitor(['https://outro.com/c']);
    await service.scanDue(NOON);
    expect(fetcher.fetched.sort()).toEqual(['https://blog.exemplo.com/a', 'https://outro.com/c']);
  });

  it('usuário bloqueado por abuso não tem a página lida', async () => {
    const m = addMonitor(['https://blog.exemplo.com/ofertas']);
    abuseLedger.locked.add(m.userId);
    expect(await service.scanDue(NOON)).toBe(0);
    expect(fetcher.fetched).toHaveLength(0);
  });

  it('monitor pausado não escaneia', async () => {
    addMonitor(['https://blog.exemplo.com/ofertas'], { status: 'PAUSED' });
    expect(await service.scanDue(NOON)).toBe(0);
  });

  it('erro numa página não derruba as demais', async () => {
    addMonitor(['https://um.com/a']);
    addMonitor(['https://dois.com/b']);
    fetcher.next = (url) => {
      if (url.includes('um.com')) throw new Error('boom');
      return { ok: true, urls: ['https://loja.com/p/1'] };
    };
    await service.scanDue(NOON);
    expect(offers.byStatus('QUEUED')).toHaveLength(1);
  });
});
