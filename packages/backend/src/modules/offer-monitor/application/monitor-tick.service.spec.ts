import { PublishHeldError } from '../domain/monitor.ports';
import { makeMonitor, NIGHT, NOON } from '../testing/fixtures';
import {
  FakeAbuseLedger,
  FakeAudit,
  FakeFacts,
  FakeLinks,
  FakeMonitorRepo,
  FakeOfferRepo,
  FakePolicy,
  FakePublisher,
} from '../testing/in-memory';
import { AbuseGuardService } from './abuse-guard.service';
import { MonitorTickService } from './monitor-tick.service';
import { OfferPublishingService } from './offer-publishing.service';

describe('MonitorTickService (ciclo do monitor)', () => {
  let monitors: FakeMonitorRepo;
  let offers: FakeOfferRepo;
  let facts: FakeFacts;
  let publisher: FakePublisher;
  let abuseLedger: FakeAbuseLedger;
  let audit: FakeAudit;
  let service: MonitorTickService;

  const add = async (over = {}) => {
    const monitor = makeMonitor({ id: `t${monitors.monitors.size + 1}`, ...over });
    monitors.monitors.set(monitor.id, monitor);
    return monitor;
  };
  const queue = async (monitorId: string, ...urls: string[]) => {
    for (const url of urls) {
      // Validade longa: os testes de horário (NIGHT) rodam bem depois de NOON e não testam expiração.
      await offers.enqueue(monitorId, {
        dedupeHash: url,
        url,
        expiresAt: new Date(NOON.getTime() + 48 * 3_600_000),
      });
    }
  };

  beforeEach(() => {
    monitors = new FakeMonitorRepo();
    offers = new FakeOfferRepo();
    facts = new FakeFacts();
    publisher = new FakePublisher();
    abuseLedger = new FakeAbuseLedger();
    audit = new FakeAudit();
    const policy = new FakePolicy();
    service = new MonitorTickService(
      monitors,
      offers,
      new OfferPublishingService(facts, new FakeLinks(), publisher, offers),
      new AbuseGuardService(abuseLedger, policy, audit),
      audit,
      policy,
    );
  });

  it('publica NO MÁXIMO uma oferta por ciclo, a mais antiga primeiro', async () => {
    const m = await add();
    await queue(m.id, 'https://shope.ee/1', 'https://shope.ee/2', 'https://shope.ee/3');
    expect(await service.runDue(NOON)).toBe(1);
    expect(publisher.published).toHaveLength(1);
    expect(offers.byStatus('PUBLISHED')[0]!.url).toBe('https://shope.ee/1');
    expect(offers.byStatus('QUEUED')).toHaveLength(2);
  });

  it('só roda quando o intervalo completo passou (nunca antes do piso)', async () => {
    const m = await add({ intervalSeconds: 600 });
    await queue(m.id, 'https://shope.ee/1', 'https://shope.ee/2');
    await service.runDue(NOON);
    await service.runDue(new Date(NOON.getTime() + 599_000));
    expect(publisher.published).toHaveLength(1);
    await service.runDue(new Date(NOON.getTime() + 600_000));
    expect(publisher.published).toHaveLength(2);
  });

  it('duas instâncias: quem perde a trava otimista não roda o ciclo', async () => {
    const m = await add();
    await queue(m.id, 'https://shope.ee/1');
    monitors.claimDenied = true;
    expect(await service.runOne(m, NOON)).toBe(false);
    expect(publisher.published).toHaveLength(0);
  });

  it('fora da janela do usuário não faz nada e não gasta a vez', async () => {
    const m = await add({ windowStartHour: 14, windowEndHour: 20 });
    await queue(m.id, 'https://shope.ee/1');
    expect(await service.runDue(NOON)).toBe(0);
    expect(m.lastTickAt).toBeNull();
    expect(facts.lookups).toHaveLength(0);
  });

  it('silêncio noturno: WhatsApp segura às 22h30 mesmo com janela até 23h; Telegram publica', async () => {
    const whatsapp = await add({
      destinationPlatform: 'WHATSAPP_ZAPI',
      windowEndHour: 23,
      intervalSeconds: 600,
    });
    const telegram = await add({ destinationPlatform: 'TELEGRAM', windowEndHour: 23 });
    await queue(whatsapp.id, 'https://shope.ee/w');
    await queue(telegram.id, 'https://shope.ee/t');
    await service.runDue(NIGHT);
    expect(offers.byStatus('PUBLISHED').map((o) => o.monitorId)).toEqual([telegram.id]);
    expect(offers.byStatus('QUEUED').map((o) => o.monitorId)).toEqual([whatsapp.id]);
  });

  it('monitor pausado ou pausado pelo disjuntor não roda', async () => {
    const paused = await add({ status: 'PAUSED' });
    const guard = await add({ status: 'PAUSED_BY_GUARD' });
    await queue(paused.id, 'https://shope.ee/1');
    await queue(guard.id, 'https://shope.ee/2');
    expect(await service.runDue(NOON)).toBe(0);
  });

  it('usuário bloqueado por abuso: os ciclos dele são pulados', async () => {
    const m = await add();
    await queue(m.id, 'https://shope.ee/1');
    abuseLedger.locked.add(m.userId);
    expect(await service.runDue(NOON)).toBe(0);
    expect(publisher.published).toHaveLength(0);
  });

  it('oferta vencida é descartada e não publicada', async () => {
    const m = await add();
    await offers.enqueue(m.id, {
      dedupeHash: 'x',
      url: 'https://shope.ee/old',
      expiresAt: new Date(NOON.getTime() - 1),
    });
    await service.runDue(NOON);
    expect(offers.offers[0]).toMatchObject({ status: 'DISCARDED', discardReason: 'EXPIRED' });
    expect(publisher.published).toHaveLength(0);
  });

  it('descartes por filtro não gastam a vez: tenta a próxima, mas ainda publica só UMA', async () => {
    const m = await add({ keywords: ['perfume'] });
    await queue(m.id, 'https://shope.ee/a', 'https://shope.ee/b', 'https://shope.ee/c');
    facts.next = (url) => ({
      ok: true,
      productUrl: url,
      facts: {
        marketplace: 'SHOPEE',
        title: url.endsWith('c') ? 'Perfume 100ml' : 'Tênis',
        price: 70,
        originalPrice: 100,
      },
    });
    await service.runDue(NOON);
    expect(offers.byStatus('DISCARDED').map((o) => o.discardReason)).toEqual([
      'NO_KEYWORD_MATCH',
      'NO_KEYWORD_MATCH',
    ]);
    expect(offers.byStatus('PUBLISHED')).toHaveLength(1);
    expect(publisher.published).toHaveLength(1);
  });

  it('no máximo 5 tentativas por ciclo (não varre a fila inteira de uma vez)', async () => {
    const m = await add({ keywords: ['nunca'] });
    await queue(m.id, ...Array.from({ length: 12 }, (_, i) => `https://shope.ee/${i}`));
    await service.runDue(NOON);
    expect(facts.lookups).toHaveLength(5);
    expect(offers.byStatus('QUEUED')).toHaveLength(7);
  });

  it('ritmo do canal (HELD): nada conta como falha e a oferta fica na fila', async () => {
    const m = await add();
    await queue(m.id, 'https://shope.ee/1');
    publisher.error = new PublishHeldError();
    await service.runDue(NOON);
    expect(offers.byStatus('QUEUED')).toHaveLength(1);
    expect(monitors.outcomes).toEqual([]);
  });

  it('disjuntor: 3 falhas seguidas pausam o monitor, auditam e param de tentar', async () => {
    const m = await add({ intervalSeconds: 600 });
    await queue(m.id, 'https://shope.ee/1');
    publisher.error = new Error('instância caiu');
    for (let i = 0; i < 3; i += 1) {
      await service.runDue(new Date(NOON.getTime() + i * 600_000));
    }
    expect(m.status).toBe('PAUSED_BY_GUARD');
    expect(audit.actions()).toContain('MONITOR_PAUSED_BY_GUARD');
    const tries = facts.lookups.length;
    await service.runDue(new Date(NOON.getTime() + 10 * 600_000));
    expect(facts.lookups).toHaveLength(tries);
  });

  it('um sucesso zera as falhas seguidas', async () => {
    const m = await add({ consecutiveFailures: 2 });
    await queue(m.id, 'https://shope.ee/1');
    await service.runDue(NOON);
    expect(m.consecutiveFailures).toBe(0);
  });

  it('um monitor com erro não derruba os demais', async () => {
    const bad = await add();
    const good = await add();
    await queue(good.id, 'https://shope.ee/g');
    const original = offers.listQueued.bind(offers);
    jest.spyOn(offers, 'listQueued').mockImplementation(async (id) => {
      if (id === bad.id) throw new Error('banco');
      return original(id);
    });
    await service.runDue(NOON);
    expect(offers.byStatus('PUBLISHED').map((o) => o.monitorId)).toEqual([good.id]);
  });
});
