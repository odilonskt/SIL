import { signUpload } from './signed-url.util';
import { signExport, verifyExportLink } from './canvas-export-link.util';

const SECRET = 'segredo-de-teste-com-32-caracteres-no-minimo';
const ID = '00000000-0000-4000-8000-000000000030';
const NOW = 1_800_000_000;

describe('link assinado da exportação', () => {
  it('aceita assinatura válida e devolve os segundos restantes', () => {
    const exp = NOW + 300;
    expect(verifyExportLink(SECRET, ID, String(exp), signExport(SECRET, ID, exp), NOW)).toBe(300);
  });

  it('recusa vencido, adulterado, de outro id, de outro segredo e formato inválido', () => {
    const exp = NOW + 300;
    const sig = signExport(SECRET, ID, exp);
    expect(
      verifyExportLink(SECRET, ID, String(NOW - 1), signExport(SECRET, ID, NOW - 1), NOW),
    ).toBeNull();
    expect(verifyExportLink(SECRET, ID, String(exp + 1), sig, NOW)).toBeNull();
    expect(
      verifyExportLink(SECRET, '00000000-0000-4000-8000-000000000031', String(exp), sig, NOW),
    ).toBeNull();
    expect(
      verifyExportLink('outro-segredo-com-32-caracteres-no-minimo', ID, String(exp), sig, NOW),
    ).toBeNull();
    expect(verifyExportLink(SECRET, 'nao-e-uuid', String(exp), sig, NOW)).toBeNull();
    expect(verifyExportLink(SECRET, ID, String(exp), 'zz', NOW)).toBeNull();
    expect(verifyExportLink(SECRET, ID, undefined, sig, NOW)).toBeNull();
  });

  it('validade maior que o TTL (link forjado com data distante) é recusada', () => {
    const exp = NOW + 3600;
    expect(verifyExportLink(SECRET, ID, String(exp), signExport(SECRET, ID, exp), NOW)).toBeNull();
  });

  it('a assinatura de um link de UPLOAD (mesmo segredo e id) não vale como link de exportação', () => {
    const exp = NOW + 300;
    expect(verifyExportLink(SECRET, ID, String(exp), signUpload(SECRET, ID, exp), NOW)).toBeNull();
  });
});
