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
});
