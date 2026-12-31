import { HttpException } from '@nestjs/common';
import { AwinLinkBuilderService } from './awin-link-builder.service';

const credential = JSON.stringify({ apiToken: 'tok-1', publisherId: '123', advertiserId: '456' });

describe('AwinLinkBuilderService.generateLink', () => {
  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  it('429 da Awin (20 chamadas/min por usuário) vira 429 com mensagem clara', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 429 }));
    const error = await new AwinLinkBuilderService()
      .generateLink('https://loja.com.br/p/1', credential)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect((error as HttpException).message).toMatch(/20 chamadas por minuto/);
  });

  it('sucesso devolve o link gerado', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ url: 'https://awin1.com/x' }), { status: 200 }),
    );
    await expect(
      new AwinLinkBuilderService().generateLink('https://loja.com.br/p/1', credential),
    ).resolves.toEqual({ generatedUrl: 'https://awin1.com/x' });
  });

  it('oferta importada: o anunciante dela substitui o da credencial', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ url: 'https://awin1.com/x' }), { status: 200 }),
    );
    await new AwinLinkBuilderService().generateLink(
      'https://loja.com.br/p/1',
      credential,
      undefined,
      '789',
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).advertiserId).toBe(789);
  });
});
