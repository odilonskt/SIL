import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { SalesPostDispatchQueueService } from './sales-post-dispatch-queue.service';
import { SalesPostSweepService } from './sales-post-sweep.service';

describe('SalesPostSweepService (#60)', () => {
  let service: SalesPostSweepService;
  let prisma: { salesPost: { findMany: jest.Mock } };
  let dispatchQueue: { enqueue: jest.Mock };
  let sweepQueue: { upsertJobScheduler: jest.Mock };

  beforeEach(async () => {
    prisma = { salesPost: { findMany: jest.fn().mockResolvedValue([]) } };
    dispatchQueue = { enqueue: jest.fn().mockResolvedValue(undefined) };
    sweepQueue = { upsertJobScheduler: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SalesPostSweepService,
        { provide: PrismaService, useValue: prisma },
        { provide: SalesPostDispatchQueueService, useValue: dispatchQueue },
        { provide: getQueueToken('sales-post-sweep'), useValue: sweepQueue },
        {
          provide: ConfigService,
          useValue: { get: jest.fn((_k: string, def?: number) => def) },
        },
      ],
    }).compile();

    service = module.get(SalesPostSweepService);
  });

  it('registra o job repetível de sweep no bootstrap (idempotente por id)', async () => {
    await service.onApplicationBootstrap();

    expect(sweepQueue.upsertJobScheduler).toHaveBeenCalledWith(
      'sales-post-sweep',
      expect.objectContaining({ every: expect.any(Number) }),
      expect.objectContaining({ name: 'sweep' }),
    );
  });

  it('reenfileira só posts SCHEDULED mais velhos que o limiar', async () => {
    prisma.salesPost.findMany.mockResolvedValue([{ id: 'old-1' }, { id: 'old-2' }]);
    const before = Date.now();

    await service.sweep();

    const where = prisma.salesPost.findMany.mock.calls[0][0].where;
    expect(where.status).toBe('SCHEDULED');
    // limiar padrão: 15 minutos
    const cutoff = (where.createdAt.lt as Date).getTime();
    expect(cutoff).toBeLessThanOrEqual(before - 15 * 60_000 + 1000);
    expect(dispatchQueue.enqueue).toHaveBeenCalledTimes(2);
    expect(dispatchQueue.enqueue).toHaveBeenCalledWith('old-1');
    expect(dispatchQueue.enqueue).toHaveBeenCalledWith('old-2');
  });

  it('rodar duas vezes só repassa ao enqueue idempotente (jobId decide a dedupe)', async () => {
    prisma.salesPost.findMany.mockResolvedValue([{ id: 'old-1' }]);

    await service.sweep();
    await service.sweep();

    expect(dispatchQueue.enqueue).toHaveBeenCalledTimes(2);
    expect(dispatchQueue.enqueue).toHaveBeenNthCalledWith(1, 'old-1');
    expect(dispatchQueue.enqueue).toHaveBeenNthCalledWith(2, 'old-1');
  });

  it('um enqueue que falha não impede os demais posts', async () => {
    prisma.salesPost.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
    dispatchQueue.enqueue.mockRejectedValueOnce(new Error('redis')).mockResolvedValue(undefined);

    await expect(service.sweep()).resolves.toBeUndefined();
    expect(dispatchQueue.enqueue).toHaveBeenCalledTimes(2);
  });
});
