import { ArgumentsHost, Logger } from '@nestjs/common';
import { AllExceptionsFilter, INTERNAL_ERROR_MESSAGE } from './all-exceptions.filter';
import { redactSensitive } from './redact-sensitive';

// QA do reteste da #241: casos adversariais (valores sintéticos) direto na função e pelo log real do filtro.
const S = 'SEKRET-sintetico-123';
const BS = String.fromCharCode(92);

const LEAKS: Array<[string, string]> = [
  ['JSON', `{"password":"${S}"}`],
  ['aspas duplas', `password="${S}"`],
  ['aspas simples', `secret='${S}'`],
  ['estilo Prisma', `data: { password: "${S}" }`],
  ['Basic', `Authorization: Basic ${S}`],
  ['Basic sem espaço após ":"', `Authorization:Basic ${S}`],
  ['basic minúsculo com ==', `authorization: basic ${S}==`],
  ['Bearer', `Authorization: Bearer ${S}`],
  ['aspa escapada no valor', `password="a${BS}"${S}"`],
  ['aspa sem fechar', `password="${S}`],
  ['espaço, vírgula e ;', `password="${S} a, b; c"`],
  ['aspas simples com espaço', `password='${S} a,b;c'`],
  ['maiúsculas', `PASSWORD=${S}`],
  ['API_KEY', `API_KEY: ${S}`],
  ['api_key', `api_key=${S}`],
  ['x-api-key', `x-api-key: ${S}`],
  ['access_token', `access_token=${S}`],
  ['client_secret JSON', `{"client_secret":"${S}"}`],
  ['camelCase JSON', `{"accessToken":"${S}"}`],
  ['espaço antes do ":"', `password : "${S}"`],
  ['quebra de linha após ":"', `password:\n"${S}"`],
  ['JSON com authorization', `{"authorization":"Basic ${S}"}`],
  ['objeto com aspas simples', `{'password': '${S}'}`],
  ['query string', `GET /x?token=${S}&a=1`],
];

function runFilter(error: unknown) {
  const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  const res = { setHeader: jest.fn(), status: jest.fn().mockReturnThis(), json: jest.fn() };
  const host = {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => ({ method: 'POST', route: { path: '/x' } }),
      getResponse: () => res,
    }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter({} as never).catch(error, host);
  return { logged: logError.mock.calls.flat().join('\n'), res };
}

