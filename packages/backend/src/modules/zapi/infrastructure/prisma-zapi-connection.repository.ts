import { Injectable } from '@nestjs/common';
import { CredentialCryptoService } from '../../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import {
  assertConnectionNotInUse,
  promoteCampaignPrimary,
} from '../../shared/prisma/connection-usage';
import { deleteOwned } from '../../shared/prisma/owned-write';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { parseZapiCredential } from '../domain/zapi-credential';
import { StoredZapiConnection, ZapiConnectionRepository } from '../domain/zapi.ports';
import { ZapiCredential } from '../domain/zapi.types';

const PLATFORM = 'WHATSAPP_ZAPI' as const;
const SUMMARY_SELECT = { id: true, label: true, isActive: true, createdAt: true } as const;

/**
 * Conexões Z-API guardadas em `SocialConnection` (plataforma `WHATSAPP_ZAPI`), para o dispatch, a cota de publicações
 * e o monitor continuarem iguais aos outros canais. A credencial é cifrada aqui e nunca sai daqui em texto puro.
 */
@Injectable()
export class PrismaZapiConnectionRepository extends ZapiConnectionRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialCryptoService,
    private readonly planAccess: PlanAccessService,
  ) {
    super();
  }

  create(userId: string, label: string, credential: ZapiCredential): Promise<StoredZapiConnection> {
    return this.prisma.$transaction(async (tx) => {
      // Mesmo teto de grupos/canais do plano das demais plataformas, sob a trava do usuário.
      await this.planAccess.assertCanCreateConnection(userId, tx);
      const created = await tx.socialConnection.create({
        data: {
          userId,
          platform: PLATFORM,
          label,
          credential: this.crypto.encrypt(JSON.stringify(credential)),
        },
        select: SUMMARY_SELECT,
      });
      await tx.auditLog.create({
        data: {
          action: 'SOCIAL_CONNECTION_CREATED',
          entity: 'SocialConnection',
          entityId: created.id,
          userId,
        },
      });
      return created;
    });
  }

  list(userId: string): Promise<StoredZapiConnection[]> {
    return this.prisma.socialConnection.findMany({
      where: { userId, platform: PLATFORM },
      select: SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findCredential(userId: string, connectionId: string): Promise<ZapiCredential | null> {
    const row = await this.prisma.socialConnection.findFirst({
      where: { id: connectionId, userId, platform: PLATFORM },
      select: { credential: true },
    });
    return row ? parseZapiCredential(this.crypto.decrypt(row.credential)) : null;
  }

  async listCredentials(userId: string): Promise<ZapiCredential[]> {
    const rows = await this.prisma.socialConnection.findMany({
      where: { userId, platform: PLATFORM },
      select: { credential: true },
    });
    return rows
      .map((row) => parseZapiCredential(this.crypto.decrypt(row.credential)))
      .filter((credential): credential is ZapiCredential => credential !== null);
  }

  async remove(userId: string, connectionId: string): Promise<boolean> {
    const exists = await this.prisma.socialConnection.findFirst({
      where: { id: connectionId, userId, platform: PLATFORM },
      select: { id: true },
    });
    if (!exists) {
      return false;
    }
    await assertConnectionNotInUse(this.prisma, userId, connectionId);
    await this.prisma.$transaction(async (tx) => {
      // O histórico sobrevive (#70): a FK vira NULL, então o canal fica gravado no alvo antes de apagar.
      await tx.salesPostTarget.updateMany({
        where: { connectionId },
        data: { platform: PLATFORM },
      });
      await promoteCampaignPrimary(tx, userId, connectionId);
      await deleteOwned(tx.socialConnection, {
        id: connectionId,
        userId,
        notFoundMessage: 'Conexão não encontrada',
      });
      await tx.auditLog.create({
        data: {
          action: 'SOCIAL_CONNECTION_REVOKED',
          entity: 'SocialConnection',
          entityId: connectionId,
          userId,
        },
      });
    });
    return true;
  }
}
