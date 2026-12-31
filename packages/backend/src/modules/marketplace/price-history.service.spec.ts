import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PriceHistoryService } from './price-history.service';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
const product = {
  title: 'Fone',
  externalId: '42',
  price: 80,
  originalPrice: 300,
  currency: 'BRL',
};

function build(history: object[]) {
  const table = {
    findMany: jest.fn().mockResolvedValue(history),
    create: jest.fn(),
    update: jest.fn(),
  };
  const service = new PriceHistoryService(
    { productPriceSnapshot: table } as unknown as PrismaService,
    new ConfigService({}),
  );
  return { service, table };
}

describe('PriceHistoryService.verify', () => {
  it('sem histórico, grava o preço e devolve o produto sem o "de" da loja', async () => {
    const { service, table } = build([]);

    const result = await service.verify('SHOPEE', product);

    expect(result.originalPrice).toBeUndefined();
    expect(result.price).toBe(80);
    expect(table.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ marketplace: 'SHOPEE', externalId: '42', price: 80 }),
    });
  });

  it('com queda observada, troca o "de" da loja pelo do histórico', async () => {
    const { service } = build([
      { id: 's1', price: 100, capturedAt: daysAgo(20), lastSeenAt: daysAgo(1) },
    ]);

    await expect(service.verify('SHOPEE', product)).resolves.toMatchObject({ originalPrice: 100 });
  });

  it('preço igual ao último não cria linha nova', async () => {
    const { service, table } = build([
      { id: 's1', price: 80, capturedAt: daysAgo(10), lastSeenAt: daysAgo(2) },
    ]);

    await service.verify('SHOPEE', product);

    expect(table.create).not.toHaveBeenCalled();
    expect(table.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { lastSeenAt: expect.any(Date) },
    });
  });

  it('sem id do item não grava nem promete desconto', async () => {
    const { service, table } = build([]);

    const result = await service.verify('SHOPEE', { ...product, externalId: undefined });

    expect(result.originalPrice).toBeUndefined();
    expect(table.findMany).not.toHaveBeenCalled();
  });
});
