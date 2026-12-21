import { BadRequestException } from '@nestjs/common';
import { expandShortLink } from './expand-short-link';
import { egressTransport } from './safe-fetch';

const redirect = (location: string | null, status = 302) =>
  new Response(null, { status, headers: location ? { location } : {} });

describe('expandShortLink', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    jest.spyOn(egressTransport, 'fetch').mockImplementation(fetchMock as never);
  });
  afterEach(() => jest.restoreAllMocks());

  it('devolve igual uma URL que não é encurtador, sem rede', async () => {
    const url = new URL('https://www.amazon.com.br/dp/B0X');
    await expect(expandShortLink(url)).resolves.toBe(url);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('segue o encurtador e devolve o destino sem acessá-lo', async () => {
    fetchMock.mockResolvedValueOnce(redirect('https://www.amazon.com.br/dp/B0X?tag=outro-20'));
    const out = await expandShortLink(new URL('https://amzn.to/abc'));
    expect(out.hostname).toBe('www.amazon.com.br');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0].hostname).toBe('amzn.to');
  });

  it('sobe destino http:// para https://', async () => {
    fetchMock.mockResolvedValueOnce(redirect('http://www.amazon.com.br/dp/B0X'));
    const out = await expandShortLink(new URL('https://amzn.to/abc'));
    expect(out.toString()).toBe('https://www.amazon.com.br/dp/B0X');
  });

  it('segue encurtador para encurtador', async () => {
    fetchMock
      .mockResolvedValueOnce(redirect('https://a.co/x'))
      .mockResolvedValueOnce(redirect('https://www.amazon.com.br/dp/B0X'));
    await expect(expandShortLink(new URL('https://amzn.to/abc'))).resolves.toHaveProperty(
      'hostname',
      'www.amazon.com.br',
    );
  });

  it.each([
    ['sem Location', redirect(null)],
    ['resposta 200', new Response('ok', { status: 200 })],
    ['destino ftp', redirect('ftp://www.amazon.com.br/dp/B0X')],
    ['destino com credencial', redirect('https://u:p@www.amazon.com.br/x')],
    ['destino com porta', redirect('https://www.amazon.com.br:8443/x')],
  ])('recusa: %s', async (_n, res) => {
    fetchMock.mockResolvedValueOnce(res);
    await expect(expandShortLink(new URL('https://amzn.to/abc'))).rejects.toThrow(
      BadRequestException,
    );
  });

  it('recusa laço de encurtadores (limite de saltos)', async () => {
    fetchMock.mockImplementation(async () => redirect('https://amzn.to/loop'));
    await expect(expandShortLink(new URL('https://amzn.to/abc'))).rejects.toThrow(
      BadRequestException,
    );
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it('recusa quando a rede falha', async () => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    await expect(expandShortLink(new URL('https://shope.ee/abc'))).rejects.toThrow(
      BadRequestException,
    );
  });
});
