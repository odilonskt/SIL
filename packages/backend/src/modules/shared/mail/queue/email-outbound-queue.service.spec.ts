import { Queue } from 'bullmq';
import { EmailJobData, EmailOutboundQueueService, EmailType } from './email-outbound-queue.service';
import { hashRecipient } from '../pii/hash-recipient';

function buildService() {
  const add = jest.fn().mockResolvedValue(undefined);
  const queue = { add } as unknown as Queue<EmailJobData>;
  const service = new EmailOutboundQueueService(queue);
  return { service, add };
}

const EMAIL_TYPES: EmailType[] = [
  'auth.new-device-login',
  'auth.password-reset',
  'auth.password-changed',
  'support.ticket-created',
  'support.ticket-updated',
  'legal.terms-updated',
  'status.subscription-confirmation',
  'status.subscription-confirmed',
  'status.update',
  'telegram.link-code',
  'billing.payment-approved',
  'billing.payment-failed',
  'billing.plan-changed',
  'billing.subscription-expiring',
  'billing.subscription-expired',
  'billing.subscription-canceled',
];

function baseData(type: EmailType, overrides: Partial<EmailJobData> = {}): EmailJobData {
  return {
    type,
    flow: 'transactional',
    to: 'destinatario@exemplo.com',
    subject: 'assunto',
    html: '<p>h</p>',
    text: 'h',
    dedupeKey: 'chave-1',
    ...overrides,
  };
}

describe('EmailOutboundQueueService', () => {
  describe.each(EMAIL_TYPES)('%s', (type) => {
    it('WHEN enqueue é chamado sem userId THEN jobId usa "anon-" + hash do destinatário (sem ":") e tem exatamente 3 segmentos', async () => {
      const { service, add } = buildService();
      const data = baseData(type);

      await service.enqueue(data);

      const expectedJobId = `${type}:anon-${hashRecipient(data.to)}:${data.dedupeKey}`;
      expect(add).toHaveBeenCalledWith(
        'send',
        data,
        expect.objectContaining({ jobId: expectedJobId }),
      );
      // Regressão da issue #348: BullMQ só aceita um jobId customizado com ":" se ele tiver
      // exatamente 2 ocorrências (3 segmentos); `anon:<hash>` como segmento do meio produzia
      // 3 ocorrências (4 segmentos) e o Queue.add lançava "Custom Id cannot contain :".
      expect((expectedJobId.match(/:/g) ?? []).length).toBe(2);
      expect(expectedJobId.split(':')).toHaveLength(3);
    });

    it('WHEN enqueue é chamado com userId THEN jobId usa o userId', async () => {
      const { service, add } = buildService();
      const data = baseData(type, { userId: 'user-123' });

      await service.enqueue(data);

      expect(add).toHaveBeenCalledWith(
        'send',
        data,
        expect.objectContaining({ jobId: `${type}:user-123:${data.dedupeKey}` }),
      );
    });
  });

  it('THEN define attempts/backoff/removeOnComplete/removeOnFail', async () => {
    const { service, add } = buildService();

    await service.enqueue(baseData('auth.password-reset'));

    expect(add).toHaveBeenCalledWith(
      'send',
      expect.anything(),
      expect.objectContaining({
        attempts: expect.any(Number),
        backoff: { type: 'exponential', delay: expect.any(Number) },
        removeOnComplete: { count: expect.any(Number) },
        removeOnFail: { count: expect.any(Number) },
      }),
    );
  });

  it('WHEN chamado duas vezes com o mesmo type/userId/dedupeKey THEN produz o mesmo jobId', async () => {
    const { service, add } = buildService();
    const data = baseData('support.ticket-created', { userId: 'user-9' });

    await service.enqueue(data);
    await service.enqueue(data);

    const [firstJobId] = [add.mock.calls[0][2].jobId, add.mock.calls[1][2].jobId];
    expect(add.mock.calls[0][2].jobId).toBe(firstJobId);
    expect(add.mock.calls[1][2].jobId).toBe(firstJobId);
  });

  it('WHEN chamado com dedupeKey diferente THEN produz jobId diferente', async () => {
    const { service, add } = buildService();

    await service.enqueue(baseData('support.ticket-created', { dedupeKey: 'a' }));
    await service.enqueue(baseData('support.ticket-created', { dedupeKey: 'b' }));

    expect(add.mock.calls[0][2].jobId).not.toBe(add.mock.calls[1][2].jobId);
  });

  // Regressão da issue #348 (QA): o jobId precisa ser aceito pelo BullMQ de verdade (ver
  // `node_modules/bullmq/dist/cjs/classes/job.js`: um jobId com ":" só é válido com
  // exatamente 2 ocorrências/3 segmentos), não só "parecer certo" num mock de `queue.add`.
  // `email-outbound.integration.spec.ts` (QA) cobre isso contra Redis/BullMQ reais; estes
  // testes travam o formato exato aqui, numa suíte que não depende de infra.
  describe('formato exato do jobId (trava regressão, ver issue #348)', () => {
    it('EmailOutboundQueueService.buildJobId: sem userId, documenta "anon-<hash>" (hífen, não ":")', () => {
      const jobId = EmailOutboundQueueService.buildJobId({
        type: 'auth.password-reset',
        to: 'destinatario@exemplo.com',
        dedupeKey: 'chave-1',
      });

      expect(jobId).toBe(
        `auth.password-reset:anon-${hashRecipient('destinatario@exemplo.com')}:chave-1`,
      );
      expect(jobId.split(':')).toHaveLength(3);
    });

    it('EmailOutboundQueueService.buildJobId: com userId, documenta "<type>:<userId>:<dedupeKey>"', () => {
      const jobId = EmailOutboundQueueService.buildJobId({
        type: 'support.ticket-created',
        userId: 'user-123',
        to: 'destinatario@exemplo.com',
        dedupeKey: 'chave-1',
      });

      expect(jobId).toBe('support.ticket-created:user-123:chave-1');
      expect(jobId.split(':')).toHaveLength(3);
    });

    it('WHEN userId ou dedupeKey contêm ":" THEN o jobId ainda assim tem exatamente 3 segmentos (sanitização defensiva)', () => {
      const withColonInUserId = EmailOutboundQueueService.buildJobId({
        type: 'support.ticket-created',
        userId: 'tenant:user-123',
        to: 'a@b.c',
        dedupeKey: 'k',
      });
      const withColonInDedupeKey = EmailOutboundQueueService.buildJobId({
        type: 'support.ticket-created',
        to: 'a@b.c',
        dedupeKey: 'incident:42',
      });

      expect(withColonInUserId.split(':')).toHaveLength(3);
      expect(withColonInDedupeKey.split(':')).toHaveLength(3);
    });

    it('THEN nenhum jobId gerado (com ou sem userId, para nenhum EmailType) viola a regra do BullMQ (0 ou exatamente 2 ":")', () => {
      for (const type of EMAIL_TYPES) {
        for (const userId of [undefined, 'user-abc']) {
          const jobId = EmailOutboundQueueService.buildJobId({
            type,
            userId,
            to: 'destinatario@exemplo.com',
            dedupeKey: 'chave-1',
          });
          const colonCount = (jobId.match(/:/g) ?? []).length;
          expect(colonCount === 0 || colonCount === 2).toBe(true);
        }
      }
    });
  });
});
