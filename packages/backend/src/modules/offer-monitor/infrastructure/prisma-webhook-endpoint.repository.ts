import { Injectable } from '@nestjs/common';
import { CredentialCryptoService } from '../../shared/crypto/credential-crypto.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { WebhookEndpoint, WebhookEndpointRepository } from '../domain/monitor.ports';

/** O segredo de assinatura é cifrado como as demais credenciais e só existe em claro dentro deste adaptador. */
@Injectable()
export class PrismaWebhookEndpointRepository extends WebhookEndpointRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialCryptoService,
  ) {
    super();
  }

  async findById(endpointId: string): Promise<WebhookEndpoint | null> {
    const row = await this.prisma.offerMonitorWebhook.findUnique({
      where: { id: endpointId },
      select: { id: true, userId: true, signingSecret: true },
    });
    return row
      ? { id: row.id, userId: row.userId, signingSecret: this.crypto.decrypt(row.signingSecret) }
      : null;
  }

  findByUser(userId: string) {
    return this.prisma.offerMonitorWebhook.findUnique({
      where: { userId },
      select: { id: true, createdAt: true },
    });
  }

  async upsert(userId: string, signingSecret: string): Promise<{ id: string }> {
    const encrypted = this.crypto.encrypt(signingSecret);
    return this.prisma.offerMonitorWebhook.upsert({
      where: { userId },
      create: { userId, signingSecret: encrypted },
      update: { signingSecret: encrypted },
      select: { id: true },
    });
  }
}
