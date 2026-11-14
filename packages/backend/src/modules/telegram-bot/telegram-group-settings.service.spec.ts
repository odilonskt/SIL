import { PrismaService } from '../shared/prisma/prisma.service';
import { TelegramGroupSettingsService } from './telegram-group-settings.service';

describe('TelegramGroupSettingsService', () => {
  let prisma: { botGroupSetting: { findUnique: jest.Mock; upsert: jest.Mock } };
  let service: TelegramGroupSettingsService;

  beforeEach(() => {
    prisma = { botGroupSetting: { findUnique: jest.fn(), upsert: jest.fn() } };
    service = new TelegramGroupSettingsService(prisma as unknown as PrismaService);
  });

  describe('isAutoLinkEnabled', () => {
    it('sem linha para o grupo: ligado (o comportamento de antes da configuração existir)', async () => {
      prisma.botGroupSetting.findUnique.mockResolvedValue(null);

      await expect(service.isAutoLinkEnabled('-100123')).resolves.toBe(true);
    });

    it.each([true, false])('devolve o valor gravado (%s)', async (stored) => {
      prisma.botGroupSetting.findUnique.mockResolvedValue({ autoLinkEnabled: stored });

      await expect(service.isAutoLinkEnabled('-100123')).resolves.toBe(stored);
    });

    it('busca pela chave (plataforma TELEGRAM, id do grupo) e não por outra plataforma', async () => {
      prisma.botGroupSetting.findUnique.mockResolvedValue(null);

      await service.isAutoLinkEnabled('-100123');

      expect(prisma.botGroupSetting.findUnique).toHaveBeenCalledWith({
        where: { platform_groupId: { platform: 'TELEGRAM', groupId: '-100123' } },
        select: { autoLinkEnabled: true },
      });
    });
  });

  describe('setAutoLink', () => {
    it('upsert pela chave do grupo, registrando quem alterou', async () => {
      await service.setAutoLink('-100123', false, '777');

      expect(prisma.botGroupSetting.upsert).toHaveBeenCalledWith({
        where: { platform_groupId: { platform: 'TELEGRAM', groupId: '-100123' } },
        create: {
          platform: 'TELEGRAM',
          groupId: '-100123',
          autoLinkEnabled: false,
          updatedByExternalId: '777',
        },
        update: { autoLinkEnabled: false, updatedByExternalId: '777' },
      });
    });
  });
});
