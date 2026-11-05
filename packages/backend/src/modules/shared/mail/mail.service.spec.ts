import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { validateEnv } from '../../../config/env.schema';
import { MailService } from './mail.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn().mockReturnValue({}) }));

function build(env: Record<string, unknown>) {
  const config = { get: (key: string) => env[key] } as unknown as ConfigService;
  const service = new MailService(config);
  const logger = (service as unknown as { logger: { error: jest.Mock; warn: jest.Mock } }).logger;
  const error = jest.spyOn(logger, 'error').mockImplementation();
  const warn = jest.spyOn(logger, 'warn').mockImplementation();
  return { service, error, warn };
}

describe('MailService.onModuleInit', () => {
  beforeEach(() => jest.clearAllMocks());

  it('produção sem SMTP_HOST: error citando SMTP_HOST, não lança, sendMail só loga', async () => {
    const { service, error } = build({
      NODE_ENV: 'production',
      MAIL_FROM: 'no-reply@seudominio.com.br',
    });
    expect(() => service.onModuleInit()).not.toThrow();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('SMTP_HOST'));
    await expect(service.sendMail('a@b.c', 's', 'h')).resolves.toBeUndefined();
    expect(nodemailer.createTransport).not.toHaveBeenCalled();
  });

  it.each([undefined, 'no-reply@example.com', 'no-reply@mail.example.com'])(
    'produção com SMTP_HOST e MAIL_FROM=%s: error citando MAIL_FROM',
    (from) => {
      const { service, error } = build({
        NODE_ENV: 'production',
        SMTP_HOST: 'smtp.seuservidor.com',
        MAIL_FROM: from,
      });
      expect(() => service.onModuleInit()).not.toThrow();
      expect(error).toHaveBeenCalledWith(expect.stringContaining('MAIL_FROM'));
    },
  );

  it.each([
    'Loja <no-reply@example.com>',
    '"Loja" <no-reply@example.com>',
    'Loja <no-reply@mail.example.com> ',
    'Loja <NO-REPLY@EXAMPLE.COM>',
  ])('produção com MAIL_FROM=%s (formato com nome): error citando MAIL_FROM', (from) => {
    const { service, error } = build({
      NODE_ENV: 'production',
      SMTP_HOST: 'smtp.seuservidor.com',
      MAIL_FROM: from,
    });
    service.onModuleInit();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('MAIL_FROM'));
  });

  it.each([
    'Loja <no-reply@notexample.com>',
    '"Loja" <no-reply@example.com.br>',
    'Loja <no-reply@seudominio.com.br>',
  ])('produção com MAIL_FROM=%s (formato com nome): não é tratado como exemplo', (from) => {
    const { service, error } = build({
      NODE_ENV: 'production',
      SMTP_HOST: 'smtp.seuservidor.com',
      MAIL_FROM: from,
    });
    service.onModuleInit();
    expect(error).not.toHaveBeenCalled();
  });

  it('produção bem configurada: sem error', () => {
    const { service, error } = build({
      NODE_ENV: 'production',
      SMTP_HOST: 'smtp.seuservidor.com',
      MAIL_FROM: 'no-reply@seudominio.com.br',
    });
    service.onModuleInit();
    expect(error).not.toHaveBeenCalled();
  });

  it.each([['no-reply@notexample.com'], ['no-reply@example.com.br'], ['NO-REPLY@SeuDominio.com']])(
    'produção com MAIL_FROM=%s: não é tratado como exemplo',
    (from) => {
      const { service, error } = build({
        NODE_ENV: 'production',
        SMTP_HOST: 'smtp.seuservidor.com',
        MAIL_FROM: from,
      });
      service.onModuleInit();
      expect(error).not.toHaveBeenCalled();
    },
  );

  it.each(['development', 'test'])('%s com tudo faltando: nunca error', (nodeEnv) => {
    const { service, error } = build({ NODE_ENV: nodeEnv, MAIL_FROM: 'no-reply@example.com' });
    service.onModuleInit();
    expect(error).not.toHaveBeenCalled();
  });

  it('produção com SMTP_HOST e MAIL_FROM ausentes: 2 errors, sem valores de variáveis', () => {
    const { service, error } = build({
      NODE_ENV: 'production',
      SMTP_USER: 'synthetic-user-qa',
      SMTP_PASSWORD: 'synthetic-pass-qa',
      MAIL_FROM: 'no-reply@example.com',
    });
    service.onModuleInit();
    expect(error).toHaveBeenCalledTimes(2);
    const logged = error.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).not.toMatch(/synthetic-|no-reply@/);
  });

  it('desenvolvimento sem SMTP_HOST: só warn', () => {
    const { service, error, warn } = build({ NODE_ENV: 'development' });
    service.onModuleInit();
    expect(warn).toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  // Ponta a ponta: a config vem do validateEnv real, como o ConfigModule a entrega.
  it.each([
    ['false', false],
    ['true', true],
  ])('SMTP_SECURE=%j vindo de validateEnv repassa secure: %s ao transporte', (raw, expected) => {
    const { service } = build(
      validateEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        JWT_SECRET: 'synthetic-jwt-secret-0123456789',
        NODE_ENV: 'development',
        SMTP_HOST: 'smtp.seuservidor.com',
        SMTP_SECURE: raw,
      }),
    );
    service.onModuleInit();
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
    const { service } = build(
      validateEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        JWT_SECRET: 'synthetic-jwt-secret-0123456789',
        NODE_ENV: 'development',
        SMTP_HOST: 'smtp.seuservidor.com',
        SMTP_PORT: raw,
      }),
    );
    service.onModuleInit();
    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ port: expected }),
    );
  });
});

