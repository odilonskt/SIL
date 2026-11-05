import { isBotUserAgent } from './is-bot-user-agent';

describe('isBotUserAgent', () => {
  it.each([
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'facebookexternalhit/1.1',
    'TelegramBot (like TwitterBot)',
    'curl/8.4.0',
    'python-requests/2.31.0',
    'Pingdom.com_bot_version_1.4',
  ])('reconhece %s como robô', (userAgent) => {
    expect(isBotUserAgent(userAgent)).toBe(true);
  });

  it('não marca um navegador comum como robô', () => {
    expect(
      isBotUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
      ),
    ).toBe(false);
  });

  it('userAgent ausente não é robô', () => {
    expect(isBotUserAgent(undefined)).toBe(false);
    expect(isBotUserAgent(null)).toBe(false);
  });
});
