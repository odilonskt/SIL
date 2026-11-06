import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { CampaignsService } from '../campaigns.service';
import { CampaignQueueService, CampaignRunJobData } from './campaign-queue.service';
import { CampaignRunProcessor } from './campaign-run.processor';

describe('CampaignRunProcessor', () => {
  let findCampaignOwner: jest.Mock;
  let runOnce: jest.Mock;
  let removeRepeatable: jest.Mock;
  let processor: CampaignRunProcessor;

  const job = (attemptsMade = 0, attempts = 3) =>
    ({
      id: 'job-1',
      data: { campaignId: 'camp-1' },
      attemptsMade,
      opts: { attempts },
    }) as unknown as Job<CampaignRunJobData>;

  beforeEach(() => {
    findCampaignOwner = jest.fn();
    runOnce = jest.fn().mockResolvedValue(undefined);
    removeRepeatable = jest.fn().mockResolvedValue(undefined);
    processor = new CampaignRunProcessor(
      { findCampaignOwner, runOnce } as unknown as CampaignsService,
      { removeRepeatable } as unknown as CampaignQueueService,
    );
  });

  describe('process', () => {
    it('executa runOnce com o dono da campanha e o jobId como correlationId', async () => {
      findCampaignOwner.mockResolvedValue({ userId: 'user-1' });

      await processor.process(job());

      expect(runOnce).toHaveBeenCalledWith('user-1', 'camp-1', 'job-1');
      expect(removeRepeatable).not.toHaveBeenCalled();
    });

    it('remove o agendamento repetível quando a campanha não existe mais', async () => {
      findCampaignOwner.mockResolvedValue(null);

      await processor.process(job());

      expect(removeRepeatable).toHaveBeenCalledWith('camp-1');
      expect(runOnce).not.toHaveBeenCalled();
    });
  });

  describe('@OnWorkerEvent("failed") (#74)', () => {
    it('loga correlationId, campaignId e attemptsMade, nunca error.message nem job.data além do id', () => {
      const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const secretToken = 'bot123456:ABC-DEF-token-secreto';
      const failedJob = job(2, 3);

      processor.onFailed(failedJob, new Error(`Telegram rejeitou o token ${secretToken}`));

      expect(logSpy).toHaveBeenCalled();
      const logged = logSpy.mock.calls.flat().map(String).join('\n');
      expect(logged).not.toContain(secretToken);
      expect(logged).toContain('job-1');
      expect(logged).toContain('camp-1');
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
