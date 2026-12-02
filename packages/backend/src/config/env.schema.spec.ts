import { validateEnv } from './env.schema';

// Valores sintéticos; só as variáveis obrigatórias.
const base = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  JWT_SECRET: 'synthetic-jwt-secret-0123456789',
  NODE_ENV: 'test',
};

// Tudo o que produção exige (#34), com valores sintéticos.
const prod = {
  ...base,
  NODE_ENV: 'production',
  REDIS_URL: 'redis://localhost:6379',
  FRONTEND_URL: 'https://app.example.com',
  API_BASE_URL: 'https://api.example.com',
  CORS_ORIGINS: 'https://app.example.com',
  CREDENTIAL_ENCRYPTION_KEY: 'k'.repeat(64),
};

describe('validateEnv', () => {
  describe('NODE_ENV', () => {
    it('ausente falha o boot citando NODE_ENV (nao cai em development)', () => {
      const withoutNodeEnv: Record<string, unknown> = { ...base };
      delete withoutNodeEnv.NODE_ENV;
      expect(() => validateEnv(withoutNodeEnv)).toThrow(/NODE_ENV/);
    });
    it.each(['development', 'production', 'test'])('aceita %s', (value) => {
      expect(validateEnv({ ...prod, NODE_ENV: value }).NODE_ENV).toBe(value);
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
    it('"1" vira o número 1', () => {
      expect(validateEnv({ ...base, TRUST_PROXY_HOPS: '1' }).TRUST_PROXY_HOPS).toBe(1);
    });
    it.each(['abc', '-1', '1.5', '11'])('rejeita %j citando a variável', (raw) => {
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
    expect(() => validateEnv({ ...prod })).not.toThrow();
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
});

describe('TELEGRAM_WEBHOOK_SECRET (#80)', () => {
  const token = { TELEGRAM_BOT_TOKEN: '123456:synthetic-token' };
  const strong = 'a'.repeat(32);

  it('sem bot configurado, não exige o segredo (mesmo em produção)', () => {
    expect(() => validateEnv({ ...prod })).not.toThrow();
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
    expect(() => validateEnv({ ...prod, ...token })).toThrow(
      /TELEGRAM_WEBHOOK_SECRET/,
    );
  });

  it('em produção com bot e segredo curto, o boot falha', () => {
    expect(() =>
      validateEnv({
        ...prod,
        ...token,
        TELEGRAM_WEBHOOK_SECRET: 'curto',
      }),
    ).toThrow(/TELEGRAM_WEBHOOK_SECRET/);
  });

  it('em desenvolvimento com bot, permite ficar sem segredo', () => {
    expect(() => validateEnv({ ...base, ...token })).not.toThrow();
  });
});

describe('produção exige a configuração de que o backend depende (#34)', () => {
  const required = [
    'REDIS_URL',
    'FRONTEND_URL',
    'API_BASE_URL',
    'CORS_ORIGINS',
    'CREDENTIAL_ENCRYPTION_KEY',
  ];

  function errorOf(config: Record<string, unknown>): string {
    try {
      validateEnv(config);
    } catch (e) {
      return (e as Error).message;
    }
    return '';
  }

  it('conjunto completo passa e CORS_ORIGINS vira a lista de origens', () => {
    const env = validateEnv({
      ...prod,
      CORS_ORIGINS: 'https://app.example.com, https://admin.example.com',
    });
    expect(env.CORS_ORIGINS).toEqual(['https://app.example.com', 'https://admin.example.com']);
  });

  it('só com DATABASE_URL e JWT_SECRET, lista todas as ausentes de uma vez', () => {
    const message = errorOf({ ...base, NODE_ENV: 'production' });
    for (const name of required) expect(message).toContain(name);
  });

  it.each(['development', 'test'])('%s continua sem exigir nenhuma', (nodeEnv) => {
    expect(() => validateEnv({ ...base, NODE_ENV: nodeEnv })).not.toThrow();
  });

  it('fora de produção, sem CORS_ORIGINS a lista fica indefinida (main.ts cai em localhost:3000)', () => {
    expect(validateEnv({ ...base }).CORS_ORIGINS).toBeUndefined();
    expect(validateEnv({ ...base, CORS_ORIGINS: ' ' }).CORS_ORIGINS).toBeUndefined();
  });

  it('chave de cifra com 31 bytes falha citando o nome e não o valor', () => {
    const key = 'synthetic-key-'.padEnd(31, 'x');
    const message = errorOf({ ...prod, CREDENTIAL_ENCRYPTION_KEY: key });
    expect(message).toContain('CREDENTIAL_ENCRYPTION_KEY');
    expect(message).not.toContain(key);
  });

  it('chave de cifra conta bytes em UTF-8 (16 "é" = 32 bytes)', () => {
    expect(() => validateEnv({ ...prod, CREDENTIAL_ENCRYPTION_KEY: 'é'.repeat(16) })).not.toThrow();
  });

  it('CORS_ORIGIN antigo sem CORS_ORIGINS pede a renomeação', () => {
    const legacy: Record<string, unknown> = { ...prod, CORS_ORIGIN: 'https://app.example.com' };
    delete legacy.CORS_ORIGINS;
    expect(errorOf(legacy)).toMatch(/renomeie CORS_ORIGIN para CORS_ORIGINS/);
  });

  it.each([
    '*',
    'https://app.example.com,*',
    'https://app.example.com/',
    'https://app.example.com/painel',
    'ftp://app.example.com',
    'app.example.com',
  ])('CORS_ORIGINS %j é recusada em qualquer ambiente', (raw) => {
    expect(() => validateEnv({ ...base, CORS_ORIGINS: raw })).toThrow(/CORS_ORIGINS/);
  });
});
