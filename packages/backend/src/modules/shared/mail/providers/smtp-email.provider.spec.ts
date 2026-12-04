import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { validateEnv } from '../../../../config/env.schema';
import { SmtpEmailProvider } from './smtp-email.provider';

jest.mock('nodemailer', () => ({ createTransport: jest.fn().mockReturnValue({}) }));

function build(env: Record<string, unknown>) {
  const config = { get: (key: string) => env[key] } as unknown as ConfigService;
  const provider = new SmtpEmailProvider(config);
  const logger = (provider as unknown as { logger: { error: jest.Mock; warn: jest.Mock } }).logger;
  const error = jest.spyOn(logger, 'error').mockImplementation();
  const warn = jest.spyOn(logger, 'warn').mockImplementation();
  return { provider, error, warn };
}

const baseMessage = {
  to: 'a@b.c',
  subject: 's',
  html: '<p>h</p>',
  text: 'h',
  flow: 'transactional' as const,
};

describe('SmtpEmailProvider.onModuleInit (comportamento preservado de MailService)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('produção sem SMTP_HOST: error citando SMTP_HOST, não lança, send() resolve sem enviar', async () => {
    const { provider, error } = build({
      NODE_ENV: 'production',
      MAIL_FROM: 'no-reply@seudominio.com.br',
    });
    expect(() => provider.onModuleInit()).not.toThrow();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('SMTP_HOST'));
    await expect(provider.send(baseMessage)).resolves.toEqual({ providerMessageId: undefined });
    expect(nodemailer.createTransport).not.toHaveBeenCalled();
  });

  it.each([undefined, 'no-reply@example.com', 'no-reply@mail.example.com'])(
    'produção com SMTP_HOST e MAIL_FROM=%s: error citando MAIL_FROM',
    (from) => {
      const { provider, error } = build({
        NODE_ENV: 'production',
        SMTP_HOST: 'smtp.seuservidor.com',
        MAIL_FROM: from,
      });
      expect(() => provider.onModuleInit()).not.toThrow();
      expect(error).toHaveBeenCalledWith(expect.stringContaining('MAIL_FROM'));
    },
  );

  it.each([
    'Loja <no-reply@example.com>',
    '"Loja" <no-reply@example.com>',
    'Loja <no-reply@mail.example.com> ',
    'Loja <NO-REPLY@EXAMPLE.COM>',
  ])('produção com MAIL_FROM=%s (formato com nome): error citando MAIL_FROM', (from) => {
    const { provider, error } = build({
      NODE_ENV: 'production',
      SMTP_HOST: 'smtp.seuservidor.com',
      MAIL_FROM: from,
    });
    provider.onModuleInit();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('MAIL_FROM'));
  });

  it.each([
    'Loja <no-reply@notexample.com>',
    '"Loja" <no-reply@example.com.br>',
    'Loja <no-reply@seudominio.com.br>',
  ])('produção com MAIL_FROM=%s (formato com nome): não é tratado como exemplo', (from) => {
    const { provider, error } = build({
      NODE_ENV: 'production',
      SMTP_HOST: 'smtp.seuservidor.com',
      MAIL_FROM: from,
    });
    provider.onModuleInit();
    expect(error).not.toHaveBeenCalled();
  });

  it('produção bem configurada: sem error', () => {
    const { provider, error } = build({
      NODE_ENV: 'production',
      SMTP_HOST: 'smtp.seuservidor.com',
      MAIL_FROM: 'no-reply@seudominio.com.br',
    });
    provider.onModuleInit();
    expect(error).not.toHaveBeenCalled();
  });

  it.each([['no-reply@notexample.com'], ['no-reply@example.com.br'], ['NO-REPLY@SeuDominio.com']])(
    'produção com MAIL_FROM=%s: não é tratado como exemplo',
    (from) => {
      const { provider, error } = build({
        NODE_ENV: 'production',
        SMTP_HOST: 'smtp.seuservidor.com',
        MAIL_FROM: from,
      });
      provider.onModuleInit();
      expect(error).not.toHaveBeenCalled();
    },
  );

  it.each(['development', 'test'])('%s com tudo faltando: nunca error', (nodeEnv) => {
    const { provider, error } = build({ NODE_ENV: nodeEnv, MAIL_FROM: 'no-reply@example.com' });
    provider.onModuleInit();
    expect(error).not.toHaveBeenCalled();
  });

  it('produção com SMTP_HOST e MAIL_FROM ausentes: 2 errors, sem valores de variáveis', () => {
    const { provider, error } = build({
      NODE_ENV: 'production',
      SMTP_USER: 'synthetic-user-qa',
      SMTP_PASSWORD: 'synthetic-pass-qa',
      MAIL_FROM: 'no-reply@example.com',
    });
    provider.onModuleInit();
    expect(error).toHaveBeenCalledTimes(2);
    const logged = error.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).not.toMatch(/synthetic-|no-reply@/);
  });

  it('desenvolvimento sem SMTP_HOST: só warn', () => {
    const { provider, error, warn } = build({ NODE_ENV: 'development' });
    provider.onModuleInit();
    expect(warn).toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  // Ponta a ponta: a config vem do validateEnv real, como o ConfigModule a entrega.
  it.each([
    ['false', false],
    ['true', true],
  ])('SMTP_SECURE=%j vindo de validateEnv repassa secure: %s ao transporte', (raw, expected) => {
    const { provider } = build(
      validateEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        JWT_SECRET: 'synthetic-jwt-secret-0123456789',
        NODE_ENV: 'development',
        SMTP_HOST: 'smtp.seuservidor.com',
        SMTP_SECURE: raw,
      }),
    );
    provider.onModuleInit();
    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ secure: expected }),
    );
  });

  it.each([
    ['', 587],
    [' ', 587],
    [undefined, 587],
    ['465', 465],
    [' 25 ', 25],
  ])('SMTP_PORT=%j vindo de validateEnv chega ao transporte como %d', (raw, expected) => {
    const { provider } = build(
      validateEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        JWT_SECRET: 'synthetic-jwt-secret-0123456789',
        NODE_ENV: 'development',
        SMTP_HOST: 'smtp.seuservidor.com',
        SMTP_PORT: raw,
      }),
    );
    provider.onModuleInit();
    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ port: expected }),
    );
  });
});

