import { PublishHeldError } from '../domain/monitor.ports';
import { QueuedOfferRecord } from '../domain/monitor.types';
import { makeMonitor, NOON } from '../testing/fixtures';
import { FakeFacts, FakeLinks, FakeOfferRepo, FakePublisher } from '../testing/in-memory';
import { OfferPublishingService } from './offer-publishing.service';

describe('OfferPublishingService (oferta da fila → post)', () => {
  let facts: FakeFacts;
  let links: FakeLinks;
  let publisher: FakePublisher;
  let offers: FakeOfferRepo;
  let service: OfferPublishingService;
  let offer: QueuedOfferRecord;
  const monitor = makeMonitor({ destinationConnectionId: 'dest-1' });

  beforeEach(async () => {
    facts = new FakeFacts();
    links = new FakeLinks();
    publisher = new FakePublisher();
    offers = new FakeOfferRepo();
    service = new OfferPublishingService(facts, links, publisher, offers);
    await offers.enqueue(monitor.id, {
      dedupeHash: 'h',
      url: 'https://shope.ee/abc',
      expiresAt: new Date(NOON.getTime() + 3_600_000),
    });
    offer = (await offers.listQueued(monitor.id))[0]!;
  });

  it('publica com dados oficiais, link de afiliado e destino do monitor, e marca PUBLISHED', async () => {
    await expect(service.process(monitor, offer, NOON)).resolves.toBe('PUBLISHED');
    expect(publisher.published).toHaveLength(1);
    const { userId, post } = publisher.published[0]!;
    expect(userId).toBe('u1');
    expect(post.destinationConnectionId).toBe('dest-1');
    expect(post.affiliateLinkId).toBe('al1');
    expect(post.text).toContain('Fone Bluetooth');
    expect(post.text).toContain('-30%');
    expect(post.text.endsWith('https://sil.app/r/al1')).toBe(true);
    expect(offers.byStatus('PUBLISHED')[0]).toMatchObject({
      salesPostId: 'sp1',
      publishedAt: NOON,
    });
  });

  it('o link de afiliado é gerado da URL FINAL do produto (encurtador já resolvido), não da curta', async () => {
    facts.next = () => ({
      ok: true,
      productUrl: 'https://shopee.com.br/produto-i.1.2',
      facts: { marketplace: 'SHOPEE', title: 'X', price: 10 },
    });
    await service.process(monitor, offer, NOON);
    expect(links.requested[0]).toEqual({
      userId: 'u1',
      marketplace: 'SHOPEE',
      productUrl: 'https://shopee.com.br/produto-i.1.2',
    });
  });

  it.each(['INVALID_URL', 'UNSUPPORTED_STORE', 'PRODUCT_UNAVAILABLE'] as const)(
    'loja sem dados oficiais (%s): descarta com o motivo e não publica',
    async (reason) => {
      facts.next = () => ({ ok: false, reason });
      await expect(service.process(monitor, offer, NOON)).resolves.toBe('DISCARDED');
      expect(offers.offers[0]).toMatchObject({ status: 'DISCARDED', discardReason: reason });
      expect(publisher.published).toHaveLength(0);
      expect(links.requested).toHaveLength(0);
    },
  );

  it('filtros do monitor: desconto mínimo, loja e palavra-chave descartam antes de gastar link da cota', async () => {
    const strict = makeMonitor({ minDiscountPct: 50 });
    await expect(service.process(strict, offer, NOON)).resolves.toBe('DISCARDED');
    expect(offers.offers[0]!.discardReason).toBe('BELOW_MIN_DISCOUNT');
    expect(links.requested).toHaveLength(0);
  });

  it('link de afiliado recusado (sem tag, cota do plano) descarta e não publica', async () => {
    links.next = { ok: false, reason: 'NO_AFFILIATE_LINK' };
    await expect(service.process(monitor, offer, NOON)).resolves.toBe('DISCARDED');
    expect(offers.offers[0]!.discardReason).toBe('NO_AFFILIATE_LINK');
    expect(publisher.published).toHaveLength(0);
  });

  it('ritmo do canal pediu para esperar: HELD, a oferta continua na fila', async () => {
    publisher.error = new PublishHeldError();
    await expect(service.process(monitor, offer, NOON)).resolves.toBe('HELD');
    expect(offers.byStatus('QUEUED')).toHaveLength(1);
  });

  it('erro de infraestrutura: FAILED (conta para o disjuntor) e a oferta continua na fila', async () => {
    publisher.error = new Error('redis fora');
    await expect(service.process(monitor, offer, NOON)).resolves.toBe('FAILED');
    expect(offers.byStatus('QUEUED')).toHaveLength(1);
  });

  it('exceção inesperada em qualquer passo vira FAILED, nunca derruba o ciclo', async () => {
    jest.spyOn(facts, 'lookup').mockRejectedValueOnce(new Error('timeout'));
    await expect(service.process(monitor, offer, NOON)).resolves.toBe('FAILED');
  });
});
