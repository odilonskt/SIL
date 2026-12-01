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

  describe('falha do job (#74)', () => {
    it('falha definitiva: loga em error o id do job, o post, a tentativa e só o nome do erro', () => {
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();

      processor.onFailed(job(3, 3), new TypeError('401 token=SEGREDO-123'));

      const line = String(error.mock.calls[0][0]);
      error.mockRestore();
      expect(line).toContain('job-1');
      expect(line).toContain('post-1');
      expect(line).toContain('3/3');
      expect(line).toContain('TypeError');
      expect(line).not.toContain('SEGREDO-123');
    });

    it('falha com tentativas restantes: só um aviso, sem alarme', () => {
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      processor.onFailed(job(1, 3), new Error('x'));

      const errors = error.mock.calls.length;
      const warns = warn.mock.calls.length;
      error.mockRestore();
      warn.mockRestore();
      expect(errors).toBe(0);
      expect(warns).toBe(1);
    });

    it('evento sem job não lança', () => {
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();

      expect(() => processor.onFailed(undefined, new Error('x'))).not.toThrow();

      error.mockRestore();
    });
  });
});
