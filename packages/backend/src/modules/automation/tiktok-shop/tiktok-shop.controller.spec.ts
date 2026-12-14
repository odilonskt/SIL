import { BadRequestException } from '@nestjs/common';
import { TikTokShopController } from './tiktok-shop.controller';

describe('TikTokShopController.callback (#925)', () => {
  const service = { handleCallback: jest.fn() };
  const controller = new TikTokShopController(service as never);
  const res = { redirect: jest.fn() };

  it.each([
    [undefined, undefined],
    ['code', undefined],
    [undefined, 'state'],
  ])('sem code/state (%s, %s) devolve 400 e não chega ao service', async (code, state) => {
    await expect(
      controller.callback(code as never, state as never, res as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(service.handleCallback).not.toHaveBeenCalled();
  });

  it('com code e state redireciona', async () => {
    service.handleCallback.mockResolvedValue({ frontendRedirect: '/ok' });
    await controller.callback('c', 's', res as never);
    expect(res.redirect).toHaveBeenCalledWith('/ok');
  });
});
