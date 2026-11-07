import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import { SalesPostDispatchQueueService } from './sales-post-dispatch-queue.service';

describe('SalesPostDispatchQueueService', () => {
  let service: SalesPostDispatchQueueService;
  let queue: { add: jest.Mock; getJob: jest.Mock };

  beforeEach(async () => {
    queue = { add: jest.fn().mockResolvedValue(undefined), getJob: jest.fn().mockResolvedValue(null) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SalesPostDispatchQueueService,
        { provide: getQueueToken('sales-post-dispatch'), useValue: queue },
      ],
    }).compile();

    service = module.get<SalesPostDispatchQueueService>(SalesPostDispatchQueueService);
  });

  it('enfileira com um jobId determinístico derivado só do salesPostId', async () => {
    await service.enqueue('post-1');

    expect(queue.add.mock.calls[0][2]).toMatchObject({ jobId: 'sales-post-dispatch:post-1' });
  });

  it('enqueue chamado duas vezes para o mesmo post usa o mesmo jobId nas duas chamadas (#67)', async () => {
    await service.enqueue('post-1');
    await service.enqueue('post-1');

    const jobIds = queue.add.mock.calls.map(([, , opts]) => opts.jobId);
    expect(jobIds).toEqual(['sales-post-dispatch:post-1', 'sales-post-dispatch:post-1']);
  });

  it('posts diferentes recebem jobIds diferentes', async () => {
    await service.enqueue('post-1');
    await service.enqueue('post-2');

    const jobIds = queue.add.mock.calls.map(([, , opts]) => opts.jobId);
    expect(jobIds).toEqual(['sales-post-dispatch:post-1', 'sales-post-dispatch:post-2']);
  });

  it('remove um job concluído/falho com o mesmo jobId antes de reenfileirar (#60: senão o BullMQ ignora o add)', async () => {
    const remove = jest.fn().mockResolvedValue(undefined);
    queue.getJob.mockResolvedValue({ getState: jest.fn().mockResolvedValue('failed'), remove });

    await service.enqueue('post-1');

    expect(queue.getJob).toHaveBeenCalledWith('sales-post-dispatch:post-1');
    expect(remove).toHaveBeenCalled();
    expect(queue.add).toHaveBeenCalledTimes(1);
  });

  it('mantém um job ativo/esperando (a dedupe do BullMQ é o que queremos)', async () => {
    const remove = jest.fn();
    queue.getJob.mockResolvedValue({ getState: jest.fn().mockResolvedValue('waiting'), remove });

    await service.enqueue('post-1');

    expect(remove).not.toHaveBeenCalled();
  });
});