describe('redactSensitive (QA #241)', () => {
  afterEach(() => jest.restoreAllMocks());

  describe('não vaza', () => {
    it.each(LEAKS)('direto: %s', (_n, input) => {
      expect(redactSensitive(input)).not.toContain(S);
    });

    it.each(LEAKS)('pelo log do filtro (mensagem e stack): %s', (_n, input) => {
      const { logged, res } = runFilter(new Error(input));
      expect(logged).not.toContain(S);
      expect(logged).toContain('[redacted]');
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ statusCode: 500, message: INTERNAL_ERROR_MESSAGE });
    });

    // Defeito #243: aspas escapadas (JSON dentro de string) ainda vazam.
    it('aspas escapadas na chave e no valor (#243)', () => {
      expect(redactSensitive(`{${BS}"password${BS}":${BS}"${S}${BS}"}`)).not.toContain(S);
    });
    it('#243 pelo log real do filtro (mensagem e stack)', () => {
      const { logged } = runFilter(
        new Error(`{${BS}"password${BS}":${BS}"${S}${BS}"} e password: ${BS}"${S}${BS}"`),
      );
      expect(logged).not.toContain(S);
      expect(logged).toContain('[redacted]');
    });
    it('#242 pelo log real do filtro: 200 mil "eyJ" terminam rápido e o log sai', () => {
      const t = Date.now();
      const { logged } = runFilter(new Error('eyJ'.repeat(66_666)));
      expect(Date.now() - t).toBeLessThan(1000);
      expect(logged).toContain('Error');
    });
    it('password: \\"x\\" (#243)', () => {
      expect(redactSensitive(`password: ${BS}"${S}${BS}"`)).not.toContain(S);
    });
  });

  // Rodada 3: matriz (a varredura de 56 mil combinações com 16 chaves deu 0 vazamentos; aqui uma amostra).
  describe('matriz chave x aspa da chave x separador x forma do valor', () => {
    const keys = ['token', 'secret', 'password', 'authorization', 'api_key', 'API-KEY', 'Password'];
    const keyQuotes = ['', '"', "'", `${BS}"`, `${BS}'`];
    const seps = [':', '=', ' : ', ' = ', ': ', `:\n`];
    const values: Array<(v: string) => string> = [
      (v) => v,
      (v) => `"${v}"`,
      (v) => `'${v}'`,
      (v) => `${BS}"${v}${BS}"`,
      (v) => `${BS}'${v}${BS}'`,
      (v) => `"${v}`,
      (v) => `${BS}"${v}`,
      (v) => `Bearer ${v}`,
      (v) => `Basic ${v}`,
      (v) => `"Bearer ${v}"`,
      (v) => `${BS}"Basic ${v}${BS}"`,
    ];
    const contents = [S, `${S} com espaco`, `${S},virgula;ponto`, `${S}/+==`, `${S}&x=1`];

    it('nenhuma combinação deixa o segredo no texto', () => {
      const leaks: string[] = [];
      for (const k of keys)
        for (const q of keyQuotes)
          for (const sep of seps)
            for (const fmt of values)
              for (const c of contents) {
                const input = `erro ${q}${k}${q}${sep}${fmt(c)} fim`;
                if (redactSensitive(input).includes(S)) leaks.push(input);
              }
      expect(leaks).toEqual([]);
    });
  });

  describe('JWT nas formas realistas de log (#242: lookbehind não pode deixá-los passar)', () => {
    const J = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.SEKRETsig_sint-123';
    it.each<[string, string]>([
      ['token=', `token=${J}`],
      ['Bearer', `Bearer ${J}`],
      ['"jwt":"', `{"jwt":"${J}"}`],
      ['\\"jwt\\":\\"', `{${BS}"jwt${BS}":${BS}"${J}${BS}"}`],
      ['access_token=...&', `access_token=${J}&token_type=bearer`],
      ['jwt= sem chave reconhecida', `jwt=${J} next`],
      ['entre aspas, sem chave', `"${J}"`],
      ['entre parênteses', `(${J})`],
      ['depois de /', `/verify/${J}`],
      ['depois de :', `x:${J}`],
    ])('%s', (_n, input) => {
      const out = redactSensitive(input);
      expect(out).not.toContain('SEKRETsig_sint-123');
      expect(out).not.toContain('eyJzdWIiOiJ4In0');
    });
  });

  describe('regressão: o que já era mascarado continua', () => {
    it('Bearer, JWT, e-mail e query string', () => {
      const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.sigsig';
      expect(redactSensitive(`Bearer ${S}`)).toBe('Bearer [redacted]');
      expect(redactSensitive(`x ${jwt} y`)).toBe('x [redacted] y');
      expect(redactSensitive('user a.b+c@ex.com falhou')).toBe('user [redacted] falhou');
      expect(redactSensitive(`GET /x?token=${S}&a=1`)).toBe('GET /x?token=[redacted]&a=1');
    });

    it('campos compostos mantêm o prefixo e mascaram o valor', () => {
      expect(redactSensitive(`refresh_token=${S}`)).toBe('refresh_token=[redacted]');
      expect(redactSensitive(`accessToken: ${S}`)).toBe('accessToken: [redacted]');
    });
  });

  describe('não mascara a mais', () => {
    it.each([
      'Basic usage',
      'token store',
      'tokens: 5',
      'password is required',
      'Invalid token format',
      'secret key missing',
      'authorization failed for user',
      'Produto não encontrado: id=42',
      'Unique constraint failed on the fields: (`email`)',
      'Connection refused ao chamar o serviço na porta 5432',
      'Argument `password` is missing.',
    ])('%s', (text) => {
      expect(redactSensitive(text)).toBe(text);
    });

    it('trecho depois do valor entre aspas é preservado', () => {
      expect(redactSensitive('password: "x1", name: "ok" e token store')).toBe(
        'password: [redacted], name: "ok" e token store',
      );
    });
  });

  describe('efeitos colaterais declarados como aceitos', () => {
    it('Authorization: Bearer x vira "Authorization: [redacted]" (sem a palavra Bearer)', () => {
      expect(redactSensitive(`Authorization: Bearer ${S}`)).toBe('Authorization: [redacted]');
    });
    it('password: basic foo mascara "basic foo" inteiro', () => {
      expect(redactSensitive('password: basic foo')).toBe('password: [redacted]');
    });
  });

  describe('ReDoS (200 mil caracteres)', () => {
    const N = 200_000;
    const rep = (s: string) => s.repeat(Math.ceil(N / s.length)).slice(0, N);
    const cases: Array<[string, string]> = [
      ['e-mail sem arroba', rep('a.b+c-')],
      ['local longo + @ + domínio sem ponto', `${'a'.repeat(N / 2)}@${'b'.repeat(N / 2)}`],
      ['"a@" repetido', rep('a@')],
      ['chave longa sem separador', rep('password')],
      ['"token" repetido', rep('token')],
      ['"password:" repetido', rep('password:')],
      ['aspa aberta longa', `password="${'a'.repeat(N)}`],
      ['aspa aberta longa + barra final', `password="${'a'.repeat(N)}${BS}`],
      ['muitas aspas', rep('"')],
      ['muitas aspas simples', rep("'")],
      ['barras invertidas', `password:"${BS.repeat(N)}`],
      ['barra + aspa repetidos', `password:"${rep(`${BS}"`)}`],
      ['password:"x\\ repetido', rep(`password:"x${BS}`)],
      ['espaços após ":"', `password:${' '.repeat(N)}`],
      ['"Bearer " repetido', rep('Bearer ')],
      ['"authorization: basic " repetido', rep('authorization: basic ')],
      ['eyJ + a*N', `eyJ${'a'.repeat(N)}`],
      ['"eyJa." repetido', rep('eyJa.')],
      ['aspa escapada aberta longa', `password:${BS}"${'a'.repeat(N)}`],
      ['password: + barra e aspa repetidos', `password:${rep(`${BS}"`)}`],
      ['password: + aspa escapada + x + barra repetidos', rep(`password:${BS}"x${BS}`)],
      ['barra + aspa simples repetidos', rep(`${BS}'`)],
    ];
    it.each(cases)('%s < 500 ms', (_n, input) => {
      const t = Date.now();
      redactSensitive(input);
      expect(Date.now() - t).toBeLessThan(500);
    });

    // #242: o padrão de JWT era quadrático em "eyJeyJ..." (100 mil caracteres ~2 s, 200 mil ~6 s).
    it('repetição de "eyJ" (#242)', () => {
      const t = Date.now();
      redactSensitive(rep('eyJ'));
      expect(Date.now() - t).toBeLessThan(500);
    });

    // Rodada 3: pior caso de cada padrão com 1M de caracteres (varredura de ~1400 entradas deu <250 ms no total).
    it.each<[string, string]>([
      ['"eyJ" repetido', 'eyJ'],
      ['"eyJa." repetido', 'eyJa.'],
      ['"api_key" repetido', 'api_key'],
      ['"PassWord" repetido', 'PassWord'],
      ['"token=>\'" repetido', "token=>'"],
      ['chave + aspa escapada + x + barras', `password${BS}"=${BS}"x${BS}${BS}`],
      ['"Bearer " repetido', 'Bearer '],
      ['"a@b." repetido', 'a@b.'],
    ])('1M: %s < 1000 ms', (_n, unit) => {
      const input = unit.repeat(Math.ceil(1_000_000 / unit.length));
      const t = Date.now();
      redactSensitive(input);
      expect(Date.now() - t).toBeLessThan(1000);
    });

    it('JWT real com payload grande continua mascarado', () => {
      const jwt = `eyJhbGciOiJIUzI1NiJ9.eyJ${'a'.repeat(8_000)}.${'s'.repeat(100)}`;
      expect(redactSensitive(`x ${jwt} y`)).toBe('x [redacted] y');
    });
  });
});
