import { redactSensitive } from './redact-sensitive';

describe('redactSensitive', () => {
  it('redige Bearer <token>', () => {
    const out = redactSensitive('falha Bearer abc.def-sintetico_123 no header');
    expect(out).not.toContain('abc.def-sintetico_123');
    expect(out).toContain('[redacted]');
  });

  it('redige JWT sintético', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzaW50ZXRpY28ifQ.assinatura-sintetica';
    expect(redactSensitive(`token invalido ${jwt}`)).not.toContain('eyJhbGci');
  });

  it.each([
    ['password=hunter2-sintetico', 'hunter2-sintetico'],
    ['token=tok-sintetico', 'tok-sintetico'],
    ['access_token: tok2-sintetico', 'tok2-sintetico'],
    ['api_key=chave-sintetica', 'chave-sintetica'],
    ['api-key=chave2-sintetica', 'chave2-sintetica'],
    ['secret=segredo-sintetico', 'segredo-sintetico'],
  ])('redige o valor de "%s"', (input, secret) => {
    const out = redactSensitive(`erro ${input}&outro=1`);
    expect(out).not.toContain(secret);
    expect(out).toContain('[redacted]');
  });

  it.each([
    ['JSON', '{"password":"s3-sintetico"}'],
    ['JSON com espaços', '{ "password" : "s3-sintetico" }'],
    ['aspas duplas', 'password="s3-sintetico"'],
    ['aspas simples', "secret='s3-sintetico'"],
    ['valor com espaço e vírgula', 'password="s3 sint,etico"'],
    ['aspa escapada', 'password="s3\\"sintetico"'],
    ['objeto serializado (Prisma)', 'data: { password: "s3-sintetico", name: "ok" }'],
    ['aspa sem fechar', 'password: "s3-sintetico'],
    ['Basic auth', 'Authorization: Basic czMtc2ludGV0aWNv'],
    ['chave em maiúsculas', 'PASSWORD="s3-sintetico"'],
    ['chave em minúsculas', "api_key='s3-sintetico'"],
    ['chave mista', 'Api-Key: "s3-sintetico"'],
  ])('redige valor sensível: %s', (_name, input) => {
    const out = redactSensitive(input);
    expect(out).not.toMatch(/s3[-\s\\]|s3-sint|czMtc2/);
    expect(out).toContain('[redacted]');
  });

  it('preserva o texto em volta do valor entre aspas', () => {
    expect(redactSensitive('data: { password: "x1", name: "ok" }')).toBe(
      'data: { password: [redacted], name: "ok" }',
    );
  });

  it('não mascara texto comum que só cita a palavra', () => {
    const text = 'Basic usage do token store; a senha (password) é obrigatória; tokens: 5';
    expect(redactSensitive(text)).toBe(text);
  });

  it.each([
    ['palavra longa sem chave', 'a'.repeat(200_000)],
    ['chave repetida sem valor', 'token'.repeat(40_000)],
    ['aspa aberta repetida', 'password="'.repeat(20_000)],
    ['barras invertidas', `password="${'\\'.repeat(100_000)}`],
  ])('entrada longa não trava (%s)', (_name, input) => {
    const start = Date.now();
    redactSensitive(input);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('redige e-mail', () => {
    expect(redactSensitive('usuario fulano.sintetico@exemplo.test falhou')).not.toContain(
      'fulano.sintetico',
    );
  });

  it('não altera texto sem segredo', () => {
    const text = 'Connection refused ao chamar o serviço na porta 5432';
    expect(redactSensitive(text)).toBe(text);
  });
});
