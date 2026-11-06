import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { SalesPostsService } from '../sales-posts.service';
import { SalesPostDispatchProcessor } from './sales-post-dispatch.processor';

describe('SalesPostDispatchProcessor', () => {
  let dispatch: jest.Mock;
  let processor: SalesPostDispatchProcessor;

  const job = (attemptsMade: number, attempts?: number) =>
    ({
      id: 'job-1',
      data: { salesPostId: 'post-1' },
      attemptsMade,
      opts: { attempts },
    }) as unknown as Job<{ salesPostId: string }>;

  beforeEach(() => {
    dispatch = jest.fn().mockResolvedValue(undefined);
    processor = new SalesPostDispatchProcessor({ dispatch } as unknown as SalesPostsService);
  });

  it('informa a última tentativa (attemptsMade = 2 de 3)', async () => {
    await processor.process(job(2, 3));

    expect(dispatch).toHaveBeenCalledWith('post-1', 'job-1', true);
  });

  it('não é a última tentativa com attemptsMade = 0 de 3', async () => {
    await processor.process(job(0, 3));

    expect(dispatch).toHaveBeenCalledWith('post-1', 'job-1', false);
  });

  it('sem opts.attempts a única tentativa é a última', async () => {
    await processor.process(job(0));

    expect(dispatch).toHaveBeenCalledWith('post-1', 'job-1', true);
  });

  it('propaga o erro de dispatch para o BullMQ retentar', async () => {
    dispatch.mockRejectedValue(new Error('retry'));

    await expect(processor.process(job(0, 3))).rejects.toThrow('retry');
  });

  describe('@OnWorkerEvent("failed") (#74)', () => {
    it('loga correlationId, salesPostId e attemptsMade, nunca error.message nem job.data além do id', () => {
      const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const secretToken = 'bot123456:ABC-DEF-token-secreto';
      const failedJob = job(2, 3);

      processor.onFailed(failedJob, new Error(`Telegram rejeitou o token ${secretToken}`));

      expect(logSpy).toHaveBeenCalled();
      const logged = logSpy.mock.calls.flat().map(String).join('\n');
      expect(logged).not.toContain(secretToken);
      expect(logged).toContain('job-1');
      expect(logged).toContain('post-1');
      expect(logged).toContain('2');

      logSpy.mockRestore();
    });

    it('não lança quando job vem undefined (job removido por removeOnFail antes do stalled limit)', () => {
      const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();

      expect(() => processor.onFailed(undefined, new Error('boom'))).not.toThrow();

      logSpy.mockRestore();
    });
  });
});
