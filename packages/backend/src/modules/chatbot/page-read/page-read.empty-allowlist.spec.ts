import { CHATBOT_PAGE_READ_HOSTS } from './page-read-hosts';
import { PageReadService } from './page-read.service';

/** A allowlist REAL do chat (sem mock): vazia recusa tudo, mesmo com flag ligada, aceite dado e loja conhecida. */
describe('PageReadService com a allowlist real (BR-CHAT-012)', () => {
  it('a constante está vazia: o dono ainda não escolheu as lojas da primeira leitura', () => {
    expect(CHATBOT_PAGE_READ_HOSTS).toEqual([]);
  });

  it.each([
    'https://www.amazon.com.br/dp/B0X',
    'https://www.mercadolivre.com.br/MLB-1',
    'https://www.shopee.com.br/produto',
  ])('%s: HOST_NOT_ALLOWED, sem aceite consultado nem scanner chamado', async (url) => {
    const scan = jest.fn();
    const hasAccepted = jest.fn(async () => true);
    const service = new PageReadService({ get: () => true } as never, { hasAccepted } as never, {
      scan,
    });
    expect(await service.read('user-1', url)).toEqual({ ok: false, code: 'HOST_NOT_ALLOWED' });
    expect(hasAccepted).not.toHaveBeenCalled();
    expect(scan).not.toHaveBeenCalled();
  });
});
