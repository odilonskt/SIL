import { WhatsAppAssistedPublisher } from './whatsapp-assisted.publisher';

describe('WhatsAppAssistedPublisher (#176)', () => {
  const realFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    // Mock que falha se for chamado: o publisher assistido não fala com nenhuma API.
    fetchMock = jest.fn(() => {
      throw new Error('fetch não deve ser chamado pelo envio assistido');
    });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = realFetch;
  });

  it('devolve success e assisted sem chamar o fetch', async () => {
    const publisher = new WhatsAppAssistedPublisher();

    await expect(publisher.publish('{}', { message: 'oferta' })).resolves.toEqual({
      success: true,
      assisted: true,
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('não depende da credencial nem da imagem (credencial vazia, ilegível ou ausente)', async () => {
    const publisher = new WhatsAppAssistedPublisher();

    for (const credential of ['{}', '', 'não é json']) {
      await expect(
        publisher.publish(credential, { message: 'oferta', imageUrl: 'https://img.test/a.png' }),
      ).resolves.toEqual({ success: true, assisted: true });
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
