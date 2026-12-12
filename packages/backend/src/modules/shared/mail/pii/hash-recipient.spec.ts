import { createHash } from 'crypto';
import { configureLogPiiKey, hashRecipient } from './hash-recipient';

describe('hashRecipient', () => {
  afterEach(() => configureLogPiiKey(undefined));

  it('WHEN a chave muda THEN o valor muda, e a mesma chave repete o valor', () => {
    configureLogPiiKey('a'.repeat(32));
    const first = hashRecipient('usuario@exemplo.com');
    configureLogPiiKey('b'.repeat(32));
    const second = hashRecipient('usuario@exemplo.com');
    configureLogPiiKey('a'.repeat(32));

    expect(second).not.toBe(first);
    expect(hashRecipient('usuario@exemplo.com')).toBe(first);
  });

  it('THEN não é o SHA-256 simples (reversível por dicionário) do e-mail', () => {
    configureLogPiiKey('a'.repeat(32));
    const plain = createHash('sha256').update('usuario@exemplo.com').digest('hex').slice(0, 12);

    expect(hashRecipient('usuario@exemplo.com')).not.toBe(plain);
  });

  it('WHEN o mesmo e-mail varia em caixa/espaços THEN produz sempre o mesmo hash', () => {
    configureLogPiiKey('a'.repeat(32));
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
