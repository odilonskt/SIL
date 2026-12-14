import { Job } from 'bullmq';
import { CanvasExportProcessor } from './canvas-export.processor';
import { CanvasExportsService } from './canvas-exports.service';
import { CANVAS_EXPORT_ERROR_CODES } from './canvas.constants';

const job = (attemptsMade: number, attempts = 2) =>
  ({ data: { exportId: 'e1' }, attemptsMade, opts: { attempts } }) as unknown as Job<{
    exportId: string;
  }>;

describe('CanvasExportProcessor', () => {
  let exportsService: { process: jest.Mock; fail: jest.Mock; sweep: jest.Mock };
  let processor: CanvasExportProcessor;

  beforeEach(() => {
    exportsService = {
      process: jest.fn().mockResolvedValue(undefined),
      fail: jest.fn().mockResolvedValue(undefined),
      sweep: jest.fn().mockResolvedValue({ expired: 0, removed: 0 }),
    };
    processor = new CanvasExportProcessor(exportsService as unknown as CanvasExportsService);
  });

  it('job agendado "sweep" roda a varredura e não toca em pedido', async () => {
    await processor.process({ name: 'sweep', data: undefined, attemptsMade: 0, opts: {} } as never);
    expect(exportsService.sweep).toHaveBeenCalledTimes(1);
    expect(exportsService.process).not.toHaveBeenCalled();
  });

  it('processa o pedido pelo id do job', async () => {
    await processor.process(job(0));
    expect(exportsService.process).toHaveBeenCalledWith('e1');
    expect(exportsService.fail).not.toHaveBeenCalled();
  });

  it('erro na 1ª tentativa: relança para a fila repetir, sem marcar FAILED ainda', async () => {
    exportsService.process.mockRejectedValue(new Error('disco'));
    await expect(processor.process(job(0))).rejects.toThrow('disco');
    expect(exportsService.fail).not.toHaveBeenCalled();
  });

  it('erro na última tentativa: marca FAILED com código fixo e relança', async () => {
    exportsService.process.mockRejectedValue(new Error('disco'));
    await expect(processor.process(job(1))).rejects.toThrow('disco');
    expect(exportsService.fail).toHaveBeenCalledWith('e1', CANVAS_EXPORT_ERROR_CODES.renderFailed);
  });
});
