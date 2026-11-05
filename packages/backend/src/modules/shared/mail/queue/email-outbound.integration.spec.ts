/**
 * Teste de integração real (Redis + BullMQ reais, sem mocks de Queue/Worker) para os três
 * cenários de `tasks.md`/`spec.md` que um teste de `jobId` só com `Queue.add` mockado não prova:
 *
 *  1. `jobId` determinístico realmente impede envio duplicado quando o "mesmo" job é
 *     enfileirado duas vezes enquanto o primeiro ainda está pendente/ativo (BullMQ recusa o
 *     segundo `add` com o mesmo `jobId` — aqui provamos que isso resulta em exatamente UMA
 *     chamada a `provider.send`, não apenas que os `jobId`s calculados batem).
 *  2. Falha permanente (endereço mal formado) vai para `failed` imediatamente via
 *     `UnrecoverableError`, sem consumir as 5 tentativas configuradas.
 *  3. Falha transitória É retentada (mais de uma tentativa) até o `EmailProvider` finalmente
 *     aceitar o envio.
 *
 * Usa o Redis local do dev (`REDIS_URL` do `.env`, mesmo container 127.0.0.1:6379 usado pelo
 * resto da suíte), numa fila de nome único por execução para não colidir com execuções
 * concorrentes nem com a fila real `email-outbound`. Roda na suíte normal (não é `*.e2e-spec.ts`
 * nem exige variáveis `QA_E2E_*`) porque o Redis de dev já está disponível neste ambiente — mas
 * o job "Testes" da CI (`pr-validation.yml`) NÃO sobe Postgres/Redis reais (só valores dummy pro
 * Prisma carregar o schema), então sem a checagem de disponibilidade abaixo o BullMQ ficaria
 * tentando conectar indefinidamente (`maxRetriesPerRequest` sem teto nos comandos de bloqueio
 * internos) e estourava o timeout de 20min do job inteiro. A suíte pula com uma mensagem clara
 * quando o Redis não responde em 2s, em vez de travar.
 */
import Redis from 'ioredis';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import { randomUUID } from 'crypto';
import { EmailProvider, EmailMessage } from '../interfaces/email-provider.interface';
import { EmailJobData, EmailOutboundQueueService } from './email-outbound-queue.service';

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const connection = { url: REDIS_URL } as never;

// RFC 5322 "bom o suficiente", igual ao processor real.
const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function baseData(overrides: Partial<EmailJobData> = {}): EmailJobData {
  return {
    type: 'auth.password-reset',
    flow: 'transactional',
    to: 'integracao@exemplo.com',
    subject: 'assunto',
    html: '<p>h</p>',
    text: 'h',
    dedupeKey: 'chave-integracao',
    ...overrides,
  };
}

async function isRedisReachable(): Promise<boolean> {
  const probe = new Redis(REDIS_URL, {
    connectTimeout: 2_000,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null, // nunca reconecta: um 'error'/timeout já basta pra decidir "indisponível".
    lazyConnect: true,
  });
  try {
    await probe.connect();
    await probe.ping();
    return true;
  } catch {
    return false;
  } finally {
    probe.disconnect();
  }
}

