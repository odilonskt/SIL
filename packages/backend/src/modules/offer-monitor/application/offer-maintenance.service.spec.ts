import { NOON } from '../testing/fixtures';
import { FakeOfferRepo, FakePolicy } from '../testing/in-memory';
import { OfferMaintenanceService } from './offer-maintenance.service';

describe('OfferMaintenanceService (retenção)', () => {
  it('apaga só o que passou da retenção (30 dias) e devolve quantas saíram', async () => {
    const offers = new FakeOfferRepo();
    await offers.enqueue('m1', { dedupeHash: 'a', url: 'https://loja.com/a', expiresAt: NOON });
    await offers.enqueue('m1', { dedupeHash: 'b', url: 'https://loja.com/b', expiresAt: NOON });
    offers.offers[0]!.createdAt = new Date(NOON.getTime() - 31 * 86_400_000);
    offers.offers[1]!.createdAt = new Date(NOON.getTime() - 29 * 86_400_000);
    const service = new OfferMaintenanceService(offers, new FakePolicy());
    expect(await service.purgeExpired(NOON)).toBe(1);
    expect(offers.offers.map((o) => o.url)).toEqual(['https://loja.com/b']);
  });
});
