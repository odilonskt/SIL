import { textFromHtml } from './text-from-html';
import { EmailOutboundQueueService } from './queue/email-outbound-queue.service';
import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';

function build(frontendUrl?: string) {
  const enqueue = jest.fn().mockResolvedValue(undefined);
  const queueService = { enqueue } as unknown as EmailOutboundQueueService;
  const service = new MailService(queueService, {
    get: () => frontendUrl,
  } as unknown as ConfigService);
  const logger = (service as unknown as { logger: { error: jest.Mock } }).logger;
  const error = jest.spyOn(logger, 'error').mockImplementation();
  return { service, enqueue, error };
}

describe('MailService — orquestração (enfileira, nunca lança)', () => {
  const URL = 'https://app.exemplo/x?t=abc';

  type Svc = MailService;
  const cases: [string, string, (s: Svc) => Promise<boolean>][] = [
    ['auth.password-reset', 'Redefinição de senha', (s) => s.sendPasswordResetEmail('a@b.c', URL)],
    [
      'auth.email-verification',
      'Confirme seu e-mail',
      (s) => s.sendEmailVerificationEmail('a@b.c', URL),
    ],
    ['auth.account-exists', 'Você já tem uma conta', (s) => s.sendAccountExistsEmail('a@b.c', URL)],
    [
      'auth.oauth-link-confirmation',
      'Confirme o vínculo com o Google',
      (s) => s.sendOAuthLinkConfirmationEmail('a@b.c', URL),
    ],
    [
      'auth.new-device-login',
      'Novo login detectado na sua conta',
      (s) => s.sendNewDeviceLoginEmail('a@b.c', { ip: '1.1.1.1' }),
    ],
    ['auth.password-changed', 'Sua senha foi alterada', (s) => s.sendPasswordChangedEmail('a@b.c')],
    [
      'support.ticket-created',
      'Chamado recebido',
      (s) => s.sendSupportTicketCreatedEmail('a@b.c', 'Oi'),
    ],
    [
      'support.ticket-updated',
      'Atualização no seu chamado',
      (s) => s.sendSupportTicketUpdatedEmail('a@b.c', 'Oi', 'ABERTO', 'ok'),
    ],
    [
      'legal.terms-updated',
      'Atualização nos nossos Termos de Uso',
      (s) => s.sendTermsUpdatedEmail('a@b.c', URL, 1),
    ],
    [
      'status.subscription-confirmed',
      'Inscrição confirmada — status do serviço',
      (s) => s.sendStatusSubscriptionConfirmedEmail('a@b.c', URL),
    ],
    [
      'status.subscription-confirmation',
      'Confirme sua inscrição — status do serviço',
      (s) => s.sendStatusSubscriptionConfirmationEmail('a@b.c', URL),
    ],
    [
      'status.update',
      'Atualização de status do serviço',
      (s) => s.sendStatusUpdateEmail('a@b.c', 'msg', URL),
    ],
    [
      'telegram.link-code',
      'Código para vincular o Telegram',
      (s) => s.sendTelegramLinkCodeEmail('a@b.c', 'ABC123'),
    ],
  ];

  it.each(cases)(
    '%s: chama EmailOutboundQueueService.enqueue com type/flow/subject/dedupeKey corretos',
    async (type, subject, call) => {
      const { service, enqueue } = build();
      await call(service);

      expect(enqueue).toHaveBeenCalledTimes(1);
      const data = enqueue.mock.calls[0][0];
      expect(data.type).toBe(type);
      expect(data.flow).toBe('transactional');
      expect(data.subject).toBe(subject);
      expect(data.to).toBe('a@b.c');
      expect(typeof data.dedupeKey).toBe('string');
      expect(data.dedupeKey.length).toBeGreaterThan(0);
      expect(typeof data.text).toBe('string');
      expect(data.text.length).toBeGreaterThan(0);
    },
  );

  it.each(cases)(
    '%s: nunca lança quando enqueue rejeita (Redis indisponível)',
    async (_t, _s, call) => {
      const { service, enqueue, error } = build();
      enqueue.mockRejectedValue(new Error('Redis indisponível'));

      await expect(call(service)).resolves.toBe(false);
      expect(error).toHaveBeenCalled();
    },
  );

  it.each(cases)('%s: devolve true quando o e-mail entra na fila', async (_t, _s, call) => {
    const { service } = build();

    await expect(call(service)).resolves.toBe(true);
  });

  it('WHEN a mesma versão dos termos é avisada de novo THEN usa o mesmo dedupeKey (não duplica)', async () => {
    const { service, enqueue } = build();

    await service.sendTermsUpdatedEmail('a@b.c', URL, 3);
    await service.sendTermsUpdatedEmail('a@b.c', URL, 3);

    expect(enqueue.mock.calls[0][0].dedupeKey).toBe(enqueue.mock.calls[1][0].dedupeKey);
  });

  it('WHEN a versão dos termos muda THEN o dedupeKey muda (o job da versão anterior não descarta o novo)', async () => {
    const { service, enqueue } = build();

    await service.sendTermsUpdatedEmail('a@b.c', URL, 3);
    await service.sendTermsUpdatedEmail('a@b.c', URL, 4);

    const [first, second] = [enqueue.mock.calls[0][0], enqueue.mock.calls[1][0]];
    expect(first.dedupeKey).not.toBe(second.dedupeKey);
    // O jobId (tipo:dono:chave) também difere: é ele que o BullMQ usa para recusar duplicata.
    expect(EmailOutboundQueueService.buildJobId(first)).not.toBe(
      EmailOutboundQueueService.buildJobId(second),
    );
  });

  it('WHEN a senha é trocada duas vezes THEN cada aviso tem dedupeKey e jobId próprios (o job retido da primeira troca não descarta o segundo aviso)', async () => {
    const { service, enqueue } = build();

    await service.sendPasswordChangedEmail('a@b.c');
    await service.sendPasswordChangedEmail('a@b.c');

    const [first, second] = [enqueue.mock.calls[0][0], enqueue.mock.calls[1][0]];
    expect(first.dedupeKey).not.toBe(second.dedupeKey);
    expect(EmailOutboundQueueService.buildJobId(first)).not.toBe(
      EmailOutboundQueueService.buildJobId(second),
    );
  });

  it('WHEN enqueue falha THEN o log de erro não contém o endereço do destinatário', async () => {
    const { service, enqueue, error } = build();
    enqueue.mockRejectedValue(new Error('Redis indisponível'));

    await service.sendPasswordResetEmail('segredo@exemplo.com', URL);

    const logged = error.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).not.toContain('segredo@exemplo.com');
  });

  it('WHEN o mesmo pedido de reset é reenviado (mesma resetUrl) THEN usa o mesmo dedupeKey', async () => {
    const { service, enqueue } = build();

    await service.sendPasswordResetEmail('a@b.c', URL);
    await service.sendPasswordResetEmail('a@b.c', URL);

    expect(enqueue.mock.calls[0][0].dedupeKey).toBe(enqueue.mock.calls[1][0].dedupeKey);
  });

  it('WHEN o mesmo link de verificação é reenviado THEN usa o mesmo dedupeKey; token novo, dedupeKey novo', async () => {
    const { service, enqueue } = build();

    await service.sendEmailVerificationEmail('a@b.c', `${URL}1`);
    await service.sendEmailVerificationEmail('a@b.c', `${URL}1`);
    await service.sendEmailVerificationEmail('a@b.c', `${URL}2`);

    const keys = enqueue.mock.calls.map(([job]) => job.dedupeKey);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('WHEN o aviso "você já tem conta" é enviado duas vezes THEN cada um tem dedupeKey próprio (o job retido não descarta o seguinte)', async () => {
    const { service, enqueue } = build();

    await service.sendAccountExistsEmail('a@b.c', URL);
    await service.sendAccountExistsEmail('a@b.c', URL);

    const [first, second] = enqueue.mock.calls.map(([job]) => job.dedupeKey);
    expect(first).not.toBe(second);
  });

  it('WHEN dois pedidos de reset têm resetUrl diferente (tokens diferentes) THEN usam dedupeKey diferente', async () => {
    const { service, enqueue } = build();

    await service.sendPasswordResetEmail('a@b.c', `${URL}&n=1`);
    await service.sendPasswordResetEmail('a@b.c', `${URL}&n=2`);

    expect(enqueue.mock.calls[0][0].dedupeKey).not.toBe(enqueue.mock.calls[1][0].dedupeKey);
  });
});

describe('MailService — layout e conteúdo do HTML (compatibilidade com os templates atuais)', () => {
  const URL = 'https://app.exemplo/x?t=abc';

  type Svc = MailService;
  const layoutCases: [string, string, (s: Svc) => Promise<boolean>][] = [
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
      (s) => s.sendTermsUpdatedEmail('a@b.c', URL, 1),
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

  it.each(layoutCases)('%s: assunto, layout e compatibilidade', async (subject, phrase, call) => {
    const { service, enqueue } = build();
    await call(service);
    const data = enqueue.mock.calls[0][0];
    expect(data.subject).toBe(subject);
    expect(data.html).toContain('<table');
    expect(data.html).toContain('SIL');
    expect(data.html).toContain(phrase);
    expect(data.html).toContain('max-width');
    expect(data.html).toContain('width="100%"');
    expect(data.html).not.toMatch(/<svg|<style|<link|@import/i);
  });

  it.each([
    ['reset', (s: Svc) => s.sendPasswordResetEmail('a@b.c', URL)],
    ['termos', (s: Svc) => s.sendTermsUpdatedEmail('a@b.c', URL, 1)],
    ['cancelar', (s: Svc) => s.sendStatusSubscriptionConfirmedEmail('a@b.c', URL)],
  ])('%s: href e URL como texto visível', async (_n, call) => {
    const { service, enqueue } = build();
    await call(service);
    const html: string = enqueue.mock.calls[0][0].html;
    expect(html).toContain(`<a href="${URL}"`);
    expect(html).toContain(`>${URL}<`);
  });

  it('escapa dados do usuário', async () => {
    const { service, enqueue } = build();
    await service.sendStatusUpdateEmail('a@b.c', '<script>alert(1)</script>', URL);
    await service.sendNewDeviceLoginEmail('a@b.c', { userAgent: '<img src=x onerror=alert(1)>' });
    for (const [data] of enqueue.mock.calls) {
      expect(data.html).not.toContain('<script>');
      expect(data.html).not.toContain('<img src=x');
    }
    expect(enqueue.mock.calls[0][0].html).toContain('&lt;script&gt;');
    expect(enqueue.mock.calls[1][0].html).toContain('&lt;img');
  });

  it('links principais viram botão e a URL é escapada no atributo (aspas não fecham o href)', async () => {
    const { service, enqueue } = build();
    await service.sendPasswordResetEmail(
      'a@b.c',
      'https://app.exemplo/r?x="><script>1</script>&t=1',
    );
    await service.sendEmailVerificationEmail('a@b.c', URL);
    const reset: string = enqueue.mock.calls[0][0].html;
    expect(reset).not.toContain('"><script>');
    expect(reset).toContain('&quot;&gt;&lt;script&gt;');
    expect(reset).toContain('display:inline-block');
    expect(enqueue.mock.calls[1][0].html).toContain('display:inline-block');
  });

  it('quebra URLs longas (360px): estilo no corpo e nos links', async () => {
    const { service, enqueue } = build();
    await service.sendPasswordResetEmail('a@b.c', `https://app.exemplo/reset?t=${'a'.repeat(64)}`);
    const html: string = enqueue.mock.calls[0][0].html;
    expect(html).toContain('overflow-wrap:anywhere');
    expect(html).toContain('table-layout:fixed');
    expect(html).toMatch(/<a href="[^"]+" style="[^"]*word-break:break-all/);
  });

  it('sendStatusSubscriptionConfirmationEmail não aplica layout (preserva comportamento atual)', async () => {
    const { service, enqueue } = build();
    await service.sendStatusSubscriptionConfirmationEmail('a@b.c', URL);
    const html: string = enqueue.mock.calls[0][0].html;
    expect(html).not.toContain('<table');
    expect(html).toContain('Confirmar inscrição');
  });
});

describe('MailService — e-mails de cobrança (billing-emails)', () => {
  it('sendPaymentApprovedEmail: type/flow/userId/dedupeKey e conteúdo do recibo', async () => {
    const { service, enqueue } = build();
    const paymentDate = new Date('2026-06-15T10:00:00.000Z');

    await service.sendPaymentApprovedEmail({
      to: 'a@b.c',
      userId: 'user-1',
      paymentId: 'pay-1',
      amount: 49.9,
      planName: 'Pro',
      billingCycle: 'MONTHLY',
      provider: 'mercadopago',
      paymentDate,
    });

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'billing.payment-approved',
        flow: 'transactional',
        to: 'a@b.c',
        userId: 'user-1',
        dedupeKey: 'pay-1',
      }),
    );
    const html: string = enqueue.mock.calls[0][0].html;
    expect(html).toContain('Pro');
    expect(html).toMatch(/R\$\s*49,90/);
  });

  it('sendPaymentFailedEmail e sendPaymentAlertEmail: type e dedupeKey', async () => {
    const { service, enqueue } = build();

    await service.sendPaymentFailedEmail({
      to: 'a@b.c',
      providerPaymentId: '123',
      status: 'rejected',
    });
    await service.sendPaymentAlertEmail({ to: 'dono@b.c', kind: 'chargeback', reference: '123' });

    expect(enqueue.mock.calls[0][0]).toMatchObject({
      type: 'billing.payment-failed',
      dedupeKey: '123:rejected',
    });
    expect(enqueue.mock.calls[1][0]).toMatchObject({
      type: 'billing.payment-alert',
      dedupeKey: 'chargeback:123',
    });
  });

  it('sendPlanChangedEmail: dedupeKey = <paymentId>:<planId antigo>:<planId novo>', async () => {
    const { service, enqueue } = build();

    await service.sendPlanChangedEmail({
      to: 'a@b.c',
      userId: 'user-1',
      paymentId: 'pay-1',
      oldPlanId: 'plan-a',
      oldPlanName: 'Básico',
      newPlanId: 'plan-b',
      newPlanName: 'Premium',
    });

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'billing.plan-changed',
        userId: 'user-1',
        dedupeKey: 'pay-1:plan-a:plan-b',
      }),
    );
    const html: string = enqueue.mock.calls[0][0].html;
    expect(html).toContain('Básico');
    expect(html).toContain('Premium');
  });

  it('sendSubscriptionExpiringEmail: dedupeKey = data ISO de expiresAt', async () => {
    const { service, enqueue } = build();
    await service.sendSubscriptionExpiringEmail({
      to: 'a@b.c',
      userId: 'user-1',
      planName: 'Pro',
      expiresAt: new Date('2026-06-20T23:59:59.000Z'),
    });
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'billing.subscription-expiring',
        userId: 'user-1',
        dedupeKey: '2026-06-20',
      }),
    );
  });

  it('sendSubscriptionExpiredEmail: dedupeKey = data ISO de expiresAt (vencimento, não a de aviso)', async () => {
    const { service, enqueue } = build();
    await service.sendSubscriptionExpiredEmail({
      to: 'a@b.c',
      userId: 'user-1',
      planName: 'Pro',
      expiresAt: new Date('2026-06-18T00:00:00.000Z'),
    });
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'billing.subscription-expired',
        userId: 'user-1',
        dedupeKey: '2026-06-18',
      }),
    );
  });

  it('e-mails de cobrança nunca lançam quando enqueue rejeita (Redis indisponível)', async () => {
    const { service, enqueue } = build();
    enqueue.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(
      service.sendPaymentApprovedEmail({
        to: 'a@b.c',
        userId: 'user-1',
        paymentId: 'pay-1',
        amount: 10,
        planName: 'Pro',
        billingCycle: 'MONTHLY',
        provider: 'mercadopago',
        paymentDate: new Date(),
      }),
    ).resolves.toBeUndefined();
  });
});

