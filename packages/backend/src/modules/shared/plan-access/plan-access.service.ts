import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PlanAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async hasApiAccess(userId: string): Promise<boolean> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        plan: { select: { apiEnabled: true } },
      },
    });

    return (
      !!subscription &&
      subscription.status === 'ACTIVE' &&
      subscription.plan.apiEnabled
    );
  }
}
