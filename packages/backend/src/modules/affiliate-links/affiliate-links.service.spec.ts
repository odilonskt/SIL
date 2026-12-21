import { NotFoundException } from '@nestjs/common';
import { AffiliateLinksService } from './affiliate-links.service';

describe('AffiliateLinksService.registerClickAndGetTarget', () => {
  let prisma: {
    affiliateLink: { findUnique: jest.Mock };
    affiliateLinkClick: { create: jest.Mock };
    salesPostTarget: { findUnique: jest.Mock };
  };
  let redis: { claimOnce: jest.Mock };
  let config: { get: jest.Mock };
  let service: AffiliateLinksService;

  beforeEach(() => {
    prisma = {
      affiliateLink: { findUnique: jest.fn().mockResolvedValue({ generatedUrl: 'https://t/x' }) },
      affiliateLinkClick: { create: jest.fn() },
      salesPostTarget: { findUnique: jest.fn() },
    };
    const seen = new Set<string>();
    redis = { claimOnce: jest.fn(async (k: string) => !seen.has(k) && !!seen.add(k)) };
    config = { get: jest.fn((_key: string, def?: unknown) => def) };
    service = new AffiliateLinksService(
      prisma as never,
      {} as never,
      config as never,
      {} as never,
      {} as never,
      redis as never,
    );
  });

  describe('dado um link inexistente', () => {
    it('quando o redirect é chamado, então lança 404 e não grava clique', async () => {
      prisma.affiliateLink.findUnique.mockResolvedValue(null);
      await expect(service.registerClickAndGetTarget('l1', '1.1.1.1')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.affiliateLinkClick.create).not.toHaveBeenCalled();
    });
  });

  describe('dado um generatedUrl que não é https', () => {
    it.each(['javascript:alert(1)', 'http://loja.com/x', 'data:text/html,x'])(
      'quando é %s, então lança 404 e não grava clique',
      async (generatedUrl) => {
        prisma.affiliateLink.findUnique.mockResolvedValue({ generatedUrl });
        await expect(service.registerClickAndGetTarget('l1', '1.1.1.1')).rejects.toThrow(
          NotFoundException,
        );
        expect(prisma.affiliateLinkClick.create).not.toHaveBeenCalled();
      },
    );
  });

  // Critério: "clique repetido do mesmo IP no mesmo link dentro da janela conta uma vez".
  describe('dado um link válido e cliques repetidos do mesmo IP dentro da janela de dedupe', () => {
    it('quando chamado 5 vezes, então grava só uma vez e sempre devolve a generatedUrl', async () => {
      for (let i = 0; i < 5; i++) {
        await expect(service.registerClickAndGetTarget('l1', '1.1.1.1', 'ua')).resolves.toBe(
          'https://t/x',
        );
      }
      expect(prisma.affiliateLinkClick.create).toHaveBeenCalledTimes(1);
    });

    it('quando os IPs são diferentes, então grava duas vezes com chave sha256 e a janela padrão de 600s', async () => {
      await service.registerClickAndGetTarget('l1', '1.1.1.1');
      await service.registerClickAndGetTarget('l1', '2.2.2.2');
      expect(prisma.affiliateLinkClick.create).toHaveBeenCalledTimes(2);
      const [key, ttl] = redis.claimOnce.mock.calls[0];
      expect(key).toMatch(/^dedupe:affiliate-click:l1:[0-9a-f]{64}$/);
      expect(key).not.toContain('1.1.1.1');
      expect(ttl).toBe(600);
    });

    it('quando CLICK_DEDUP_SECONDS (env.schema) tem outro valor, então a janela de dedupe usa esse valor', async () => {
      config.get.mockImplementation((key: string) =>
        key === 'CLICK_DEDUP_SECONDS' ? 30 : undefined,
      );
      await service.registerClickAndGetTarget('l1', '1.1.1.1');
      const [, ttl] = redis.claimOnce.mock.calls[0];
      expect(ttl).toBe(30);
    });

    it('quando o IP está ausente, então pula o dedupe e grava sempre', async () => {
      for (let i = 0; i < 2; i++) {
        await expect(service.registerClickAndGetTarget('l1')).resolves.toBe('https://t/x');
      }
      expect(redis.claimOnce).not.toHaveBeenCalled();
      expect(prisma.affiliateLinkClick.create).toHaveBeenCalledTimes(2);
    });

    it('quando o Redis falha ao reivindicar a chave (claimOnce resolve true), então grava mesmo assim', async () => {
      redis.claimOnce.mockResolvedValue(true);
      await service.registerClickAndGetTarget('l1', '1.1.1.1');
      expect(prisma.affiliateLinkClick.create).toHaveBeenCalledTimes(1);
    });
  });

  // Critério: "Clique com `t` válido grava `salesPostTargetId`; `t` de outro
  // usuário/link é ignorado e o redirect responde 302 normalmente".
  describe('quando o clique tem um `t` válido do mesmo link', () => {
    it('grava salesPostTargetId e platform no clique, e o redirect segue normal', async () => {
      prisma.salesPostTarget.findUnique.mockResolvedValue({
        id: 'target-1',
        salesPost: { affiliateLinkId: 'l1' },
        connection: { platform: 'TELEGRAM' },
      });

      await expect(
        service.registerClickAndGetTarget('l1', '1.1.1.1', 'ua', 'target-1'),
      ).resolves.toBe('https://t/x');

      expect(prisma.affiliateLinkClick.create).toHaveBeenCalledWith({
        data: {
          affiliateLinkId: 'l1',
          ip: '1.1.1.1',
          userAgent: 'ua',
          salesPostTargetId: 'target-1',
          platform: 'TELEGRAM',
          isBot: false,
        },
      });
    });

    it('conexão removida (#70): o clique antigo ainda grava a plataforma copiada no alvo', async () => {
      prisma.salesPostTarget.findUnique.mockResolvedValue({
        id: 'target-1',
        salesPost: { affiliateLinkId: 'l1' },
        platform: 'DISCORD',
        connection: null,
      });

      await service.registerClickAndGetTarget('l1', '1.1.1.1', 'ua', 'target-1');

      expect(prisma.affiliateLinkClick.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ salesPostTargetId: 'target-1', platform: 'DISCORD' }),
      });
    });
  });

  describe('quando `t` pertence a outro link', () => {
    it('ignora a origem (grava sem salesPostTargetId/platform) e ainda responde 302', async () => {
      prisma.salesPostTarget.findUnique.mockResolvedValue({
        id: 'target-1',
        salesPost: { affiliateLinkId: 'OUTRO_LINK' },
        connection: { platform: 'TELEGRAM' },
      });

      await expect(
        service.registerClickAndGetTarget('l1', '1.1.1.1', 'ua', 'target-1'),
      ).resolves.toBe('https://t/x');

      expect(prisma.affiliateLinkClick.create).toHaveBeenCalledWith({
        data: {
          affiliateLinkId: 'l1',
          ip: '1.1.1.1',
          userAgent: 'ua',
          salesPostTargetId: null,
          platform: null,
          isBot: false,
        },
      });
    });
  });

  describe('quando `t` não existe', () => {
    it('ignora a origem e não lança erro', async () => {
      prisma.salesPostTarget.findUnique.mockResolvedValue(null);

      await expect(
        service.registerClickAndGetTarget('l1', '1.1.1.1', 'ua', 'nao-existe'),
      ).resolves.toBe('https://t/x');

      expect(prisma.affiliateLinkClick.create).toHaveBeenCalledWith({
        data: {
          affiliateLinkId: 'l1',
          ip: '1.1.1.1',
          userAgent: 'ua',
          salesPostTargetId: null,
          platform: null,
          isBot: false,
        },
      });
    });
  });

  describe('quando `t` está ausente', () => {
    it('grava o clique sem origem, sem consultar SalesPostTarget', async () => {
      await service.registerClickAndGetTarget('l1', '1.1.1.1', 'ua');

      expect(prisma.salesPostTarget.findUnique).not.toHaveBeenCalled();
      expect(prisma.affiliateLinkClick.create).toHaveBeenCalledWith({
        data: {
          affiliateLinkId: 'l1',
          ip: '1.1.1.1',
          userAgent: 'ua',
          salesPostTargetId: null,
          platform: null,
          isBot: false,
        },
      });
    });
  });

  // Critério: "user-agent de robô conhecido fica com isBot = true e fora das
  // contagens do usuário" (exclusão das contagens é testada em analytics.service.spec.ts).
  describe('classificação de robô por userAgent', () => {
    it.each([
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'facebookexternalhit/1.1',
      'TelegramBot (like TwitterBot)',
      'curl/8.4.0',
      'python-requests/2.31.0',
    ])(
      'quando o userAgent é de um robô conhecido (%s), então grava isBot=true',
      async (userAgent) => {
        await service.registerClickAndGetTarget('l1', '1.1.1.1', userAgent);
        expect(prisma.affiliateLinkClick.create).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ isBot: true }) }),
        );
      },
    );

    it('quando o userAgent é de um navegador comum, então grava isBot=false', async () => {
      await service.registerClickAndGetTarget(
        'l1',
        '1.1.1.1',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
      );
      expect(prisma.affiliateLinkClick.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ isBot: false }) }),
      );
    });
  });
});

// Critério: "Dois alvos (canais) do mesmo post geram URLs com `t` diferentes"
// (a geração do id por target é testada em campaigns.service.spec.ts; aqui
// só a montagem da URL a partir de um id já conhecido).
describe('AffiliateLinksService.shortUrlFor', () => {
  it('dado nenhum salesPostTargetId, devolve a URL base sem query', () => {
    const config = { get: jest.fn().mockReturnValue('https://api.example.com') };
    const service = new AffiliateLinksService(
      {} as never,
      {} as never,
      config as never,
      {} as never,
      {} as never,
      {} as never,
    );
    expect(service.shortUrlFor('link-1')).toBe('https://api.example.com/api/v1/r/link-1');
  });

  it('dado um salesPostTargetId, embute `?t=` na URL', () => {
    const config = { get: jest.fn().mockReturnValue('https://api.example.com') };
    const service = new AffiliateLinksService(
      {} as never,
      {} as never,
      config as never,
      {} as never,
      {} as never,
      {} as never,
    );
    expect(service.shortUrlFor('link-1', 'target-9')).toBe(
      'https://api.example.com/api/v1/r/link-1?t=target-9',
    );
  });
});
