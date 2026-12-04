import { TikTokShopPublisher } from './tiktok-shop.publisher';

// TikTok Shop não publica mensagem em campanha: falha clara, sem rede e sem lançar (#58).
describe('TikTokShopPublisher', () => {
  it('devolve success:false com mensagem clara e sem chamar a rede', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');

    const result = await new TikTokShopPublisher().publish();

    expect(result.success).toBe(false);
    expect(result.errorMessage).toContain('TikTok Shop não publica mensagens em campanhas');
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy.mockRestore();
  });

  it('não marca a falha como transitória: o job não retenta algo que nunca vai funcionar', async () => {
    const result = await new TikTokShopPublisher().publish();

    expect(result.retryable).toBeFalsy();
  });
});
