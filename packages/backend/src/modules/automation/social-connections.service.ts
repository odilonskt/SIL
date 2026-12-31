import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { isDiscordWebhookUrl } from '../shared/http/egress-guard';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { assertConnectionNotInUse } from '../shared/prisma/connection-usage';
import { promoteCampaignPrimary } from '../shared/prisma/connection-usage';
import { deleteOwned, updateOwned } from '../shared/prisma/owned-write';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import {
  CreateSocialConnectionDto,
  UpdateSocialConnectionDto,
} from './dto/create-social-connection.dto';
import { SocialPlatform } from '../../../generated/prisma/client';

// Credencial gravada (cifrada) na conexão de WhatsApp em envio assistido: nada a guardar (#176).
const ASSISTED_CREDENTIAL = '{}';

// Aqui o Telegram e o Discord são sempre credencial do próprio usuário (bot ou webhook próprio): só com
// `Plan.allowOwnBot` (BR-CHAN-020). A conexão pelo bot da plataforma tem rota própria.
const OWN_BOT_PLATFORMS: ReadonlySet<SocialPlatform> = new Set(['TELEGRAM', 'DISCORD']);

const CONNECTION_SUMMARY_SELECT = {
  id: true,
  platform: true,
  label: true,
  isActive: true,
  createdAt: true,
} as const;

const ADMIN_CONNECTION_SELECT = {
  ...CONNECTION_SUMMARY_SELECT,
  user: { select: { id: true, name: true, email: true } },
} as const;

// Mesmos nomes de ação do módulo `social-connections`, para a trilha de auditoria ter um vocabulário só (#74).
type ConnectionAuditAction =
  'SOCIAL_CONNECTION_CREATED' | 'SOCIAL_CONNECTION_UPDATED' | 'SOCIAL_CONNECTION_REVOKED';

/** Grava a auditoria no mesmo cliente (ou transação) da mudança, sem credencial nem rótulo no registro. */
function recordConnectionAudit(
  client: Pick<PrismaService, 'auditLog'>,
  action: ConnectionAuditAction,
  entityId: string,
  userId: string,
) {
  return client.auditLog.create({
    data: { action, entity: 'SocialConnection', entityId, userId },
  });
}

