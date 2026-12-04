import {
  DEFAULT_CONTENT_POLICY as policy,
  contentFingerprint,
  decideContent,
} from './content-policy';

const now = new Date('2026-11-27T15:00:00Z');
const minutesAgo = (m: number) => now.getTime() - m * 60_000;

describe('contentFingerprint', () => {
  it('ignora caixa e espaços; é hash (não contém o texto)', () => {
    const a = contentFingerprint('  Oferta   BOA\n https://x.com/a ');
    expect(a).toBe(contentFingerprint('oferta boa https://x.com/a'));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it('um link diferente é outra mensagem', () => {
    expect(contentFingerprint('oferta https://x.com/a')).not.toBe(
      contentFingerprint('oferta https://x.com/b'),
    );
  });
});

describe('decideContent', () => {
  const facts = (sentToThisGroup: boolean, ...ago: number[]) => ({
    sentToThisGroup,
    otherGroupSendTimes: ago.map(minutesAgo),
  });

  it('mesmo grupo duas vezes: bloqueia', () => {
    expect(decideContent(facts(true), policy, now)).toEqual({
      allowed: false,
      reason: 'DUPLICATE_GROUP',
    });
  });

  it('outro grupo com 2 envios na janela: libera', () => {
    expect(decideContent(facts(false, 10, 20), policy, now)).toEqual({ allowed: true });
  });

  it('4º grupo: bloqueia e espera o mais antigo sair da janela', () => {
    expect(decideContent(facts(false, 50, 20, 10), policy, now)).toEqual({
      allowed: false,
      reason: 'SPREAD_LIMIT',
      waitMs: 10 * 60_000,
    });
  });

  it('envio fora da janela não conta', () => {
    expect(decideContent(facts(false, 61, 20, 10), policy, now)).toEqual({ allowed: true });
  });
});