describe('SmtpEmailProvider: limites de tempo do transporte (M5)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('define limites de conexão, saudação e socket em vez dos padrões de 2 min e 10 min do nodemailer', () => {
    const { provider } = build(
      validateEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        JWT_SECRET: 'synthetic-jwt-secret-0123456789',
        NODE_ENV: 'development',
        SMTP_HOST: 'smtp.seuservidor.com',
      }),
    );
    provider.onModuleInit();
    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 30_000,
      }),
    );
  });
});

describe('SmtpEmailProvider.send', () => {
  beforeEach(() => jest.clearAllMocks());

  function setupWithTransporter() {
    const { provider } = build({ NODE_ENV: 'development' });
    const sendMail = jest.fn().mockResolvedValue({ messageId: '<from-transport@x>' });
    (provider as unknown as { transporter: unknown }).transporter = { sendMail };
    return { provider, sendMail };
  }

  it('WHEN transporter configurado THEN chama transporter.sendMail com to/subject/html/text/headers/messageId', async () => {
    const { provider, sendMail } = setupWithTransporter();

    await provider.send({
      to: 'destinatario@exemplo.com',
      subject: 'Assunto',
      html: '<p>corpo</p>',
      text: 'corpo',
      flow: 'marketing',
      headers: { 'List-Unsubscribe': '<mailto:unsub@exemplo.com>' },
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'destinatario@exemplo.com',
        subject: 'Assunto',
        html: '<p>corpo</p>',
        text: 'corpo',
        headers: { 'List-Unsubscribe': '<mailto:unsub@exemplo.com>' },
        messageId: expect.stringMatching(/^<.+@.+>$/),
      }),
    );
  });

  describe('remetente por fluxo', () => {
    function sendWith(env: Record<string, unknown>, flow: 'transactional' | 'marketing') {
      const { provider } = build({ NODE_ENV: 'development', ...env });
      const sendMail = jest.fn().mockResolvedValue({ messageId: '<x@y>' });
      (provider as unknown as { transporter: unknown }).transporter = { sendMail };
      provider.onModuleInit();
      (provider as unknown as { transporter: unknown }).transporter = { sendMail };
      return provider.send({ ...baseMessage, flow }).then(() => sendMail.mock.calls[0][0]);
    }

    const env = {
      MAIL_FROM: 'geral@sil.test',
      MAIL_FROM_TRANSACTIONAL: 'no-reply@mail.sil.test',
      MAIL_FROM_MARKETING: 'ofertas@news.sil.test',
    };

    it('cada fluxo usa o seu remetente e o Message-ID leva o domínio dele', async () => {
      const tx = await sendWith(env, 'transactional');
      expect(tx.from).toBe('no-reply@mail.sil.test');
      expect(tx.messageId).toMatch(/@mail\.sil\.test>$/);
      const mk = await sendWith(env, 'marketing');
      expect(mk.from).toBe('ofertas@news.sil.test');
      expect(mk.messageId).toMatch(/@news\.sil\.test>$/);
    });

    it('sem remetente do fluxo cai no MAIL_FROM', async () => {
      const mk = await sendWith({ MAIL_FROM: 'geral@sil.test' }, 'marketing');
      expect(mk.from).toBe('geral@sil.test');
    });

    it('produção com remetente de fluxo de exemplo: error citando a variável', () => {
      const { provider, error } = build({
        NODE_ENV: 'production',
        SMTP_HOST: 'smtp.seuservidor.com',
        MAIL_FROM: 'geral@sil.com.br',
        MAIL_FROM_MARKETING: 'Ofertas <o@news.example.com>',
      });
      provider.onModuleInit();
      expect(error).toHaveBeenCalledWith(expect.stringContaining('MAIL_FROM_MARKETING'));
    });
  });

  it('THEN retorna o providerMessageId do transporte quando houver', async () => {
    const { provider } = setupWithTransporter();

    const result = await provider.send(baseMessage);

    expect(result.providerMessageId).toBe('<from-transport@x>');
  });

  it('WHEN sem transporter configurado THEN resolve sem lançar e sem providerMessageId', async () => {
    const { provider } = build({ NODE_ENV: 'development' });

    await expect(provider.send(baseMessage)).resolves.toEqual({ providerMessageId: undefined });
  });

  it('THEN cada envio recebe um Message-ID não vazio e diferente do anterior', async () => {
    const { provider, sendMail } = setupWithTransporter();

    await provider.send(baseMessage);
    await provider.send(baseMessage);

    const [first, second] = sendMail.mock.calls.map((c) => c[0].messageId);
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(first).not.toBe(second);
  });
});
