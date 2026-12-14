import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { SocialPlatform } from 'generated/prisma/client';
import {
  assertConnectionNotInUse,
  promoteCampaignPrimary,
} from '../shared/prisma/connection-usage';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { fetchWithTimeout } from '../shared/http/fetch-with-timeout';
import { isDiscordWebhookUrl } from '../shared/http/egress-guard';
import { CreateSocialConnectionDto } from './dto/create-social-connection.dto';

const PROVIDER_TO_PLATFORM: Record<string, SocialPlatform> = {
  telegram: 'TELEGRAM',
  discord: 'DISCORD',
};

@Injectable()
export class SocialConnectionsService {
  constructor(
    private prisma: PrismaService,
    private cryptoService: CredentialCryptoService,
    private planAccess: PlanAccessService,
  ) {}

  async createOrUpdate(userId: string, dto: CreateSocialConnectionDto) {
    this.validateCredential(dto.provider, dto.credential);
    // Token de bot ou webhook do próprio usuário: só com `Plan.allowOwnBot` (BR-CHAN-020), antes de qualquer chamada
    // de rede e de qualquer gravação.
    await this.planAccess.assertCanUseOwnBot(userId);

    // Test connection antes de salvar
    const testResult = await this.testConnection(dto.provider, dto.credential);
    if (!testResult.success) {
      throw new BadRequestException(`Falha ao conectar com ${dto.provider}: ${testResult.error}`);
    }

    const platform = PROVIDER_TO_PLATFORM[dto.provider];
    if (!platform) {
      throw new BadRequestException(`Provedor desconhecido: ${dto.provider}`);
    }

    // Só os campos conhecidos são gravados: `viaPlatformBot` é do /conectar e faria o publisher usar o token do SIL.
    const { viaPlatformBot: _ignored, ...ownCredential } = dto.credential;
    void _ignored;
    const encryptedCredential = this.cryptoService.encrypt(JSON.stringify(ownCredential));

    const existing = await this.prisma.socialConnection.findFirst({
      // Nunca reaproveita a conexão do bot do SIL (chat verificado pelo /conectar): ela não se edita por aqui.
      where: { userId, platform, viaPlatformBot: false },
    });

    if (existing) {
      await this.prisma.auditLog.create({
        data: {
          action: 'SOCIAL_CONNECTION_UPDATED',
          entity: 'SocialConnection',
          entityId: existing.id,
          userId,
        },
      });

      return this.prisma.socialConnection.update({
        where: { id: existing.id },
        data: { credential: encryptedCredential },
      });
    }

    // Teto de grupos/canais do plano, sob trava do usuário e na mesma transação da criação.
    return this.prisma.$transaction(async (tx) => {
      await this.planAccess.assertCanCreateConnection(userId, tx);
      await tx.auditLog.create({
        data: {
          action: 'SOCIAL_CONNECTION_CREATED',
          entity: 'SocialConnection',
          entityId: '',
          userId,
        },
      });

      return tx.socialConnection.create({
        data: {
          userId,
          platform,
          credential: encryptedCredential,
          label: `${dto.provider} Connection`,
        },
      });
    });
  }

