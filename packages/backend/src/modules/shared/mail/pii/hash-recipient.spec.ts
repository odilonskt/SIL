import { createHash, createHmac } from 'crypto';
import { hashRecipient, setRecipientHashKey } from './hash-recipient';
import { MailModule } from '../mail.module';

const KEY_A = 'synthetic-hmac-key-a-0123456789abcdef';
const KEY_B = 'synthetic-hmac-key-b-0123456789abcdef';

describe('hashRecipient com chave (HMAC-SHA-256)', () => {
  it('mesmo e-mail e mesma chave dão o mesmo hash; e-mails diferentes dão hashes diferentes', () => {
    setRecipientHashKey(KEY_A);

    expect(hashRecipient('Ana@Exemplo.com ')).toBe(hashRecipient('ana@exemplo.com'));
    expect(hashRecipient('ana@exemplo.com')).not.toBe(hashRecipient('bia@exemplo.com'));
  });

  it('é HMAC-SHA-256 truncado, não o SHA-256 simples que o alerta #13 apontou', () => {
    setRecipientHashKey(KEY_A);
    const email = 'ana@exemplo.com';

    expect(hashRecipient(email)).toBe(
      createHmac('sha256', KEY_A).update(email).digest('hex').slice(0, 12),
    );
    expect(hashRecipient(email)).not.toBe(
      createHash('sha256').update(email).digest('hex').slice(0, 12),
    );
  });

  it('mudar a chave muda o hash', () => {
    setRecipientHashKey(KEY_A);
    const withA = hashRecipient('ana@exemplo.com');
    setRecipientHashKey(KEY_B);

    expect(hashRecipient('ana@exemplo.com')).not.toBe(withA);
  });

  it('MailModule aplica LOG_PII_HMAC_KEY do ambiente no boot', () => {
    setRecipientHashKey(KEY_A);
    const config = { get: (k: string) => (k === 'LOG_PII_HMAC_KEY' ? KEY_B : undefined) };
    new MailModule(config as never).onModuleInit();

    expect(hashRecipient('ana@exemplo.com')).toBe(
      createHmac('sha256', KEY_B).update('ana@exemplo.com').digest('hex').slice(0, 12),
    );
  });
});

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
