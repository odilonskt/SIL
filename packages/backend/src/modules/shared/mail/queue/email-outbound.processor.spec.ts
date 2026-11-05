import { ConfigService } from '@nestjs/config';
import { Job, UnrecoverableError } from 'bullmq';
import { EmailProvider } from '../interfaces/email-provider.interface';
import { EmailProviderRegistry } from '../email-provider.registry';
import { EmailOutboundProcessor } from './email-outbound.processor';
import { EmailJobData } from './email-outbound-queue.service';

function buildProcessor(provider: EmailProvider, env: Record<string, unknown> = {}) {
  const registry = new EmailProviderRegistry([provider]);
  registry.onModuleInit();
  const config = { get: (key: string) => env[key] } as unknown as ConfigService;
  const processor = new EmailOutboundProcessor(registry, config);
  const logger = (processor as unknown as { logger: { log: jest.Mock; error: jest.Mock } }).logger;
  jest.spyOn(logger, 'log').mockImplementation();
  jest.spyOn(logger, 'error').mockImplementation();
  return { processor, logger };
}

function fakeJob(
  data: Partial<EmailJobData> & Pick<EmailJobData, 'type' | 'to'>,
): Job<EmailJobData> {
  const full: EmailJobData = {
    flow: 'transactional',
    subject: 'Assunto confidencial',
    html: '<p>corpo confidencial</p>',
    text: 'corpo confidencial',
    dedupeKey: 'k',
    ...data,
  };
  return { id: 'job-1', data: full } as unknown as Job<EmailJobData>;
}

function fakeProvider(name = 'smtp'): EmailProvider & { send: jest.Mock } {
  return { name, send: jest.fn().mockResolvedValue({ providerMessageId: '<x@y>' }) };
}

describe('EmailOutboundProcessor', () => {
  it('WHEN o job é processado THEN resolve o EmailProvider pelo registro e chama send com html+text', async () => {
    const provider = fakeProvider();
    const { processor } = buildProcessor(provider, { EMAIL_PROVIDER: 'smtp' });

    await processor.process(
      fakeJob({ type: 'auth.password-reset', to: 'a@b.com', html: '<p>h</p>', text: 'h' }),
    );

    expect(provider.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'a@b.com', html: '<p>h</p>', text: 'h' }),
    );
  });

  it('WHEN flow é "marketing" THEN inclui List-Unsubscribe e List-Unsubscribe-Post', async () => {
    const provider = fakeProvider();
    const { processor } = buildProcessor(provider, { EMAIL_PROVIDER: 'smtp' });

    await processor.process(
      fakeJob({ type: 'auth.password-reset', to: 'a@b.com', flow: 'marketing' }),
    );

    const sentMessage = provider.send.mock.calls[0][0];
    expect(sentMessage.headers['List-Unsubscribe']).toBeTruthy();
    expect(sentMessage.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('WHEN flow é "transactional" THEN não inclui nenhum dos dois cabeçalhos', async () => {
    const provider = fakeProvider();
    const { processor } = buildProcessor(provider, { EMAIL_PROVIDER: 'smtp' });

    await processor.process(
      fakeJob({ type: 'auth.password-reset', to: 'a@b.com', flow: 'transactional' }),
    );

    const sentMessage = provider.send.mock.calls[0][0];
    expect(sentMessage.headers?.['List-Unsubscribe']).toBeUndefined();
    expect(sentMessage.headers?.['List-Unsubscribe-Post']).toBeUndefined();
  });

  it('WHEN o provider lança um erro transitório THEN o processor relança (BullMQ aplica retry/backoff normalmente)', async () => {
    const provider = fakeProvider();
    provider.send.mockRejectedValue(new Error('timeout de conexão'));
    const { processor } = buildProcessor(provider, { EMAIL_PROVIDER: 'smtp' });

    await expect(
      processor.process(fakeJob({ type: 'auth.password-reset', to: 'a@b.com' })),
    ).rejects.toThrow('timeout de conexão');
    await expect(
      processor.process(fakeJob({ type: 'auth.password-reset', to: 'a@b.com' })),
    ).rejects.not.toThrow(UnrecoverableError);
  });

  it('WHEN o destinatário tem formato inválido THEN lança UnrecoverableError sem chamar o provider', async () => {
    const provider = fakeProvider();
    const { processor } = buildProcessor(provider, { EMAIL_PROVIDER: 'smtp' });

    await expect(
      processor.process(fakeJob({ type: 'auth.password-reset', to: 'endereco-invalido' })),
    ).rejects.toThrow(UnrecoverableError);
    expect(provider.send).not.toHaveBeenCalled();
  });

  describe('PII-safe logging', () => {
    const SECRET_EMAIL = 'destinatario-secreto@exemplo.com';
    const SECRET_SUBJECT = 'Assunto super secreto do usuário';
    const SECRET_BODY_HTML = '<p>corpo com dado sensível XYZ123</p>';
    const SECRET_BODY_TEXT = 'corpo com dado sensível XYZ123';

    function assertNoPii(logger: { log: jest.Mock; error: jest.Mock }) {
      const allCalls = [...logger.log.mock.calls, ...logger.error.mock.calls].map((c) =>
        c.map(String).join(' '),
      );
      const joined = allCalls.join('\n');
      expect(joined).not.toContain(SECRET_EMAIL);
      expect(joined).not.toContain(SECRET_SUBJECT);
      expect(joined).not.toContain(SECRET_BODY_HTML);
      expect(joined).not.toContain(SECRET_BODY_TEXT);
      expect(joined).not.toContain('dado sensível XYZ123');
    }

    it('WHEN envio é bem-sucedido THEN nenhum log contém e-mail/assunto/corpo', async () => {
      const provider = fakeProvider();
      const { processor, logger } = buildProcessor(provider, { EMAIL_PROVIDER: 'smtp' });

      await processor.process(
        fakeJob({
          type: 'support.ticket-created',
          to: SECRET_EMAIL,
          subject: SECRET_SUBJECT,
          html: SECRET_BODY_HTML,
          text: SECRET_BODY_TEXT,
        }),
      );

      assertNoPii(logger);
    });

    it('WHEN envio falha (transitório) THEN nenhum log contém e-mail/assunto/corpo', async () => {
      const provider = fakeProvider();
      provider.send.mockRejectedValue(new Error(`recusado: ${SECRET_EMAIL} não existe`));
      const { processor, logger } = buildProcessor(provider, { EMAIL_PROVIDER: 'smtp' });

      await expect(
        processor.process(
          fakeJob({
            type: 'support.ticket-created',
            to: SECRET_EMAIL,
            subject: SECRET_SUBJECT,
            html: SECRET_BODY_HTML,
            text: SECRET_BODY_TEXT,
          }),
        ),
      ).rejects.toThrow();

      assertNoPii(logger);
    });

    it('WHEN envio falha (permanente, endereço inválido) THEN nenhum log contém e-mail/assunto/corpo', async () => {
      const provider = fakeProvider();
      const { processor, logger } = buildProcessor(provider, { EMAIL_PROVIDER: 'smtp' });

      await expect(
        processor.process(
          fakeJob({
            type: 'support.ticket-created',
            to: 'invalido',
            subject: SECRET_SUBJECT,
            html: SECRET_BODY_HTML,
            text: SECRET_BODY_TEXT,
          }),
        ),
      ).rejects.toThrow(UnrecoverableError);

      assertNoPii(logger);
    });
  });
});