  async getByUser(userId: string, provider?: string) {
    const platform = provider ? PROVIDER_TO_PLATFORM[provider] : undefined;

    if (provider && !platform) {
      throw new BadRequestException(`Provedor desconhecido: ${provider}`);
    }

    const connections = await this.prisma.socialConnection.findMany({
      where: {
        userId,
        ...(platform && { platform }),
      },
      select: {
        id: true,
        platform: true,
        label: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return connections;
  }

  async getDecryptedCredential(userId: string, provider: string) {
    const platform = PROVIDER_TO_PLATFORM[provider];

    if (!platform) {
      throw new BadRequestException(`Provedor desconhecido: ${provider}`);
    }

    const connection = await this.prisma.socialConnection.findFirst({
      where: { userId, platform },
      select: { credential: true },
    });

    if (!connection) {
      return null;
    }

    try {
      const decrypted = this.cryptoService.decrypt(connection.credential);
      return decrypted;
    } catch {
      return null;
    }
  }

  async delete(userId: string, connectionId: string) {
    const connection = await this.prisma.socialConnection.findFirst({
      where: { id: connectionId, userId },
    });

    if (!connection) {
      throw new NotFoundException('Conexão não encontrada');
    }

    // Com envio agendado ou campanha ativa a remoção é recusada (409), como em automation/social-connections (#70).
    await assertConnectionNotInUse(this.prisma, userId, connectionId);

    await this.prisma.auditLog.create({
      data: {
        action: 'SOCIAL_CONNECTION_REVOKED',
        entity: 'SocialConnection',
        entityId: connectionId,
        userId,
      },
    });

    await promoteCampaignPrimary(this.prisma, userId, connectionId);

    return this.prisma.socialConnection.delete({
      where: { id: connectionId },
    });
  }

  private validateCredential(provider: string, credential: Record<string, unknown>): void {
    const validators: Record<string, (c: Record<string, unknown>) => boolean> = {
      telegram: (c) => typeof c.botToken === 'string' && typeof c.chatId === 'string',
      // Só o webhook oficial (#28): qualquer outro host seria SSRF a partir do servidor.
      discord: (c) => isDiscordWebhookUrl(c.webhookUrl),
    };

    const validator = validators[provider];
    if (!validator || !validator(credential)) {
      throw new BadRequestException(`Credencial inválida para ${provider}`);
    }
  }

  private async testConnection(
    provider: string,
    credential: Record<string, unknown>,
  ): Promise<{ success: boolean; error?: string; data?: Record<string, unknown> }> {
    try {
      if (provider === 'telegram') {
        return await this.testTelegram(credential as Record<string, string>);
      }

      if (provider === 'discord') {
        return await this.testDiscord(credential as Record<string, string>);
      }

      return { success: false, error: 'Provedor desconhecido' };
    } catch {
      // Mensagem fixa: o erro de rede pode trazer detalhe interno (host, IP, porta).
      return { success: false, error: 'Falha de rede ao testar a conexão' };
    }
  }

  private async testTelegram(credential: Record<string, string>) {
    const api = `https://api.telegram.org/bot${credential.botToken}`;
    const response = await fetchWithTimeout(`${api}/getMe`);

    if (!response.ok) {
      return {
        success: false,
        error: 'Token de Telegram inválido',
      };
    }

    const data = (await response.json()) as { result?: { id?: number; first_name?: string } };
    const botId = data.result?.id;
    if (typeof botId !== 'number') {
      return { success: false, error: 'Resposta inesperada do Telegram ao validar o bot.' };
    }

    // Só o token válido não basta: sem estar no chat e ser admin, a publicação falharia depois. Mensagens fixas:
    // nunca repassam corpo da API nem o token.
    const chatId = encodeURIComponent(credential.chatId);
    // Chat privado (id positivo): não há "admin"; basta o bot alcançar o chat.
    const isPrivateChat = /^\d+$/.test(credential.chatId);
    const check = await fetchWithTimeout(
      isPrivateChat
        ? `${api}/getChat?chat_id=${chatId}`
        : `${api}/getChatMember?chat_id=${chatId}&user_id=${botId}`,
    );
    if (!check.ok) {
      return {
        success: false,
        error:
          'O bot não encontrou o chat informado. Adicione o bot ao grupo ou canal e confira o ID.',
      };
    }
    if (!isPrivateChat) {
      const member = (await check.json().catch(() => ({}))) as {
        result?: { status?: string; can_post_messages?: boolean };
      };
      if (!['administrator', 'creator'].includes(member.result?.status ?? '')) {
        return {
          success: false,
          error: 'O bot precisa ser administrador do grupo ou canal para publicar.',
        };
      }
      // Em canal, admin sem "publicar mensagens" vem com false; em grupo o campo não existe.
      if (member.result?.can_post_messages === false) {
        return {
          success: false,
          error: 'O bot é administrador, mas não tem permissão para publicar mensagens no canal.',
        };
      }
    }

    return {
      success: true,
      data: {
        botName: data.result?.first_name ?? 'Bot',
        testAt: new Date().toISOString(),
      },
    };
  }

  private async testDiscord(credential: Record<string, string>) {
    if (!isDiscordWebhookUrl(credential.webhookUrl)) {
      return { success: false, error: 'Webhook de Discord inválido' };
    }
    const response = await fetchWithTimeout(credential.webhookUrl, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: '✅ Teste de conexão com SIL',
      }),
    });

    if (!response.ok) {
      return {
        success: false,
        error: 'Webhook de Discord inválido',
      };
    }

    return {
      success: true,
      data: {
        testAt: new Date().toISOString(),
      },
    };
  }
}
