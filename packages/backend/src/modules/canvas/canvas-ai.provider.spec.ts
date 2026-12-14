import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CanvasAiProvider } from './canvas-ai.provider';

describe('CanvasAiProvider', () => {
  const fetchMock = jest.fn();
  let prisma: { aiUsage: { create: jest.Mock } };
  let env: Record<string, unknown>;
  let provider: CanvasAiProvider;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
    prisma = { aiUsage: { create: jest.fn().mockResolvedValue({}) } };
    env = { GEMINI_API_KEY: 'chave-de-teste' };
    const config = {
      get: (key: string, fallback?: unknown) => (key in env ? env[key] : fallback),
    } as unknown as ConfigService;
    provider = new CanvasAiProvider(config, prisma as unknown as PrismaService);
  });

  const ok = (over: Record<string, unknown> = {}) =>
    Promise.resolve({
      ok: true,
      json: () =>
        Promise.resolve({
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"layers":[]}' }] } }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 2 },
          ...over,
        }),
    });

  it('sem chave: 400 genérico e nenhuma chamada de rede', async () => {
    env.GEMINI_API_KEY = undefined;
    await expect(provider.generate('s', 'u')).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a chave vai no cabeçalho (nunca na URL) e a saída é JSON', async () => {
    fetchMock.mockReturnValue(ok());
    const res = await provider.generate('sistema', 'usuário');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain('chave-de-teste');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('chave-de-teste');
    expect(JSON.parse(init.body as string).generationConfig.responseMimeType).toBe(
      'application/json',
    );
    expect(res).toEqual({ text: '{"layers":[]}', complete: true });
  });

  it('registra o custo com o thinking somado à saída', async () => {
    fetchMock.mockReturnValue(ok());
    await provider.generate('s', 'u');
    expect(prisma.aiUsage.create).toHaveBeenCalledWith({
      data: { model: 'gemini-3.5-flash-lite', promptTokens: 10, outputTokens: 7 },
    });
  });

  it('só STOP é saída completa', async () => {
    fetchMock.mockReturnValue(
      ok({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{' }] } }] }),
    );
    expect((await provider.generate('s', 'u')).complete).toBe(false);
  });

  it.each([
    [
      'HTTP de erro',
      () => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) }),
    ],
    ['rede caiu', () => Promise.reject(new Error('segredo do provedor: chave-de-teste'))],
    [
      'resposta vazia',
      () => ok({ candidates: [{ finishReason: 'STOP', content: { parts: [] } }] }),
    ],
  ])('%s: 400 com mensagem genérica, sem vazar detalhe do provedor', async (_n, impl) => {
    fetchMock.mockImplementation(impl);
    const err = await provider.generate('s', 'u').catch((e: Error) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect((err as Error).message).toBe('Serviço de geração indisponível no momento');
  });

  it('falha ao gravar o custo não derruba a geração', async () => {
    fetchMock.mockReturnValue(ok());
    prisma.aiUsage.create.mockRejectedValue(new Error('db'));
    await expect(provider.generate('s', 'u')).resolves.toMatchObject({ complete: true });
  });
});
