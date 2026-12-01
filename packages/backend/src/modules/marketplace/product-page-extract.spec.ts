import { extractProductFacts } from './product-page-extract';

const PAGE = new URL('https://www.amazon.com.br/dp/X');
const allowed = (host: string) => /(^|\.)amazon\.com\.br$/.test(host);
const run = (html: string) => extractProductFacts(html, PAGE, allowed);

describe('extractProductFacts: entrada hostil não trava (ReDoS)', () => {
  const fast = (html: string) => {
    const started = Date.now();
    const result = run(html);
    // 2 s: backtracking catastrófico leva dezenas de segundos ou nunca termina; 200 ms falhava no runner do CI lento.
    expect(Date.now() - started).toBeLessThan(2000);
    return result;
  };

  it('tag de 1 MB de "a", fechada ou não', () => {
    expect(fast(`<meta ${'a'.repeat(900_000)}`)).toEqual({});
    expect(fast(`<meta ${'a'.repeat(900_000)}>`)).toEqual({});
  });

  it('muitas tags abertas sem fechar', () => {
    expect(fast('<meta '.repeat(150_000))).toEqual({});
    expect(fast('<meta a="'.repeat(100_000))).toEqual({});
  });

  it('atributo com nome gigante e espaços gigantes', () => {
    expect(fast(`<meta ${'a'.repeat(1900)}${' '.repeat(50)}=>`.repeat(400))).toEqual({});
    expect(fast(`<meta a${' '.repeat(900_000)}=>`)).toEqual({});
  });

  it('milhares de <script ld+json> sem fechar', () => {
    expect(fast('<script type="application/ld+json">{"a":1}'.repeat(20_000))).toEqual({});
    expect(fast(`<script ${'x'.repeat(900_000)}`)).toEqual({});
  });

  it('ainda lê og:title de uma página normal', () => {
    expect(run('<meta property="og:title" content="Fone">')).toEqual({ title: 'Fone' });
  });
});
