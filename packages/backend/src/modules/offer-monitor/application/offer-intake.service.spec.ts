import { makeMonitor, NOON } from '../testing/fixtures';
import { FakeFilter, FakeOfferRepo, FakePolicy } from '../testing/in-memory';
import { OfferIntakeService } from './offer-intake.service';

describe('OfferIntakeService (entrada única da fila)', () => {
  let offers: FakeOfferRepo;
  let intake: OfferIntakeService;
  const monitor = makeMonitor();

  const build = (policy = {}) => {
    offers = new FakeOfferRepo();
    intake = new OfferIntakeService(offers, new FakeFilter(), new FakePolicy(policy));
  };

  beforeEach(() => build());

  it('só link candidato entra: navegação, vídeo e rede social ficam de fora', async () => {
    const queued = await intake.intake(
      monitor,
      [
        'https://youtube.com/watch?v=x',
        'https://instagram.com/p/1',
        'https://loja.com/p/1',
        'lixo',
      ],
      NOON,
    );
    expect(queued).toBe(1);
    expect(offers.offers.map((o) => o.url)).toEqual(['https://loja.com/p/1']);
  });

  it('a mesma oferta com rastreadores diferentes é ignorada, sem gravar linha nova', async () => {
    await intake.intake(monitor, ['https://loja.com/p/1?utm_source=a'], NOON);
    const again = await intake.intake(monitor, ['https://LOJA.com/p/1/?fbclid=b'], NOON);
    expect(again).toBe(0);
    expect(offers.offers).toHaveLength(1);
  });

  it('depois da janela de dedupe a oferta pode voltar', async () => {
    await intake.intake(monitor, ['https://loja.com/p/1'], NOON);
    const later = new Date(NOON.getTime() + 25 * 3_600_000);
    offers.offers[0]!.createdAt = NOON;
    expect(await intake.intake(monitor, ['https://loja.com/p/1'], later)).toBe(1);
  });

  it('o dedupe é por monitor: o mesmo link em outro monitor entra', async () => {
    await intake.intake(monitor, ['https://loja.com/p/1'], NOON);
    expect(await intake.intake(makeMonitor({ id: 'outro' }), ['https://loja.com/p/1'], NOON)).toBe(
      1,
    );
  });

  it('passou do teto: a mais antiga é descartada com QUEUE_FULL e as novas ficam', async () => {
    build({ queueMax: 2 });
    await intake.intake(
      monitor,
      ['https://loja.com/p/1', 'https://loja.com/p/2', 'https://loja.com/p/3'],
      NOON,
    );
    expect(offers.byStatus('QUEUED').map((o) => o.url)).toEqual([
      'https://loja.com/p/2',
      'https://loja.com/p/3',
    ]);
    expect(offers.byStatus('DISCARDED')).toMatchObject([
      { url: 'https://loja.com/p/1', discardReason: 'QUEUE_FULL' },
    ]);
  });

  it('a oferta nasce com validade (TTL) e, vencida, é descartada na próxima entrada', async () => {
    await intake.intake(monitor, ['https://loja.com/p/1'], NOON);
    expect(offers.offers[0]!.expiresAt.getTime()).toBe(NOON.getTime() + 120 * 60_000);
    const muchLater = new Date(NOON.getTime() + 3 * 3_600_000);
    await intake.intake(monitor, ['https://loja.com/p/2'], muchLater);
    expect(offers.offers.find((o) => o.url === 'https://loja.com/p/1')).toMatchObject({
      status: 'DISCARDED',
      discardReason: 'EXPIRED',
    });
  });

  it('só a URL é guardada (nada de texto, nome ou telefone)', async () => {
    await intake.intake(monitor, ['https://loja.com/p/1'], NOON);
    expect(Object.keys(offers.offers[0]!).sort()).toEqual([
      'createdAt',
      'dedupeHash',
      'discardReason',
      'expiresAt',
      'id',
      'monitorId',
      'publishedAt',
      'salesPostId',
      'status',
      'url',
    ]);
  });
});
