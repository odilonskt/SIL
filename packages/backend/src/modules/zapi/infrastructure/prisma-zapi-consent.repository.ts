import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ConsentRecord, ZapiConsentRepository } from '../domain/zapi.ports';

@Injectable()
export class PrismaZapiConsentRepository extends ZapiConsentRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  find(userId: string): Promise<ConsentRecord | null> {
    return this.prisma.zapiConsent.findUnique({
      where: { userId },
      select: { acceptedAt: true, termsVersion: true },
    });
  }

  async accept(userId: string): Promise<ConsentRecord> {
    const termsVersion = await this.currentTermsVersion();
    const [consent] = await this.prisma.$transaction([
      this.prisma.zapiConsent.upsert({
        where: { userId },
        update: { termsVersion, acceptedAt: new Date() },
        create: { userId, termsVersion },
        select: { acceptedAt: true, termsVersion: true },
      }),
      this.prisma.auditLog.create({
        data: { action: 'ZAPI_CONSENT_ACCEPTED', entity: 'ZapiConsent', entityId: userId, userId },
      }),
    ]);
    return consent;
  }

  async currentTermsVersion(): Promise<number> {
    const doc = await this.prisma.legalDocument.findUnique({
      where: { type: 'TERMS' },
      select: { version: true },
    });
    return doc?.version ?? 1;
  }
}
