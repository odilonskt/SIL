import { Queue } from 'bullmq';
import { CanvasExportQueueService } from './canvas-export-queue.service';
import { CANVAS_EXPORT_ATTEMPTS, CANVAS_EXPORT_SWEEP_EVERY_MS } from './canvas.constants';

describe('CanvasExportQueueService', () => {
  let queue: { add: jest.Mock; upsertJobScheduler: jest.Mock };
  let service: CanvasExportQueueService;

  beforeEach(() => {
    queue = {
      add: jest.fn().mockResolvedValue(undefined),
      upsertJobScheduler: jest.fn().mockResolvedValue(undefined),
    };
    service = new CanvasExportQueueService(queue as unknown as Queue);
  });

  it('enfileira só o id do pedido, com jobId determinístico (sem duplicar) e repetição limitada', async () => {
    await service.enqueue('e1');
    expect(queue.add).toHaveBeenCalledWith(
      'render',
      { exportId: 'e1' },
      expect.objectContaining({ jobId: 'canvas-export-e1', attempts: CANVAS_EXPORT_ATTEMPTS }),
    );
  });

  it('agenda a varredura ao subir, idempotente por id', async () => {
    await service.onModuleInit();
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'canvas-export-sweep',
      { every: CANVAS_EXPORT_SWEEP_EVERY_MS },
      expect.objectContaining({ name: 'sweep' }),
    );
  });
});
