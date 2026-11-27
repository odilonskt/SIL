import { isAllowedByRobots } from './robots';

const UA = 'SILBot/1.0';

describe('isAllowedByRobots (RFC 9309)', () => {
  it('sem regras ou arquivo vazio permite tudo', () => {
    expect(isAllowedByRobots('', '/ofertas', UA)).toBe(true);
    expect(isAllowedByRobots('User-agent: *\nDisallow:', '/ofertas', UA)).toBe(true);
  });

  it('Disallow por prefixo no grupo *', () => {
    const txt = 'User-agent: *\nDisallow: /privado';
    expect(isAllowedByRobots(txt, '/privado/x', UA)).toBe(false);
    expect(isAllowedByRobots(txt, '/ofertas', UA)).toBe(true);
  });

  it('Disallow: / bloqueia o site todo', () => {
    expect(isAllowedByRobots('User-agent: *\nDisallow: /', '/qualquer', UA)).toBe(false);
  });

  it('a regra mais longa vence, e o empate favorece Allow', () => {
    const txt = 'User-agent: *\nDisallow: /ofertas\nAllow: /ofertas/publico';
    expect(isAllowedByRobots(txt, '/ofertas/publico/1', UA)).toBe(true);
    expect(isAllowedByRobots(txt, '/ofertas/outro', UA)).toBe(false);
    expect(isAllowedByRobots('User-agent: *\nDisallow: /a\nAllow: /a', '/a', UA)).toBe(true);
  });

  it('grupo específico do nosso agente vale no lugar do *', () => {
    const txt = 'User-agent: *\nDisallow: /\n\nUser-agent: silbot\nAllow: /';
    expect(isAllowedByRobots(txt, '/ofertas', UA)).toBe(true);
    expect(isAllowedByRobots(txt, '/ofertas', 'OutroBot/1')).toBe(false);
  });

  it('o grupo específico que proíbe bloqueia mesmo com * liberando', () => {
    const txt = 'User-agent: *\nAllow: /\n\nUser-agent: SILBot\nDisallow: /';
    expect(isAllowedByRobots(txt, '/ofertas', UA)).toBe(false);
  });

  it('vários User-agent seguidos compartilham as regras', () => {
    const txt = 'User-agent: googlebot\nUser-agent: silbot\nDisallow: /x';
    expect(isAllowedByRobots(txt, '/x', UA)).toBe(false);
  });

  it('curingas * e $', () => {
    const txt = 'User-agent: *\nDisallow: /*.pdf$\nDisallow: /busca?*sort=';
    expect(isAllowedByRobots(txt, '/a/b.pdf', UA)).toBe(false);
    expect(isAllowedByRobots(txt, '/a/b.pdf.html', UA)).toBe(true);
    expect(isAllowedByRobots(txt, '/busca?q=1&sort=preco', UA)).toBe(false);
  });

  it('ignora comentários e linhas inválidas, e não quebra com regex do site', () => {
    const txt =
      '# comentário\nlixo sem dois pontos\nUser-agent: * # todos\nDisallow: /(a+)+$ # armadilha';
    expect(isAllowedByRobots(txt, '/ofertas', UA)).toBe(true);
    expect(isAllowedByRobots(txt, '/(a+)+', UA)).toBe(false);
  });

  describe('entrada hostil (ReDoS)', () => {
    const hostile = `/?${'&a'.repeat(995)}`; // ~2000 caracteres, cheio de & e ?

    it('regra com muitos * contra caminho longo resolve rápido (< 200 ms)', () => {
      const txt = 'User-agent: *\nDisallow: /*?*&*&*&*zzz';
      const started = Date.now();
      expect(isAllowedByRobots(txt, hostile, UA)).toBe(true);
      expect(Date.now() - started).toBeLessThan(200);
    });

    it('regra com mais de 5 * é ignorada (não casa), sem custo', () => {
      const txt = `User-agent: *\nDisallow: /${'*&'.repeat(30)}a`;
      const started = Date.now();
      expect(isAllowedByRobots(txt, `/${'&a'.repeat(900)}`, UA)).toBe(true);
      expect(Date.now() - started).toBeLessThan(200);
    });

    it('caminho acima de 2048 caracteres não é lido (conservador: não permite)', () => {
      const txt = 'User-agent: *\nDisallow: /x';
      expect(isAllowedByRobots(txt, `/${'a'.repeat(2048)}`, UA)).toBe(false);
    });

    it('casamento sem regex: * no meio, $ no fim e literais com metacaracteres', () => {
      const txt = 'User-agent: *\nDisallow: /a*b*c$\nDisallow: /q.p+(x)';
      expect(isAllowedByRobots(txt, '/a-1-b-2-c', UA)).toBe(false);
      expect(isAllowedByRobots(txt, '/a-1-b-2-c-d', UA)).toBe(true);
      expect(isAllowedByRobots(txt, '/q.p+(x)/y', UA)).toBe(false);
      expect(isAllowedByRobots(txt, '/qXp+(x)', UA)).toBe(true);
    });
  });
});