@Injectable()
export class SocialConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialCrypto: CredentialCryptoService,
    private readonly planAccess: PlanAccessService,
  ) {}

  async create(userId: string, dto: CreateSocialConnectionDto) {
    // A Z-API tem rotas próprias (`/zapi/*`): termo de risco, verificação de grupo (bot admin + só admin fala) e
    // limites anti-banimento. Criar por aqui pularia tudo isso.
    if (dto.platform === 'WHATSAPP_ZAPI') {
      throw new BadRequestException(
        'WhatsApp pela Z-API é conectado em POST /zapi/connections, não em /automation/connections',
      );
    }
    // API oficial do WhatsApp fora por enquanto (BR-CHAN-021): conexão nova não entra; as já existentes publicam.
    if (dto.platform === 'WHATSAPP') {
      throw new BadRequestException(
        'A API oficial do WhatsApp ainda não está disponível. Conecte seu número em WhatsApp em grupos ou use o envio assistido',
      );
    }
    // Plataforma fora do plano (#307, Fase 2): 403 antes de validar a credencial e de criar qualquer coisa.
    await this.planAccess.assertCanUsePlatform(userId, dto.platform);
    if (OWN_BOT_PLATFORMS.has(dto.platform)) {
      await this.planAccess.assertCanUseOwnBot(userId);
    }
    // Envio assistido (#176): sem credencial. Grava `{}` cifrado e descarta o que vier, para o `dispatch` (que sempre
    // descriptografa) ter um JSON válido e nenhum segredo ficar guardado à toa.
    const credential =
      dto.platform === 'WHATSAPP_ASSISTED' ? ASSISTED_CREDENTIAL : (dto.credential ?? '');
    if (credential === '') {
      throw new BadRequestException('Informe a credencial do canal');
    }
    this.assertNoPlatformBotClaim(credential);
    // O publisher também recusa (#28), mas aqui o erro aparece no cadastro, não na primeira publicação.
    if (dto.platform === 'DISCORD' && !isDiscordWebhookUrl(this.discordWebhookUrl(credential))) {
      throw new BadRequestException(
        'Credencial de Discord inválida: use o webhook https do Discord',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      // Teto de grupos/canais do plano (sob trava do usuário, na mesma transação da criação).
      await this.planAccess.assertCanCreateConnection(userId, tx);
      const created = await tx.socialConnection.create({
        data: {
          userId,
          platform: dto.platform,
          label: dto.label,
          credential: this.credentialCrypto.encrypt(credential),
        },
        select: CONNECTION_SUMMARY_SELECT,
      });
      await recordConnectionAudit(tx, 'SOCIAL_CONNECTION_CREATED', created.id, userId);
      return created;
    });
  }

  /**
   * Conexão pelo bot da plataforma (BR-CHAN-019): a credencial guarda só o chat, sem token. O chamador (comando do bot)
   * já provou que o usuário é admin do chat. Um chat tem um dono: o de outro usuário é recusado (409), o do próprio é
   * idempotente (e reativa se o bot tinha saído). Teto e plataforma do plano valem como no cadastro manual.
   */
  async connectViaPlatformBot(
    userId: string,
    platform: 'TELEGRAM' | 'DISCORD',
    chatId: string,
    label: string,
  ): Promise<{ id: string; alreadyConnected: boolean }> {
    // O bot não passa pela sessão: conta desativada é barrada aqui (BR-USER-004).
    await this.planAccess.assertUserActive(userId);
    await this.planAccess.assertCanUsePlatform(userId, platform);
    const credential = this.credentialCrypto.encrypt(
      JSON.stringify({ viaPlatformBot: true, chatId }),
    );
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.socialConnection.findUnique({
          where: { platform_platformChatId: { platform, platformChatId: chatId } },
          select: { id: true, userId: true, isActive: true },
        });
        if (existing) {
          if (existing.userId !== userId) {
            throw new ConflictException('Este chat já está conectado a outra conta');
          }
          if (existing.isActive) {
            return { id: existing.id, alreadyConnected: true };
          }
          // Reativar não aumenta a contagem de conexões (o teto já conta as pausadas).
          await tx.socialConnection.update({
            where: { id: existing.id },
            data: { isActive: true, label, credential },
          });
          await recordConnectionAudit(tx, 'SOCIAL_CONNECTION_UPDATED', existing.id, userId);
          return { id: existing.id, alreadyConnected: false };
        }
        await this.planAccess.assertCanCreateConnection(userId, tx);
        const created = await tx.socialConnection.create({
          data: {
            userId,
            platform,
            label,
            credential,
            viaPlatformBot: true,
            platformChatId: chatId,
          },
          select: { id: true },
        });
        await recordConnectionAudit(tx, 'SOCIAL_CONNECTION_CREATED', created.id, userId);
        return { id: created.id, alreadyConnected: false };
      });
    } catch (err) {
      // Duas conexões do mesmo chat ao mesmo tempo: o índice único decide, a perdedora vira 409.
      if ((err as { code?: string }).code === 'P2002') {
        throw new ConflictException('Este chat já está conectado a outra conta');
      }
      throw err;
    }
  }

  /** O bot saiu ou foi removido do chat: pausa as conexões feitas por ele (BR-CHAN-019). Devolve quantas pausou. */
  async revokePlatformBotChat(platform: 'TELEGRAM' | 'DISCORD', chatId: string): Promise<number> {
    const active = await this.prisma.socialConnection.findMany({
      where: { platform, platformChatId: chatId, viaPlatformBot: true, isActive: true },
      select: { id: true, userId: true },
    });
    for (const connection of active) {
      await this.prisma.$transaction([
        this.prisma.socialConnection.update({
          where: { id: connection.id },
          data: { isActive: false },
        }),
        recordConnectionAudit(
          this.prisma,
          'SOCIAL_CONNECTION_REVOKED',
          connection.id,
          connection.userId,
        ),
      ]);
    }
    return active.length;
  }

  findAll(userId: string, platform?: SocialPlatform) {
    return this.prisma.socialConnection.findMany({
      where: { userId, ...(platform ? { platform } : {}) },
      select: CONNECTION_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Visão de admin: todos os bots/canais cadastrados na plataforma, de todos os usuários. */
  findAllForAdmin() {
    return this.prisma.socialConnection.findMany({
      select: ADMIN_CONNECTION_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async update(userId: string, id: string, dto: UpdateSocialConnectionDto) {
    // Trocar o token/webhook de um bot próprio é o mesmo recurso do plano; renomear ou desativar não é.
    if (dto.credential !== undefined) {
      this.assertNoPlatformBotClaim(dto.credential);
      const current = await this.prisma.socialConnection.findFirst({
        where: { id, userId },
        select: { platform: true, viaPlatformBot: true },
      });
      // Chat e bot do SIL vêm da verificação do /conectar: trocar a credencial a contornaria (remova e reconecte).
      if (current?.viaPlatformBot) {
        throw new BadRequestException(
          'Conexão feita pelo bot do SIL: remova e conecte de novo pelo comando /conectar',
        );
      }
      if (current && OWN_BOT_PLATFORMS.has(current.platform)) {
        await this.planAccess.assertCanUseOwnBot(userId);
      }
    }
    if (dto.isActive === true) {
      await this.assertNotRevokedPlatformBot(userId, id);
    }
    await this.prisma.$transaction(async (tx) => {
      await updateOwned(tx.socialConnection, {
        id,
        userId,
        notFoundMessage: 'Conexão não encontrada',
        data: {
          ...dto,
          credential:
            dto.credential !== undefined
              ? this.credentialCrypto.encrypt(dto.credential)
              : undefined,
        },
      });
      // Rastreia o que muda quem publica e como (#74): trocar a credencial e ativar ou desativar o canal (o dispatch
      // pula canal inativo). Mudar só o rótulo não.
      if (dto.credential !== undefined || dto.isActive !== undefined) {
        await recordConnectionAudit(tx, 'SOCIAL_CONNECTION_UPDATED', id, userId);
      }
    });

    return this.prisma.socialConnection.findFirst({
      where: { id, userId },
      select: CONNECTION_SUMMARY_SELECT,
    });
  }

  async remove(userId: string, id: string) {
    // Com envio agendado ou campanha ativa a remoção é recusada (409); conexão de outro usuário segue para o 404.
    await assertConnectionNotInUse(this.prisma, userId, id);

    await this.prisma.$transaction(async (tx) => {
      // O histórico sobrevive (#70): a FK vira NULL, então o canal fica gravado no próprio alvo antes de apagar.
      const connection = await tx.socialConnection.findFirst({
        where: { id, userId },
        select: { platform: true },
      });
      if (connection) {
        await tx.salesPostTarget.updateMany({
          where: { connectionId: id },
          data: { platform: connection.platform },
        });
      }
      await promoteCampaignPrimary(tx, userId, id);
      await deleteOwned(tx.socialConnection, {
        id,
        userId,
        notFoundMessage: 'Conexão não encontrada',
      });
      await recordConnectionAudit(tx, 'SOCIAL_CONNECTION_REVOKED', id, userId);
    });

    return { message: 'Conexão removida com sucesso' };
  }

  // Pausa por revogação (bot saiu do chat) não se desfaz por PATCH: o sinal é a última auditoria da conexão ser
  // SOCIAL_CONNECTION_REVOKED (revokePlatformBotChat). Reativar exige novo /conectar, que prova o chat de novo.
  private async assertNotRevokedPlatformBot(userId: string, id: string): Promise<void> {
    const current = await this.prisma.socialConnection.findFirst({
      where: { id, userId },
      select: { viaPlatformBot: true, isActive: true },
    });
    if (!current?.viaPlatformBot || current.isActive) {
      return;
    }
    const last = await this.prisma.auditLog.findFirst({
      where: { entity: 'SocialConnection', entityId: id },
      orderBy: { createdAt: 'desc' },
      select: { action: true },
    });
    if (last?.action === 'SOCIAL_CONNECTION_REVOKED') {
      throw new BadRequestException(
        'O bot do SIL saiu deste chat: conecte de novo pelo comando /conectar para reativar',
      );
    }
  }

  // `viaPlatformBot` só é gravado por `connectViaPlatformBot`: na credencial vinda do cliente ele faria o publisher
  // usar o token do SIL em um chat não verificado.
  private assertNoPlatformBotClaim(credential: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(credential);
    } catch {
      return;
    }
    if (parsed && typeof parsed === 'object' && 'viaPlatformBot' in parsed) {
      throw new BadRequestException('Credencial inválida: viaPlatformBot não é aceito aqui');
    }
  }

  private discordWebhookUrl(credential: string): unknown {
    try {
      return (JSON.parse(credential) as { webhookUrl?: unknown } | null)?.webhookUrl;
    } catch {
      return undefined;
    }
  }
}
