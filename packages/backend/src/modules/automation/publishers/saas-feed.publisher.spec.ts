import { SaasFeedPublisher } from './saas-feed.publisher';

// O feed do próprio SaaS é gravado no banco pelo dispatch: o publisher não fala com rede (#58).
describe('SaasFeedPublisher', () => {
  it('devolve sucesso sem chamar nenhuma API externa', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');

    await expect(new SaasFeedPublisher().publish()).resolves.toEqual({ success: true });
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy.mockRestore();
  });
});
