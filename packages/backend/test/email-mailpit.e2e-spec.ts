import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { SmtpEmailProvider } from '../src/modules/shared/mail/providers/smtp-email.provider';

// Só roda com um Mailpit de pé (job "E-mail (Mailpit)" do backend.yml, ou `docker compose up mailpit` + MAILPIT_URL).
// Sem MAILPIT_URL o describe é pulado, então o job de e2e geral não depende dele.
const MAILPIT_URL = process.env.MAILPIT_URL;
const maybeDescribe = MAILPIT_URL ? describe : describe.skip;

interface MailpitSummary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

async function waitForMessage(subject: string): Promise<MailpitSummary> {
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
    const body = (await res.json()) as { messages: MailpitSummary[] };
    const found = body.messages.find((m) => m.Subject === subject);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`e-mail "${subject}" não chegou ao Mailpit em 10 s`);
}

maybeDescribe('SmtpEmailProvider -> Mailpit (e2e)', () => {
  const provider = new SmtpEmailProvider({
    get: (key: string) =>
      ({
        SMTP_HOST: process.env.SMTP_HOST ?? 'localhost',
        SMTP_PORT: Number(process.env.SMTP_PORT ?? 1025),
        MAIL_FROM: 'SIL <no-reply@sil.test>',
        MAIL_FROM_MARKETING: 'Ofertas <ofertas@news.sil.test>',
      })[key],
  } as unknown as ConfigService);

  beforeAll(() => provider.onModuleInit());

  it('entrega o e-mail transacional com texto simples e sem cabeçalho de descadastro', async () => {
    const subject = `e2e ${randomUUID()}`;
    await provider.send({
      to: 'destino@sil.test',
      subject,
      html: '<p>Olá, <strong>mundo</strong></p>',
      text: 'Olá, mundo',
      flow: 'transactional',
    });

    const summary = await waitForMessage(subject);
    expect(summary.To.map((t) => t.Address)).toEqual(['destino@sil.test']);

    const full = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${summary.ID}`)).json()) as {
      Text: string;
      HTML: string;
      From: { Address: string };
    };
    expect(full.From.Address).toBe('no-reply@sil.test');
    expect(full.Text).toContain('Olá, mundo');
    expect(full.HTML).toContain('<strong>mundo</strong>');
  });

  it('repassa o cabeçalho List-Unsubscribe quando a mensagem de marketing o traz', async () => {
    const subject = `e2e ${randomUUID()}`;
    await provider.send({
      to: 'destino@sil.test',
      subject,
      html: '<p>Oferta</p>',
      text: 'Oferta',
      flow: 'marketing',
      headers: { 'List-Unsubscribe': '<https://sil.test/u/abc>' },
    });

    const summary = await waitForMessage(subject);
    const headers = (await (
      await fetch(`${MAILPIT_URL}/api/v1/message/${summary.ID}/headers`)
    ).json()) as Record<string, string[]>;
    expect(headers['List-Unsubscribe']).toEqual(['<https://sil.test/u/abc>']);
    const full = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${summary.ID}`)).json()) as {
      From: { Address: string };
    };
    expect(full.From.Address).toBe('ofertas@news.sil.test');
  });
});
