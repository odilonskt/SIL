import { validateEnv } from './env.schema';

// Valores sintéticos; só as variáveis obrigatórias.
const base = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  JWT_SECRET: 'synthetic-jwt-secret-0123456789',
  NODE_ENV: 'test',
};

describe('validateEnv', () => {
  describe('NODE_ENV', () => {
    it('ausente falha o boot citando NODE_ENV (nao cai em development)', () => {
      const withoutNodeEnv: Record<string, unknown> = { ...base };
      delete withoutNodeEnv.NODE_ENV;
      expect(() => validateEnv(withoutNodeEnv)).toThrow(/NODE_ENV/);
    });
    it.each(['development', 'production', 'test'])('aceita %s', (value) => {
      expect(validateEnv({ ...base, NODE_ENV: value }).NODE_ENV).toBe(value);
    });
    it.each(['staging', ''])('rejeita %j citando a variavel', (value) => {
      expect(() => validateEnv({ ...base, NODE_ENV: value })).toThrow(/NODE_ENV/);
    });
  });

  describe('ANALYTICS_LOG_RETENTION_DAYS', () => {
    it('ausente vira 90', () => {
      expect(validateEnv({ ...base }).ANALYTICS_LOG_RETENTION_DAYS).toBe(90);
    });
    it.each(['0', '-1', 'abc', '3651'])('rejeita %j citando a variável', (raw) => {
      expect(() => validateEnv({ ...base, ANALYTICS_LOG_RETENTION_DAYS: raw })).toThrow(
        /ANALYTICS_LOG_RETENTION_DAYS/,
      );
    });
  });

  describe('pool do banco (DATABASE_POOL_*)', () => {
    it('ausentes viram os defaults', () => {
      const env = validateEnv({ ...base });
      expect(env.DATABASE_POOL_MAX).toBe(10);
      expect(env.DATABASE_POOL_MIN).toBe(2);
      expect(env.DATABASE_POOL_CONNECTION_TIMEOUT_MS).toBe(5000);
    });
    it('converte strings do .env em numero', () => {
      expect(validateEnv({ ...base, DATABASE_POOL_MAX: '25' }).DATABASE_POOL_MAX).toBe(25);
    });
    it.each(['0', 'abc', '101'])('rejeita DATABASE_POOL_MAX=%j citando a variavel', (raw) => {
      expect(() => validateEnv({ ...base, DATABASE_POOL_MAX: raw })).toThrow(/DATABASE_POOL_MAX/);
    });
  });

  describe('AI_MAX_GENERATIONS_PER_MINUTE', () => {
    it('ausente vira 5', () => {
      expect(validateEnv({ ...base }).AI_MAX_GENERATIONS_PER_MINUTE).toBe(5);
    });
    it.each(['0', 'abc'])('rejeita %j citando a variável', (raw) => {
      expect(() => validateEnv({ ...base, AI_MAX_GENERATIONS_PER_MINUTE: raw })).toThrow(
        /AI_MAX_GENERATIONS_PER_MINUTE/,
      );
    });
  });

  describe('TRUST_PROXY_HOPS', () => {
    it('ausente vira 0', () => {
      expect(validateEnv({ ...base }).TRUST_PROXY_HOPS).toBe(0);
    });
    it('"1" vira o n�mero 1', () => {
      expect(validateEnv({ ...base, TRUST_PROXY_HOPS: '1' }).TRUST_PROXY_HOPS).toBe(1);
    });
    it.each(['abc', '-1', '1.5', '11'])('rejeita %j citando a vari�vel', (raw) => {
      expect(() => validateEnv({ ...base, TRUST_PROXY_HOPS: raw })).toThrow(/TRUST_PROXY_HOPS/);
    });
  });

  describe('SMTP_SECURE', () => {
    it.each([
      ['false', false],
      ['0', false],
      ['true', true],
      ['1', true],
      ['TRUE', true],
      [' False ', false],
    ])('converte %j para %s', (raw, expected) => {
      expect(validateEnv({ ...base, SMTP_SECURE: raw }).SMTP_SECURE).toBe(expected);
    });

    it('ausente fica undefined', () => {
      expect(validateEnv({ ...base }).SMTP_SECURE).toBeUndefined();
    });

    it('vazio fica undefined', () => {
      expect(validateEnv({ ...base, SMTP_SECURE: '' }).SMTP_SECURE).toBeUndefined();
    });

    it.each(['talvez', 'yes'])('rejeita %j citando a variável e os valores aceitos', (raw) => {
      expect(() => validateEnv({ ...base, SMTP_SECURE: raw })).toThrow(
        /SMTP_SECURE.*true.*false.*1.*0/s,
      );
    });
  });

  describe('SMTP_PORT', () => {
    it.each(['', ' ', undefined])('%j fica undefined', (raw) => {
      expect(validateEnv({ ...base, SMTP_PORT: raw }).SMTP_PORT).toBeUndefined();
    });

    it('ausente fica undefined', () => {
      expect(validateEnv({ ...base }).SMTP_PORT).toBeUndefined();
    });

    it.each([
      ['587', 587],
      ['465', 465],
      [' 25 ', 25],
    ])('converte %j para %d', (raw, expected) => {
      expect(validateEnv({ ...base, SMTP_PORT: raw }).SMTP_PORT).toBe(expected);
    });

    it.each(['abc', '0', '-1', '25.5'])('rejeita %j citando a variável', (raw) => {
      expect(() => validateEnv({ ...base, SMTP_PORT: raw })).toThrow(/SMTP_PORT/);
    });

    it.each(['\t', '\n', ' \t\r\n '])('só espaço em branco %j fica undefined', (raw) => {
      expect(validateEnv({ ...base, SMTP_PORT: raw }).SMTP_PORT).toBeUndefined();
    });

    it('tab/newline ao redor são aparados', () => {
      expect(validateEnv({ ...base, SMTP_PORT: '\t587\n' }).SMTP_PORT).toBe(587);
    });

    it.each(['65536', '99999999', '0x1F', '5e2', '+587', '0587'])(
      'rejeita %j (fora de 1-65535 ou não decimal simples)',
      (raw) => {
        expect(() => validateEnv({ ...base, SMTP_PORT: raw })).toThrow(/SMTP_PORT/);
      },
    );

    it('aceita 65535', () => {
      expect(validateEnv({ ...base, SMTP_PORT: '65535' }).SMTP_PORT).toBe(65535);
    });

    it.each(['587abc', '5 87', '1_000', 'NaN', 'Infinity', '-0', ' -1 '])(
      'rejeita %j citando a variável',
      (raw) => {
        expect(() => validateEnv({ ...base, SMTP_PORT: raw })).toThrow(/SMTP_PORT/);
      },
    );

    it('SMTP_PORT vazio não afeta SMTP_SECURE nem derruba as demais variáveis', () => {
      const env = validateEnv({ ...base, SMTP_PORT: '', SMTP_SECURE: 'true' });
      expect(env.SMTP_PORT).toBeUndefined();
      expect(env.SMTP_SECURE).toBe(true);
    });

    it('SMTP_PORT inválido com SMTP_SECURE inválido cita as duas variáveis', () => {
      expect(() => validateEnv({ ...base, SMTP_PORT: 'abc', SMTP_SECURE: 'talvez' })).toThrow(
        /SMTP_PORT[\s\S]*SMTP_SECURE|SMTP_SECURE[\s\S]*SMTP_PORT/,
      );
    });
  });

  it('não exige e-mail em produção', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).not.toThrow();
  });

  describe('REFERRAL_DISCOUNT_PERCENT', () => {
    it.each([undefined, '', ' '])('%j vale 10', (raw) => {
      expect(
        validateEnv({ ...base, REFERRAL_DISCOUNT_PERCENT: raw }).REFERRAL_DISCOUNT_PERCENT,
      ).toBe(10);
    });

    it.each([
      ['1', 1],
      ['25', 25],
      ['50', 50],
    ])('aceita %j', (raw, expected) => {
      expect(
        validateEnv({ ...base, REFERRAL_DISCOUNT_PERCENT: raw }).REFERRAL_DISCOUNT_PERCENT,
      ).toBe(expected);
    });

    it.each(['0', '51', 'abc', '10.5', '-5', '1e1'])('rejeita %j', (raw) => {
      expect(() => validateEnv({ ...base, REFERRAL_DISCOUNT_PERCENT: raw })).toThrow(
        /REFERRAL_DISCOUNT_PERCENT/,
      );
    });
  });

  describe('EMAIL_PROVIDER', () => {
    it('ausente vira "smtp"', () => {
      expect(validateEnv({ ...base }).EMAIL_PROVIDER).toBe('smtp');
    });

    it('aceita "smtp" explicitamente', () => {
      expect(validateEnv({ ...base, EMAIL_PROVIDER: 'smtp' }).EMAIL_PROVIDER).toBe('smtp');
    });

    it.each(['ses', 'resend', 'sendgrid', ''])('rejeita %j citando a variavel', (raw) => {
      expect(() => validateEnv({ ...base, EMAIL_PROVIDER: raw })).toThrow(/EMAIL_PROVIDER/);
    });
  });
  describe('JWT_EXPIRATION', () => {
    it('ausente (ou vazia) vira "7d"', () => {
      expect(validateEnv({ ...base }).JWT_EXPIRATION).toBe('7d');
      expect(validateEnv({ ...base, JWT_EXPIRATION: ' ' }).JWT_EXPIRATION).toBe('7d');
    });
    it.each(['30m', '1h', '12h', '7d', '2w'])('aceita %j', (raw) => {
      expect(validateEnv({ ...base, JWT_EXPIRATION: raw }).JWT_EXPIRATION).toBe(raw);
    });
    // Sem unidade o jsonwebtoken le milissegundos: 604800 viraria menos de 10 minutos.
    it.each(['abc', '604800', '0d', '-1d', '1 year', '1.5h'])(
      'rejeita %j citando a variavel',
      (raw) => {
        expect(() => validateEnv({ ...base, JWT_EXPIRATION: raw })).toThrow(/JWT_EXPIRATION/);
      },
    );
  });

  describe('LOG_LEVEL', () => {
    it('ausente (ou vazia) vira "info"', () => {
      expect(validateEnv({ ...base }).LOG_LEVEL).toBe('info');
      expect(validateEnv({ ...base, LOG_LEVEL: '' }).LOG_LEVEL).toBe('info');
    });
    it.each(['error', 'warn', 'info', 'debug', 'verbose'])('aceita %j', (raw) => {
      expect(validateEnv({ ...base, LOG_LEVEL: raw }).LOG_LEVEL).toBe(raw);
    });
    it.each(['loud', 'trace', 'INFO'])('rejeita %j citando a variavel', (raw) => {
      expect(() => validateEnv({ ...base, LOG_LEVEL: raw })).toThrow(/LOG_LEVEL/);
    });
  });

  describe('PORT', () => {
    it('ausente (ou vazia) vira 3001', () => {
      expect(validateEnv({ ...base }).PORT).toBe(3001);
      expect(validateEnv({ ...base, PORT: '' }).PORT).toBe(3001);
    });
    it('converte para numero', () => {
      expect(validateEnv({ ...base, PORT: '8080' }).PORT).toBe(8080);
    });
    it.each(['0', '65536', 'abc', '-1', '30.5'])('rejeita %j citando a variavel', (raw) => {
      expect(() => validateEnv({ ...base, PORT: raw })).toThrow(/PORT/);
    });
  });
});

