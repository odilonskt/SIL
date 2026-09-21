import { Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';

export interface AutomationPipelineSummary {
  scheduled: number;
  queued: number;
  published: number;
  failed: number;
}

@Injectable()
export class AutomationPipelineService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resumo real do pipeline Scheduler -> Queue -> Worker -> Publish deste
   * usuário, pra ilustrar no dashboard sem inventar nenhum número: cada
   * contagem vem direto de um status já persistido — não existe "worker
   * processando agora" como estado registrado, então esse estágio nunca
   * recebe uma contagem fabricada.
   */
  async getSummary(userId: string): Promise<AutomationPipelineSummary> {
    const [scheduled, postsByStatus] = await Promise.all([
      this.prisma.campaign.count({ where: { userId, status: 'ACTIVE' } }),
      this.prisma.salesPost.groupBy({
        by: ['status'],
        where: { userId },
        _count: { _all: true },
      }),
    ]);

    const countFor = (status: string) =>
      postsByStatus.find((entry) => entry.status === status)?._count._all ?? 0;

    return {
      scheduled,
      queued: countFor('SCHEDULED'),
      published: countFor('SENT'),
      failed: countFor('FAILED'),
    };
  }
}
