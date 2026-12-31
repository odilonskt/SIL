import { ConfigService } from '@nestjs/config';
import { NotFoundException } from '@nestjs/common';
import { egressTransport } from '../shared/http/safe-fetch';
import { CanvasRenderInput } from './canvas-renderer';
import { OfferCardData, OfferCardService } from './offer-card.service';

const DATA: OfferCardData = {
  format: 'feed',
  theme: 'light',
  title: 'Fone',
  price: 80,
  originalPrice: 100,
  imageUrl: 'https://http2.mlstatic.com/a.jpg',
  link: 'https://loja.example/x',
};

function build(env: Record<string, string> = {}) {
  const renderer = { render: jest.fn().mockResolvedValue(Buffer.from('png')) };
  const config = new ConfigService({
    API_BASE_URL: 'https://api.example',
    CANVAS_UPLOAD_URL_SECRET: 's'.repeat(32),
    ...env,
  });
  return { service: new OfferCardService(config, renderer), renderer };
}

const drawn = (renderer: { render: jest.Mock }) =>
  (renderer.render.mock.calls[0]![0] as CanvasRenderInput).document;
const texts = (renderer: { render: jest.Mock }) => drawn(renderer).layers.map((l) => l.text);
const query = (url: string) => {
  const { searchParams } = new URL(url);
  return [searchParams.get('d'), searchParams.get('s')] as const;
};

describe('OfferCardService', () => {
  let fetch: jest.SpyInstance;
  beforeEach(() => {
    fetch = jest
      .spyOn(egressTransport, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response('img')));
  });
  afterEach(() => fetch.mockRestore());

  it.each([
    ['feed', 1080, 1080],
    ['stories', 1080, 1920],
  ] as const)('formato %s sai com %ix%i e o selo calculado', async (format, width, height) => {
    const { service, renderer } = build();

    await service.create({ ...DATA, format });

    expect(drawn(renderer)).toMatchObject({ width, height });
    expect(texts(renderer)).toContain('20% OFF');
  });

  it.each([null, 80, 70])('preço anterior %p não mostra selo nem "De"', async (originalPrice) => {
    const { service, renderer } = build();

    await service.create({ ...DATA, originalPrice });

    expect(texts(renderer).join(' ')).not.toMatch(/OFF|De /);
  });

  it.each([
    'https://evil.example/a.jpg',
    'https://mlstatic.com.evil.example/a.jpg',
    'http://http2.mlstatic.com/a.jpg',
    'https://127.0.0.1/a.jpg',
  ])('não busca imagem fora das lojas: %s', async (imageUrl) => {
    const { service } = build();

    await expect(service.create({ ...DATA, imageUrl })).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sem API pública em https não há cartão', async () => {
    const { service } = build({ API_BASE_URL: 'http://localhost:3001' });

    await expect(service.create(DATA)).resolves.toBeNull();
  });

  it('a URL assinada reabre o cartão; adulterada ou vencida, 404', async () => {
    const { service } = build();
    const [d, s] = query((await service.create(DATA))!);
    const [oldD, oldS] = query((await service.create(DATA, new Date('2020-01-01')))!);
    const forged = Buffer.from(JSON.stringify({ ...DATA, price: 1, expires: 9e15 })).toString(
      'base64url',
    );

    await expect(service.open(d, s)).resolves.toEqual(Buffer.from('png'));
    await expect(service.open(forged, s)).rejects.toThrow(NotFoundException);
    await expect(service.open(oldD, oldS)).rejects.toThrow(NotFoundException);
    await expect(service.open(undefined, s)).rejects.toThrow(NotFoundException);
  });
});