describe('TELEGRAM_WEBHOOK_SECRET (#80)', () => {
  const token = { TELEGRAM_BOT_TOKEN: '123456:synthetic-token' };
  const strong = 'a'.repeat(32);

  it('sem bot configurado, não exige o segredo (mesmo em produção)', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).not.toThrow();
  });

  it('com bot, rejeita segredo de 31 caracteres citando a variável', () => {
    expect(() =>
      validateEnv({ ...base, ...token, TELEGRAM_WEBHOOK_SECRET: 'a'.repeat(31) }),
    ).toThrow(/TELEGRAM_WEBHOOK_SECRET/);
  });

  it('com bot, aceita segredo de 32 caracteres', () => {
    expect(
      validateEnv({ ...base, ...token, TELEGRAM_WEBHOOK_SECRET: strong }).TELEGRAM_WEBHOOK_SECRET,
    ).toBe(strong);
  });

  it('em produção com bot, falha sem segredo', () => {
    expect(() => validateEnv({ ...base, ...token, NODE_ENV: 'production' })).toThrow(
      /TELEGRAM_WEBHOOK_SECRET/,
    );
  });

  it('em produção com bot e segredo curto, o boot falha', () => {
    expect(() =>
      validateEnv({
        ...base,
        ...token,
        NODE_ENV: 'production',
        TELEGRAM_WEBHOOK_SECRET: 'curto',
      }),
    ).toThrow(/TELEGRAM_WEBHOOK_SECRET/);
  });

  it('em desenvolvimento com bot, permite ficar sem segredo', () => {
    expect(() => validateEnv({ ...base, ...token })).not.toThrow();
  });
});
