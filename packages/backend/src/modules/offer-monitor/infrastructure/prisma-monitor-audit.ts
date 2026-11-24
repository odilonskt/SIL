import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { MonitorAudit, MonitorAuditAction } from '../domain/monitor.ports';

/** Sem URL, segredo ou texto de terceiros no registro: só a ação, a entidade e quem. */
@Injectable()
export class PrismaMonitorAudit extends MonitorAudit {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async record(action: MonitorAuditAction, entityId: string, userId: string): Promise<void> {
    await this.prisma.auditLog.create({
      data: { action, entity: 'OfferMonitor', entityId, userId },
    });
  }
}
