import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../shared/mail/mail.service';
import { PrismaService } from '../shared/prisma/prisma.service';

const USER_EMAIL_BATCH_SIZE = 200;

@Injectable()
export class LegalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {}

  async getTermsVersion() {
    const doc = await this.prisma.legalDocument.upsert({
      where: { type: 'TERMS' },
      update: {},
      create: { type: 'TERMS' },
      select: { version: true, updatedAt: true },
    });
    return doc;
  }

  async notifyTermsUpdated(adminUserId: string) {
    const doc = await this.prisma.legalDocument.upsert({
      where: { type: 'TERMS' },
      update: { version: { increment: 1 } },
      create: { type: 'TERMS' },
      select: { version: true },
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'TERMS_UPDATED_NOTIFIED',
        entity: 'LegalDocument',
        entityId: 'TERMS',
        userId: adminUserId,
      },
    });

    const frontendUrl =
      this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3000';
    const termsUrl = `${frontendUrl}/terms`;

    let cursor: string | undefined;
    for (;;) {
      const users = await this.prisma.user.findMany({
        take: USER_EMAIL_BATCH_SIZE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, email: true },
      });
      if (users.length === 0) break;

      await Promise.all(
        users.map((u) => this.mailService.sendTermsUpdatedEmail(u.email, termsUrl)),
      );

      cursor = users[users.length - 1].id;
      if (users.length < USER_EMAIL_BATCH_SIZE) break;
    }

    return { version: doc.version };
  }
}
