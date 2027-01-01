import { ConfigError, loadConfig } from './config';

const KEY = 'ak_live_super_secret_value_123';

describe('loadConfig', () => {
  it('reads key and url and strips trailing slashes', () => {
    expect(loadConfig({ AFFILIATE_API_KEY: KEY, AFFILIATE_API_URL: 'http://127.0.0.1:3001/api/v1/' })).toEqual({
      apiKey: KEY,
      apiUrl: 'http://127.0.0.1:3001/api/v1',
    });
  });

  it('fails naming the missing key variable', () => {
    expect(() => loadConfig({ AFFILIATE_API_URL: 'https://api.example.com/api/v1' })).toThrow(/AFFILIATE_API_KEY/);
  });

  it('fails on an empty key', () => {
    expect(() => loadConfig({ AFFILIATE_API_KEY: '   ', AFFILIATE_API_URL: 'https://api.example.com/api/v1' })).toThrow(
      ConfigError,
    );
  });

  it.each(['not a url', 'ftp://api.example.com', ''])('fails on invalid url %p', (url) => {
    expect(() => loadConfig({ AFFILIATE_API_KEY: KEY, AFFILIATE_API_URL: url })).toThrow(/AFFILIATE_API_URL/);
  });

  it.each(['http://api.example.com/api/v1', 'http://10.0.0.5:3001/api/v1'])(
    'refuses plain http outside the loopback: %p',
    (url) => {
      expect(() => loadConfig({ AFFILIATE_API_KEY: KEY, AFFILIATE_API_URL: url })).toThrow(/https/);
    },
  );

  it.each(['http://127.0.0.1:3001/api/v1', 'http://localhost:3001/api/v1', 'http://[::1]:3001/api/v1'])(
    'accepts plain http on the loopback: %p',
    (url) => {
      expect(loadConfig({ AFFILIATE_API_KEY: KEY, AFFILIATE_API_URL: url }).apiUrl).toBe(url);
    },
  );

  it('never includes the key value in the error message', () => {
    try {
      loadConfig({ AFFILIATE_API_KEY: KEY, AFFILIATE_API_URL: 'nope' });
      throw new Error('expected loadConfig to throw');
    } catch (error) {
      expect((error as Error).message).not.toContain(KEY);
    }
  });
});
