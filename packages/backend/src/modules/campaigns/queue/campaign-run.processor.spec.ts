import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { CampaignsService } from '../campaigns.service';
import { CampaignQueueService, CampaignRunJobData } from './campaign-queue.service';
import { CampaignRunProcessor } from './campaign-run.processor';

describe('CampaignRunProcessor: falha do job (#74)', () => {
  let processor: CampaignRunProcessor;

  const job = (attemptsMade: number, attempts?: number) =>
    ({
      id: 'job-9',
      data: { campaignId: 'camp-1' },
      attemptsMade,
      opts: { attempts },
    }) as unknown as Job<CampaignRunJobData>;

  beforeEach(() => {
    processor = new CampaignRunProcessor(
      {} as unknown as CampaignsService,
      {} as unknown as CampaignQueueService,
    );
  });

  it('falha definitiva: loga em error o id do job, a campanha, a tentativa e só o nome do erro', () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    processor.onFailed(
      job(3, 3),
      new RangeError('webhook https://discord.com/api/webhooks/1/SEGREDO'),
    );

    const line = String(error.mock.calls[0][0]);
    error.mockRestore();
    expect(line).toContain('job-9');
    expect(line).toContain('camp-1');
    expect(line).toContain('3/3');
    expect(line).toContain('RangeError');
    expect(line).not.toContain('SEGREDO');
    expect(line).not.toContain('discord.com');
  });

  it('com tentativas restantes é só um aviso', () => {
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
