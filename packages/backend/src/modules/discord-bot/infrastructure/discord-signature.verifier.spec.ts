import nacl from 'tweetnacl';
import { DiscordSignatureVerifier } from './discord-signature.verifier';

describe('DiscordSignatureVerifier', () => {
  const keyPair = nacl.sign.keyPair();
  const publicKeyHex = Buffer.from(keyPair.publicKey).toString('hex');

  function sign(timestamp: string, rawBody: Buffer): string {
    const message = Buffer.concat([Buffer.from(timestamp, 'utf8'), rawBody]);
    const signature = nacl.sign.detached(message, keyPair.secretKey);
    return Buffer.from(signature).toString('hex');
  }

  const now = (offsetSeconds = 0) => String(Math.floor(Date.now() / 1000) + offsetSeconds);

  function makeVerifier(publicKey: string | undefined) {
    const config = { get: jest.fn().mockReturnValue(publicKey) };
    return new DiscordSignatureVerifier(config as never);
  }

  it('aceita uma assinatura válida sobre timestamp + corpo bruto', () => {
    const verifier = makeVerifier(publicKeyHex);
    const rawBody = Buffer.from(JSON.stringify({ type: 1 }));
    const timestamp = now();
    const signature = sign(timestamp, rawBody);

    expect(verifier.verify(signature, timestamp, rawBody)).toBe(true);
  });

  it('rejeita quando o corpo foi alterado depois de assinado', () => {
    const verifier = makeVerifier(publicKeyHex);
    const timestamp = now();
    const signature = sign(timestamp, Buffer.from(JSON.stringify({ type: 1 })));
    const tamperedBody = Buffer.from(JSON.stringify({ type: 2 }));

    expect(verifier.verify(signature, timestamp, tamperedBody)).toBe(false);
  });

  it('rejeita quando falta a assinatura, o timestamp ou o corpo bruto', () => {
    const verifier = makeVerifier(publicKeyHex);
    const rawBody = Buffer.from('{}');

    expect(verifier.verify(undefined, '123', rawBody)).toBe(false);
    expect(verifier.verify('abcd', undefined, rawBody)).toBe(false);
    expect(verifier.verify('abcd', '123', undefined)).toBe(false);
  });

  it('rejeita quando DISCORD_PUBLIC_KEY não está configurado', () => {
    const verifier = makeVerifier(undefined);
    const rawBody = Buffer.from('{}');

    expect(verifier.verify('abcd', '123', rawBody)).toBe(false);
  });

  it('rejeita uma assinatura de outra chave', () => {
    const otherKeyPair = nacl.sign.keyPair();
    const verifier = makeVerifier(Buffer.from(otherKeyPair.publicKey).toString('hex'));
    const rawBody = Buffer.from('{}');
    const timestamp = now();
    const signature = sign(timestamp, rawBody);

    expect(verifier.verify(signature, timestamp, rawBody)).toBe(false);
  });

  it.each([
    ['10 minutos no passado', -600],
    ['10 minutos no futuro', 600],
  ])('rejeita assinatura válida com timestamp %s', (_label, offset) => {
    const verifier = makeVerifier(publicKeyHex);
    const rawBody = Buffer.from('{}');
    const timestamp = now(offset);

    expect(verifier.verify(sign(timestamp, rawBody), timestamp, rawBody)).toBe(false);
  });

  it('rejeita timestamp não numérico sem lançar exceção', () => {
    const verifier = makeVerifier(publicKeyHex);
    const rawBody = Buffer.from('{}');

    expect(verifier.verify(sign('abc', rawBody), 'abc', rawBody)).toBe(false);
  });
});
