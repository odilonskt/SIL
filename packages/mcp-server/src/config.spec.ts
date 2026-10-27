import { loadConfig } from './config';

describe('loadConfig', () => {
  it('lê URL e chave, removendo barra final', () => {
    expect(loadConfig({ PROMO_API_URL: 'http://localhost:3001/', PROMO_API_KEY: 'k' })).toEqual({
      apiUrl: 'http://localhost:3001',
      apiKey: 'k',
    });
  });

  it('rejeita env ausente ou URL não http(s), sem ecoar valores', () => {
    expect(() => loadConfig({})).toThrow(/PROMO_API_URL/);
    expect(() => loadConfig({ PROMO_API_URL: 'ftp://x.com', PROMO_API_KEY: 'segredo-123' })).toThrow(
      /PROMO_API_URL/,
    );
    try {
      loadConfig({ PROMO_API_URL: 'ftp://x.com', PROMO_API_KEY: 'segredo-123' });
    } catch (error) {
      expect((error as Error).message).not.toContain('segredo-123');
    }
  });
});