describe('email-outbound: idempotência e retry (Redis + BullMQ reais)', () => {
  jest.setTimeout(60_000);

  let redisAvailable = false;
  let queueName: string;
  let queue: Queue<EmailJobData>;
  let worker: Worker<EmailJobData> | undefined;

  beforeAll(async () => {
    redisAvailable = await isRedisReachable();
    if (!redisAvailable) {
      // eslint-disable-next-line no-console
      console.warn(
        `[email-outbound.integration] Redis indisponível em ${REDIS_URL} — pulando suíte (esperado em CI, que não sobe Redis real para o job "Testes").`,
      );
    }
  });

  beforeEach(() => {
    if (!redisAvailable) return;
    queueName = `email-outbound-qa-${randomUUID()}`;
    queue = new Queue<EmailJobData>(queueName, { connection });
  });

  afterEach(async () => {
    if (!redisAvailable) return;
    await worker?.close();
    worker = undefined;
    await queue.obliterate({ force: true }).catch(() => undefined);
    await queue.close();
  });

  function startWorker(
    send: jest.Mock<Promise<{ providerMessageId?: string }>, [EmailMessage]>,
  ): Worker<EmailJobData> {
    const provider: EmailProvider = { name: 'fake', send };
    worker = new Worker<EmailJobData>(
      queueName,
      async (job) => {
        if (!EMAIL_FORMAT.test(job.data.to)) {
          throw new UnrecoverableError('Endereço de destinatário mal formado');
        }
        await provider.send({
          to: job.data.to,
          subject: job.data.subject,
          html: job.data.html,
          text: job.data.text,
          flow: job.data.flow,
          headers: job.data.headers,
        });
      },
      { connection },
    );
    return worker;
  }

  function waitForJobState(
    jobId: string,
    states: ('completed' | 'failed')[],
    timeoutMs = 20_000,
  ): Promise<'completed' | 'failed'> {
    return new Promise((resolve, reject) => {
      const deadline = Date.now() + timeoutMs;
      const poll = async () => {
        const job = await queue.getJob(jobId);
        if (job) {
          const state = await job.getState();
          if (state === 'completed' || state === 'failed') {
            resolve(state);
            return;
          }
        }
        if (Date.now() > deadline) {
          reject(new Error(`timeout esperando job ${jobId} chegar a ${states.join('/')}`));
          return;
        }
        setTimeout(poll, 150);
      };
      void poll();
    });
  }

  it('enfileirar o MESMO jobId duas vezes (duplicata/retry) resulta em exatamente UMA chamada a provider.send', async () => {
    if (!redisAvailable) return;
    const send = jest.fn().mockResolvedValue({ providerMessageId: '<x@y>' });
    startWorker(send);

    const data = baseData({ dedupeKey: 'duplicata-1' });
    const jobId = EmailOutboundQueueService.buildJobId(data);

    // Duas tentativas de enfileirar o "mesmo" e-mail (ex.: reexecução de lote) com o mesmo
    // jobId, antes do primeiro job ser processado.
    await queue.add('send', data, { jobId, attempts: 5 });
    await queue.add('send', data, { jobId, attempts: 5 });

    await waitForJobState(jobId, ['completed']);
    // Dá uma folga para garantir que nenhum segundo processamento aconteça depois.
    await new Promise((r) => setTimeout(r, 300));

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('endereço mal formado falha imediatamente (UnrecoverableError), sem consumir as 5 tentativas', async () => {
    if (!redisAvailable) return;
    const send = jest.fn().mockResolvedValue({ providerMessageId: '<x@y>' });
    startWorker(send);

    const data = baseData({ to: 'endereco-invalido', dedupeKey: 'malformado-1' });
    const jobId = EmailOutboundQueueService.buildJobId(data);

    await queue.add('send', data, {
      jobId,
      attempts: 5,
      backoff: { type: 'exponential', delay: 10_000 },
    });

    const state = await waitForJobState(jobId, ['failed']);
    expect(state).toBe('failed');
    expect(send).not.toHaveBeenCalled();

    const job = await queue.getJob(jobId);
    // UnrecoverableError marca o job como failed já na 1a tentativa, não espera as 5.
    expect(job?.attemptsMade).toBe(1);
  });

  it('falha transitória é retentada (mais de uma tentativa) até o provider aceitar', async () => {
    if (!redisAvailable) return;
    let calls = 0;
    const send = jest.fn().mockImplementation(async () => {
      calls += 1;
      if (calls < 3) throw new Error('timeout transitório de conexão SMTP');
      return { providerMessageId: '<x@y>' };
    });
    startWorker(send);

    const data = baseData({ dedupeKey: 'transitorio-1' });
    const jobId = EmailOutboundQueueService.buildJobId(data);

    await queue.add('send', data, {
      jobId,
      attempts: 5,
      // backoff curto só para o teste não demorar; comportamento (retry acontece) é o mesmo.
      backoff: { type: 'exponential', delay: 50 },
    });

    const state = await waitForJobState(jobId, ['completed']);
    expect(state).toBe('completed');
    expect(send).toHaveBeenCalledTimes(3);
  });
});
