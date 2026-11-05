import { hashRecipient } from './hash-recipient';

describe('hashRecipient', () => {
  it('WHEN o mesmo e-mail varia em caixa/espaços THEN produz sempre o mesmo hash', () => {
    const a = hashRecipient('Usuario@Exemplo.com');
    const b = hashRecipient('  usuario@exemplo.com  ');
    const c = hashRecipient('usuario@exemplo.com');

    expect(a).toBe(b);
    expect(b).toBe(c);
  });

  it('WHEN e-mails diferentes THEN produz hashes diferentes', () => {
    expect(hashRecipient('a@exemplo.com')).not.toBe(hashRecipient('b@exemplo.com'));
  });

  it('THEN a saída nunca contém "@" nem o endereço literal', () => {
    const hash = hashRecipient('usuario@exemplo.com');

    expect(hash).not.toContain('@');
    expect(hash).not.toContain('usuario');
    expect(hash).not.toContain('exemplo.com');
  });

  it('THEN a saída é um hex curto (12 chars) e determinístico entre chamadas', () => {
    const hash = hashRecipient('usuario@exemplo.com');

    expect(hash).toMatch(/^[0-9a-f]{12}$/);
    expect(hashRecipient('usuario@exemplo.com')).toBe(hash);
  });
});
