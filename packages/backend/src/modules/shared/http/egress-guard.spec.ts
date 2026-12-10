import {
  assertSafeEgressUrl,
  EgressBlockedError,
  egressDns,
  isBlockedAddress,
  isDiscordWebhookUrl,
} from './egress-guard';

describe('egress-guard (#28)', () => {
  let lookupSpy: jest.SpyInstance;

  beforeEach(() => {
    lookupSpy = jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '93.184.216.34' }]);
  });

  afterEach(() => lookupSpy.mockRestore());

  it.each([
    ['http', 'http://example.com/a'],
    ['outro esquema', 'file:///etc/passwd'],
    ['texto', 'não é url'],
    ['credencial embutida', 'https://user:pass@example.com/a'],
  ])('recusa %s', async (_caso, url) => {
    await expect(assertSafeEgressUrl(url)).rejects.toBeInstanceOf(EgressBlockedError);
  });

  it.each([
    'https://127.0.0.1/',
    'https://2130706433/', // 127.0.0.1 em decimal: o parser de URL normaliza
    'https://169.254.169.254/latest/meta-data/',
    'https://10.0.0.5/',
    'https://192.168.1.1/',
    'https://[::1]/',
    'https://[::ffff:127.0.0.1]/',
    'https://[fd00::1]/',
  ])('recusa IP interno %s sem consultar DNS', async (url) => {
    await expect(assertSafeEgressUrl(url)).rejects.toBeInstanceOf(EgressBlockedError);
    expect(lookupSpy).not.toHaveBeenCalled();
  });

  it('recusa host cujo DNS devolve algum endereço interno, mesmo misturado com um público', async () => {
    lookupSpy.mockResolvedValue([{ address: '93.184.216.34' }, { address: '169.254.169.254' }]);
    await expect(assertSafeEgressUrl('https://evil.example/a')).rejects.toBeInstanceOf(
      EgressBlockedError,
    );
  });

  it('recusa host que não resolve', async () => {
    lookupSpy.mockRejectedValue(new Error('ENOTFOUND'));
    await expect(assertSafeEgressUrl('https://nada.example/')).rejects.toBeInstanceOf(
      EgressBlockedError,
    );
  });

  it('aceita host público', async () => {
    await expect(assertSafeEgressUrl('https://example.com/a.png')).resolves.toBeInstanceOf(URL);
  });

  describe('com lista de hosts do canal', () => {
    const discord = { allowedHosts: ['discord.com', 'discordapp.com'] };

    it('aceita o host oficial sem consultar DNS', async () => {
      await expect(
        assertSafeEgressUrl('https://discord.com/api/webhooks/1/x', discord),
      ).resolves.toBeInstanceOf(URL);
      expect(lookupSpy).not.toHaveBeenCalled();
    });

    it.each([
      'https://discord.com.evil.example/api/webhooks/1/x',
      'https://evil.example/discord.com',
      'https://discord.com:8443/api/webhooks/1/x',
      'https://discord.com@127.0.0.1/api/webhooks/1/x',
    ])('recusa %s', async (url) => {
      await expect(assertSafeEgressUrl(url, discord)).rejects.toBeInstanceOf(EgressBlockedError);
    });
  });

  it('isBlockedAddress: público passa, faixas internas não', () => {
    expect(isBlockedAddress('8.8.8.8')).toBe(false);
    expect(isBlockedAddress('2606:4700:4700::1111')).toBe(false);
    // 6to4 (2002::/16) e Teredo (2001::/32) embutem IPv4 arbitrário (inclusive interno).
    for (const ip of [
      '2002:7f00:1::1',
      '2002:a9fe:a9fe::1',
      '2001:0:4136:e378:8000:63bf:3fff:fdd2',
    ]) {
      expect(isBlockedAddress(ip)).toBe(true);
    }
    for (const ip of ['0.0.0.0', '100.64.0.1', '172.31.255.255', '224.0.0.1', 'fe80::1', '::']) {
      expect(isBlockedAddress(ip)).toBe(true);
    }
  });
});

describe('isDiscordWebhookUrl', () => {
  it.each([
    'https://discord.com/api/webhooks/1/x',
    'https://discordapp.com/api/webhooks/1/x',
    'https://DISCORD.com/api/webhooks/1/x',
  ])('aceita %s', (url) => expect(isDiscordWebhookUrl(url)).toBe(true));

  it.each([
    'http://discord.com/api/webhooks/1/x',
    'https://discord.com/outra-rota',
    'https://discord.com.evil.example/api/webhooks/1/x',
    'https://discord.com:444/api/webhooks/1/x',
    'https://a:b@discord.com/api/webhooks/1/x',
    'http://localhost:9000/hook',
    'https://169.254.169.254/api/webhooks/1/x',
    '',
    42,
  ])('recusa %s', (url) => expect(isDiscordWebhookUrl(url)).toBe(false));
});
