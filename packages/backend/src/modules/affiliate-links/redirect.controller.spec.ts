import { RedirectController } from './redirect.controller';

// O controller é um adaptador fino: só extrai parâmetros HTTP e delega pro
// service (nenhuma regra de negócio aqui — ver AffiliateLinksService).
describe('RedirectController.redirect', () => {
  describe('dado um `t` na query', () => {
    it('quando o redirect é chamado, repassa o `t` pro service e responde 302 pra URL devolvida', async () => {
      const service = {
        registerClickAndGetTarget: jest
          .fn()
          .mockResolvedValue('https://marketplace.example/produto'),
      };
      const controller = new RedirectController(service as never);
      const res = { redirect: jest.fn() };

      await controller.redirect('link-1', '1.1.1.1', 'ua', 'target-9', res as never);

      expect(service.registerClickAndGetTarget).toHaveBeenCalledWith(
        'link-1',
        '1.1.1.1',
        'ua',
        'target-9',
      );
      expect(res.redirect).toHaveBeenCalledWith(302, 'https://marketplace.example/produto');
    });
  });

  // Critério: "t inválido/ausente nunca derruba o redirect (nunca 4xx por causa de t)".
  describe('dado nenhum `t` na query', () => {
    it('quando o redirect é chamado, ainda responde 302 normalmente', async () => {
      const service = {
        registerClickAndGetTarget: jest
          .fn()
          .mockResolvedValue('https://marketplace.example/produto'),
      };
      const controller = new RedirectController(service as never);
      const res = { redirect: jest.fn() };

      await controller.redirect('link-1', '1.1.1.1', 'ua', undefined, res as never);

      expect(service.registerClickAndGetTarget).toHaveBeenCalledWith(
        'link-1',
        '1.1.1.1',
        'ua',
        undefined,
      );
      expect(res.redirect).toHaveBeenCalledWith(302, 'https://marketplace.example/produto');
    });
  });
});
