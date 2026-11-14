import { Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';

/**
 * Configuração do bot do Telegram por grupo (BR-CHAN-012). Hoje só o link automático. Classe separada do
 * `TelegramBotService` (roteamento de comandos e vínculo de conta) por mudar por outro motivo.
 *
 * Quem pode alterar NÃO é decidido aqui: o `TelegramBotService` confere antes, na API do Telegram, que quem
 * pediu é administrador do grupo. Este serviço só lê e grava.
 */
@Injectable()
export class TelegramGroupSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Sem linha para o grupo = padrão ligado (o comportamento de antes desta configuração existir). */
  async isAutoLinkEnabled(groupId: string): Promise<boolean> {
    const setting = await this.prisma.botGroupSetting.findUnique({
      where: { platform_groupId: { platform: 'TELEGRAM', groupId } },
      select: { autoLinkEnabled: true },
    });
    return setting?.autoLinkEnabled ?? true;
  }

  async setAutoLink(groupId: string, enabled: boolean, changedByTelegramId: string): Promise<void> {
    await this.prisma.botGroupSetting.upsert({
      where: { platform_groupId: { platform: 'TELEGRAM', groupId } },
      create: {
        platform: 'TELEGRAM',
        groupId,
        autoLinkEnabled: enabled,
        updatedByExternalId: changedByTelegramId,
      },
      update: { autoLinkEnabled: enabled, updatedByExternalId: changedByTelegramId },
    });
  }
}
