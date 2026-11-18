import { Injectable } from '@nestjs/common';
import { CredentialCryptoService } from '../../shared/crypto/credential-crypto.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { parseZapiCredential } from '../../zapi/domain/zapi-credential';
import { ConnectionGateway, OwnedConnection } from '../domain/monitor.ports';
import { WHATSAPP_ZAPI_PLATFORM } from '../domain/monitor-policy';

/** Destino do monitor: a conexão tem de ser do usuário e estar ativa. De outro usuário é `null` (404). */
@Injectable()
export class PrismaConnectionGateway extends ConnectionGateway {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialCryptoService,
  ) {
    super();
  }

  async findOwnedActive(userId: string, connectionId: string): Promise<OwnedConnection | null> {
    const row = await this.prisma.socialConnection.findFirst({
      where: { id: connectionId, userId, isActive: true },
      select: { id: true, platform: true, credential: true },
    });
    if (row === null) {
      return null;
    }
    // O id do grupo só é lido (e a credencial decifrada) para destino Z-API; nunca sai deste adaptador.
    const groupId =
      row.platform === WHATSAPP_ZAPI_PLATFORM
        ? (parseZapiCredential(this.crypto.decrypt(row.credential))?.groupId ?? null)
        : null;
    return { id: row.id, platform: row.platform, groupId };
  }
}
