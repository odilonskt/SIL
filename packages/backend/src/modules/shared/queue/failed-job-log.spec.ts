import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { logFailedJob } from './failed-job-log';

const TOKEN = 'SEGREDO-token-123';

const job = (attemptsMade: number, attempts?: number) =>
  ({ id: 'job-7', attemptsMade, opts: { attempts } }) as unknown as Job;

describe('logFailedJob (#74)', () => {
  let logger: Logger;
  let error: jest.SpyInstance;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    logger = new Logger('Teste');
    error = jest.spyOn(logger, 'error').mockImplementation();
    warn = jest.spyOn(logger, 'warn').mockImplementation();
  });

  it('falha definitiva (tentativas esgotadas): error com id, assunto, tentativa e nome do erro', () => {
    logFailedJob(logger, job(3, 3), new TypeError(`401 ${TOKEN}`), 'dispatch do post p-1');

    expect(warn).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
    const line = String(error.mock.calls[0][0]);
    expect(line).toContain('job-7');
    expect(line).toContain('dispatch do post p-1');
    expect(line).toContain('3/3');
    expect(line).toContain('definitiva');
    expect(line).toContain('TypeError');
  });

  it('nunca escreve a mensagem do erro no log (pode ter token ou corpo de resposta)', () => {
    logFailedJob(logger, job(3, 3), new Error(`falhou com ${TOKEN}`), 'x');
    logFailedJob(logger, job(1, 3), new Error(`falhou com ${TOKEN}`), 'x');

    const logged = [...error.mock.calls, ...warn.mock.calls]
      .map(([line]) => String(line))
      .join('\n');
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain('falhou com');
  });

  it('falha com tentativas restantes: warn "vai retentar"', () => {
    logFailedJob(logger, job(1, 3), new Error('x'), 'campanha c-1');

    expect(error).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('1/3');
    expect(String(warn.mock.calls[0][0])).toContain('vai retentar');
  });

  it('falha que o BullMQ encerrou com tentativas sobrando (finishedOn preenchido) é definitiva', () => {
    // Ex.: UnrecoverableError ou backoff que desiste: attemptsMade 1 de 3, mas o job foi para failed.
    const encerrado = { ...job(1, 3), finishedOn: 1_700_000_000_000 } as unknown as Job;

    logFailedJob(logger, encerrado, new Error('x'), 'campanha c-1');

    expect(warn).not.toHaveBeenCalled();
    expect(String(error.mock.calls[0][0])).toContain('definitiva');
  });

  it('sem opts.attempts a única tentativa é a definitiva', () => {
    logFailedJob(logger, job(1), new Error('x'), 'campanha c-1');

    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0][0])).toContain('1/1');
  });

  it('job indefinido (evento sem job) não lança e ainda registra o erro', () => {
    expect(() => logFailedJob(logger, undefined, new RangeError('x'), 'job')).not.toThrow();

    expect(String(error.mock.calls[0][0])).toContain('sem-job');
    expect(String(error.mock.calls[0][0])).toContain('RangeError');
  });
});
