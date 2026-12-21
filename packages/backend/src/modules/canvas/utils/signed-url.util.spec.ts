import { signUpload, verifyUploadLink } from './signed-url.util';

const SECRET = 's'.repeat(32);
const ID = '00000000-0000-4000-8000-000000000001';
const NOW = 1_800_000_000;

describe('URL assinada do upload', () => {
  const exp = NOW + 300;
  const sig = signUpload(SECRET, ID, exp);

  it('válida devolve segundos restantes', () =>
    expect(verifyUploadLink(SECRET, ID, String(exp), sig, NOW)).toBe(300));

  it.each([
    ['vencida', ID, String(NOW - 1), signUpload(SECRET, ID, NOW - 1)],
    ['expires adulterado', ID, String(exp + 1), sig],
    ['id adulterado', '00000000-0000-4000-8000-000000000002', String(exp), sig],
    ['assinatura adulterada', ID, String(exp), sig.replace(/.$/, sig.endsWith('0') ? '1' : '0')],
    ['validade além de 10 min', ID, String(NOW + 9999), signUpload(SECRET, ID, NOW + 9999)],
    ['assinatura malformada', ID, String(exp), 'xyz'],
    ['id não UUID', '../etc', String(exp), sig],
  ])('%s: null', (_n, id, e, s) => expect(verifyUploadLink(SECRET, id, e, s, NOW)).toBeNull());

  it('sem parâmetros: null', () =>
    expect(verifyUploadLink(SECRET, ID, undefined, undefined, NOW)).toBeNull());
});