describe('MailService — estrutura do e-mail (título, preheader, texto simples)', () => {
  const URL = 'https://app.exemplo/x?t=abc';

  it('documento completo com idioma, título e preheader escondido', async () => {
    const { service, enqueue } = build();
    await service.sendPasswordResetEmail('a@b.c', URL);
    const html: string = enqueue.mock.calls[0][0].html;
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain('<html lang="pt-BR">');
    expect(html).toContain('<title>Redefinir sua senha</title>');
    expect(html).toContain('<h1');
    expect(html).toContain('data-preheader');
    expect(html).toContain('O link expira em 30 minutos.');
  });

  it('o botão diz o que faz e o endereço por extenso aparece como alternativa', async () => {
    const { service, enqueue } = build();
    await service.sendEmailVerificationEmail('a@b.c', URL);
    const html: string = enqueue.mock.calls[0][0].html;
    expect(html).toContain('>Confirmar meu e-mail</a>');
    expect(html).not.toContain('Clique aqui');
    expect(html).toContain('Se o botão não funcionar');
  });

  it('a parte texto não leva <head>, título repetido do head nem o preheader', async () => {
    const { service, enqueue } = build();
    await service.sendPasswordResetEmail('a@b.c', URL);
    const html: string = enqueue.mock.calls[0][0].html;
    const text = textFromHtml(html);
    expect(text).not.toContain('<');
    expect(text).not.toContain('O link expira em 30 minutos.\n'); // preheader só no HTML
    expect(text).toContain('Redefinir sua senha'); // h1 do corpo
    expect(text.match(/Redefinir sua senha/g)).toHaveLength(1);
    expect(text).toContain(URL);
  });

  it('valores dos detalhes são escapados', async () => {
    const { service, enqueue } = build();
    await service.sendNewDeviceLoginEmail('a@b.c', { userAgent: '<img src=x onerror=1>' });
    const html: string = enqueue.mock.calls[0][0].html;
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x');
  });

  it('com FRONTEND_URL, o logo da SIL vem do front e o texto SIL continua ao lado', async () => {
    const { service, enqueue } = build('https://app.sil.example/');
    await service.sendPasswordResetEmail('a@b.c', 'https://app.sil.example/r?t=1');
    const html: string = enqueue.mock.calls[0][0].html;
    expect(html).toContain('src="https://app.sil.example/logos/sil/sil-avatar-v2.png"');
    expect(html).toContain('alt="SIL"');
    expect(html).toMatch(/letter-spacing:5px;">SIL<\/td>/);
  });

  it('sem FRONTEND_URL não há imagem quebrada: só o texto SIL', async () => {
    const { service, enqueue } = build();
    await service.sendPasswordResetEmail('a@b.c', 'https://app.sil.example/r?t=1');
    expect(enqueue.mock.calls[0][0].html).not.toContain('<img');
  });

  it('a cor do e-mail muda com o tom: sucesso, atenção e alerta', async () => {
    const { service, enqueue } = build();
    await service.sendPasswordResetEmail('a@b.c', 'https://x.y/z');
    await service.sendNewDeviceLoginEmail('a@b.c', { ip: '1.1.1.1' });
    await service.sendSubscriptionExpiredEmail({
      to: 'a@b.c',
      userId: 'u1',
      planName: 'Pro',
      expiresAt: new Date('2026-12-01T00:00:00Z'),
    });
    const html = enqueue.mock.calls.map((c) => c[0].html as string);
    expect(html[0]).toContain('background:#0f766e');
    expect(html[1]).toContain('background:#d97706');
    expect(html[2]).toContain('background:#dc2626');
  });

  describe('copiar o código do Telegram', () => {
    function buildTelegram(username?: string) {
      const enqueue = jest.fn().mockResolvedValue(undefined);
      const config = { get: (k: string) => (k === 'TELEGRAM_BOT_USERNAME' ? username : undefined) };
      const service = new MailService(
        { enqueue } as unknown as EmailOutboundQueueService,
        config as unknown as ConfigService,
      );
      return { service, enqueue };
    }

    it('traz o comando pronto, selecionável com um toque', async () => {
      const { service, enqueue } = buildTelegram();
      await service.sendTelegramLinkCodeEmail('a@b.c', '482913');
      const { html, text } = enqueue.mock.calls[0][0];
      expect(html).toContain('user-select:all');
      expect(html).toContain('/confirmar 482913');
      expect(text).toContain('/confirmar 482913');
      expect(html).not.toContain('t.me/');
    });

    it('com o bot configurado, o botão abre o Telegram com o código preenchido', async () => {
      const { service, enqueue } = buildTelegram('sil_bot');
      await service.sendTelegramLinkCodeEmail('a@b.c', '482913');
      expect(enqueue.mock.calls[0][0].html).toContain('href="https://t.me/sil_bot?start=482913"');
    });

    it('nome de bot inválido não vira link', async () => {
      const { service, enqueue } = buildTelegram('x"><script>');
      await service.sendTelegramLinkCodeEmail('a@b.c', '482913');
      expect(enqueue.mock.calls[0][0].html).not.toContain('t.me/');
    });
  });

  describe('botões que levam direto à página certa do app', () => {
    const exp = {
      to: 'a@b.c',
      userId: 'u1',
      planName: 'Pro',
      expiresAt: new Date('2026-12-16T12:00:00Z'),
    };
    const cases: [string, string, string, (s: MailService) => Promise<unknown>][] = [
      [
        'senha alterada',
        '/forgot-password',
        'Redefinir minha senha',
        (s) => s.sendPasswordChangedEmail('a@b.c'),
      ],
      [
        'novo login',
        '/forgot-password',
        'Trocar minha senha',
        (s) => s.sendNewDeviceLoginEmail('a@b.c', { ip: '1.1.1.1' }),
      ],
      [
        'assinatura perto de vencer',
        '/settings/billing',
        'Renovar minha assinatura',
        (s) => s.sendSubscriptionExpiringEmail(exp),
      ],
      [
        'chamado aberto',
        '/help',
        'Abrir a página de Ajuda',
        (s) => s.sendSupportTicketCreatedEmail('a@b.c', 'Erro'),
      ],
      [
        'chamado atualizado',
        '/help',
        'Ver meu chamado na Ajuda',
        (s) => s.sendSupportTicketUpdatedEmail('a@b.c', 'Erro', 'Em andamento'),
      ],
      [
        'assinatura vencida',
        '/settings/billing',
        'Renovar minha assinatura',
        (s) => s.sendSubscriptionExpiredEmail(exp),
      ],
    ];

    it.each(cases)('%s: botão aparece com FRONTEND_URL', async (_n, path, label, send) => {
      const { service, enqueue } = build('https://app.sil.example/');
      await send(service);
      const html: string = enqueue.mock.calls[0][0].html;
      expect(html).toContain(`href="https://app.sil.example${path}"`);
      expect(html).toContain(label);
    });

    it.each(cases)('%s: a parte texto mantém o destino do botão', async (_n, path, label, send) => {
      const { service, enqueue } = build('https://app.sil.example/');
      await send(service);
      expect(textFromHtml(enqueue.mock.calls[0][0].html)).toContain(
        `${label} (https://app.sil.example${path})`,
      );
    });

    it.each(cases)('%s: sem FRONTEND_URL não há link quebrado', async (_n, _p, label, send) => {
      const { service, enqueue } = build();
      await send(service);
      expect(enqueue.mock.calls[0][0].html).not.toContain(label);
    });

    it('e-mail de conta existente tem botão e o endereço por extenso', async () => {
      const { service, enqueue } = build();
      await service.sendAccountExistsEmail('a@b.c', 'https://app.sil.example/forgot-password');
      const html: string = enqueue.mock.calls[0][0].html;
      expect(html).toContain('Redefinir minha senha');
      expect(html).toContain('Se o botão não funcionar');
    });

    it('os valores da tabela de detalhes selecionam com um toque', async () => {
      const { service, enqueue } = build();
      await service.sendNewDeviceLoginEmail('a@b.c', { ip: '1.1.1.1' });
      expect(enqueue.mock.calls[0][0].html).toMatch(/user-select:all;"[^>]*>1\.1\.1\.1/);
    });
  });
});