describe('MailService layout transacional', () => {
  const URL = 'https://app.exemplo/x?t=abc';
  function setup(smtp = true) {
    const { service } = build({ NODE_ENV: 'development' });
    const sendMail = jest.fn().mockResolvedValue(undefined);
    (service as unknown as { transporter: unknown }).transporter = smtp ? { sendMail } : null;
    return { service, sendMail };
  }
  type Svc = MailService;
  const cases: [string, string, (s: Svc) => Promise<void>][] = [
    [
      'Redefinição de senha',
      'Você solicitou a redefinição da sua senha.',
      (s) => s.sendPasswordResetEmail('a@b.c', URL),
    ],
    [
      'Novo login detectado na sua conta',
      'Detectamos um login na sua conta',
      (s) => s.sendNewDeviceLoginEmail('a@b.c', { ip: '1.1.1.1' }),
    ],
    [
      'Sua senha foi alterada',
      'A senha da sua conta foi alterada agora.',
      (s) => s.sendPasswordChangedEmail('a@b.c'),
    ],
    [
      'Chamado recebido',
      'Recebemos seu chamado:',
      (s) => s.sendSupportTicketCreatedEmail('a@b.c', 'Oi'),
    ],
    [
      'Atualização no seu chamado',
      'foi atualizado.',
      (s) => s.sendSupportTicketUpdatedEmail('a@b.c', 'Oi', 'ABERTO', 'ok'),
    ],
    [
      'Atualização nos nossos Termos de Uso',
      'Nossos Termos de Uso foram atualizados.',
      (s) => s.sendTermsUpdatedEmail('a@b.c', URL),
    ],
    [
      'Inscrição confirmada — status do serviço',
      'Você vai receber um e-mail sempre que houver',
      (s) => s.sendStatusSubscriptionConfirmedEmail('a@b.c', URL),
    ],
    [
      'Atualização de status do serviço',
      'Cancelar inscrição desses avisos',
      (s) => s.sendStatusUpdateEmail('a@b.c', 'msg', URL),
    ],
    [
      'Código para vincular o Telegram',
      'Use este código no bot do Telegram',
      (s) => s.sendTelegramLinkCodeEmail('a@b.c', 'ABC123'),
    ],
  ];

  it.each(cases)('%s: assunto, layout e compatibilidade', async (subject, phrase, call) => {
    const { service, sendMail } = setup();
    await call(service);
    const arg = sendMail.mock.calls[0][0];
    expect(arg.subject).toBe(subject);
    expect(arg.html).toContain('<table');
    expect(arg.html).toContain('SIL');
    expect(arg.html).toContain(phrase);
    expect(arg.html).toContain('max-width');
    expect(arg.html).toContain('width="100%"');
    expect(arg.html).not.toMatch(/<svg|<style|<link|@import/i);
  });

  it.each([
    ['reset', (s: Svc) => s.sendPasswordResetEmail('a@b.c', URL)],
    ['termos', (s: Svc) => s.sendTermsUpdatedEmail('a@b.c', URL)],
    ['cancelar', (s: Svc) => s.sendStatusSubscriptionConfirmedEmail('a@b.c', URL)],
  ])('%s: href e URL como texto visível', async (_n, call) => {
    const { service, sendMail } = setup();
    await call(service);
    const html: string = sendMail.mock.calls[0][0].html;
    expect(html).toContain(`<a href="${URL}"`);
    expect(html).toContain(`>${URL}<`);
  });

  it('escapa dados do usuário', async () => {
    const { service, sendMail } = setup();
    await service.sendStatusUpdateEmail('a@b.c', '<script>alert(1)</script>', URL);
    await service.sendNewDeviceLoginEmail('a@b.c', { userAgent: '<img src=x onerror=alert(1)>' });
    for (const [a] of sendMail.mock.calls) {
      expect(a.html).not.toContain('<script>');
      expect(a.html).not.toContain('<img src=x');
    }
    expect(sendMail.mock.calls[0][0].html).toContain('&lt;script&gt;');
    expect(sendMail.mock.calls[1][0].html).toContain('&lt;img');
  });

  it('sem SMTP só loga', async () => {
    const { service } = setup(false);
    const logger = (service as unknown as { logger: { log: jest.Mock } }).logger;
    const log = jest.spyOn(logger, 'log').mockImplementation();
    await expect(service.sendPasswordChangedEmail('a@b.c')).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('SMTP não configurado'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('a@b.c'));
  });

  it('quebra URLs longas (360px): estilo no corpo e nos links', async () => {
    const { service, sendMail } = setup();
    await service.sendPasswordResetEmail('a@b.c', `https://app.exemplo/reset?t=${'a'.repeat(64)}`);
    const html: string = sendMail.mock.calls[0][0].html;
    expect(html).toContain('overflow-wrap:anywhere');
    expect(html).toContain('table-layout:fixed');
    expect(html).toMatch(/<a href="[^"]+" style="[^"]*word-break:break-all/);
  });
});
