import { NotFoundException } from '@nestjs/common';
import { AffiliateLinksService } from './affiliate-links.service';

describe('AffiliateLinksService.registerClickAndGetTarget', () => {
  let prisma: {
    affiliateLink: { findUnique: jest.Mock };
    affiliateLinkClick: { create: jest.Mock };
  };
  let redis: { claimOnce: jest.Mock };
  let service: AffiliateLinksService;

  beforeEach(() => {
    prisma = {
      affiliateLink: { findUnique: jest.fn().mockResolvedValue({ generatedUrl: 'https://t/x' }) },
      affiliateLinkClick: { create: jest.fn() },
    };
    const seen = new Set<string>();
    redis = { claimOnce: jest.fn(async (k: string) => !seen.has(k) && !!seen.add(k)) };
    service = new AffiliateLinksService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      redis as never,
    );
  });

  it('link inexistente dá 404 sem gravar clique', async () => {
    prisma.affiliateLink.findUnique.mockResolvedValue(null);
    await expect(service.registerClickAndGetTarget('l1', '1.1.1.1')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.affiliateLinkClick.create).not.toHaveBeenCalled();
  });

  it('cinco cliques do mesmo IP gravam uma vez e sempre devolvem generatedUrl', async () => {
    for (let i = 0; i < 5; i++) {
      await expect(service.registerClickAndGetTarget('l1', '1.1.1.1', 'ua')).resolves.toBe(
        'https://t/x',
      );
    }
    expect(prisma.affiliateLinkClick.create).toHaveBeenCalledTimes(1);
  });

  it('IPs diferentes gravam duas vezes; chave com sha256 e janela de 600 s', async () => {
    await service.registerClickAndGetTarget('l1', '1.1.1.1');
    await service.registerClickAndGetTarget('l1', '2.2.2.2');
    expect(prisma.affiliateLinkClick.create).toHaveBeenCalledTimes(2);
    const [key, ttl] = redis.claimOnce.mock.calls[0];
    expect(key).toMatch(/^dedupe:affiliate-click:l1:[0-9a-f]{64}$/);
    expect(key).not.toContain('1.1.1.1');
    expect(ttl).toBe(600);
  });

  it('ip ausente pula o dedupe, grava sempre e devolve generatedUrl', async () => {
    for (let i = 0; i < 2; i++) {
      await expect(service.registerClickAndGetTarget('l1')).resolves.toBe('https://t/x');
    }
    expect(redis.claimOnce).not.toHaveBeenCalled();
    expect(prisma.affiliateLinkClick.create).toHaveBeenCalledTimes(2);
  });

  it('Redis falhando (claimOnce true) grava', async () => {
    redis.claimOnce.mockResolvedValue(true);
    await service.registerClickAndGetTarget('l1', '1.1.1.1');
    expect(prisma.affiliateLinkClick.create).toHaveBeenCalledTimes(1);
  });
});
