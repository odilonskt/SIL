import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../shared/prisma/prisma.service';
import { AutomationPipelineService } from './automation-pipeline.service';

describe('AutomationPipelineService', () => {
  let service: AutomationPipelineService;
  let prisma: { campaign: { count: jest.Mock }; salesPost: { groupBy: jest.Mock } };

  beforeEach(async () => {
    prisma = {
      campaign: { count: jest.fn() },
      salesPost: { groupBy: jest.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [AutomationPipelineService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<AutomationPipelineService>(AutomationPipelineService);
  });

  it('só conta campanhas/posts do próprio usuário e nunca fabrica um estágio "worker"', async () => {
    prisma.campaign.count.mockResolvedValue(2);
    prisma.salesPost.groupBy.mockResolvedValue([
      { status: 'SCHEDULED', _count: { _all: 3 } },
      { status: 'SENT', _count: { _all: 10 } },
      { status: 'FAILED', _count: { _all: 1 } },
    ]);

    const summary = await service.getSummary('user-1');

    expect(prisma.campaign.count).toHaveBeenCalledWith({
      where: { userId: 'user-1', status: 'ACTIVE' },
    });
    expect(prisma.salesPost.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1' } }),
    );
    expect(summary).toEqual({ scheduled: 2, queued: 3, published: 10, failed: 1 });
  });

  it('retorna zero para status sem nenhum post ainda', async () => {
    prisma.campaign.count.mockResolvedValue(0);
    prisma.salesPost.groupBy.mockResolvedValue([]);

    const summary = await service.getSummary('user-novo');

    expect(summary).toEqual({ scheduled: 0, queued: 0, published: 0, failed: 0 });
  });
});
