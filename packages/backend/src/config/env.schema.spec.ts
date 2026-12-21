import {
  CHAT_MAX_STEPS_CEILING,
  CHAT_RUN_TIMEOUT_MS_CEILING,
  CHAT_USER_MAX_PER_DAY_CEILING,
  CHAT_USER_MAX_PER_MINUTE_CEILING,
} from '../modules/chatbot/contract/chat-limits';
import { validateEnv } from './env.schema';

// Valores sintéticos; só as variáveis obrigatórias.
const base = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  JWT_SECRET: 'synthetic-jwt-secret-0123456789',
  JWT_COOKIE_ENCRYPTION_KEY: 'synthetic-cookie-key-0123456789abcdef',
  CREDENTIAL_ENCRYPTION_KEY: 'synthetic-credential-key-0123456789abcdef',
  CANVAS_UPLOAD_URL_SECRET: 'synthetic-canvas-upload-secret-0123456789',
  NODE_ENV: 'test',
  LOG_PII_HMAC_KEY: 'synthetic-log-pii-hmac-key-0123456789abcdef',
};

describe('validateEnv', () => {
  describe('CREDENTIAL_ENCRYPTION_KEY_PREVIOUS', () => {
    // #989: a PREVIOUS só decifra dado antigo, então aceita a chave legada curta (recusar travaria a subida em
    // produção durante a rotação). A chave atual continua exigindo 32+ caracteres.
    it('vazia vira undefined e a chave legada curta é aceita', () => {
      expect(
        validateEnv({ ...base, CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: '' })
          .CREDENTIAL_ENCRYPTION_KEY_PREVIOUS,
      ).toBeUndefined();
      expect(
        validateEnv({ ...base, CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: 'curta' })
          .CREDENTIAL_ENCRYPTION_KEY_PREVIOUS,
      ).toBe('curta');
    });
  });

  describe('CREDENTIAL_ENCRYPTION_KEY', () => {
    it.each([undefined, ''])('ausente (%j) em produção falha citando a variável', (value) => {
      const env: Record<string, unknown> = { ...base, NODE_ENV: 'production' };
      if (value === undefined) delete env.CREDENTIAL_ENCRYPTION_KEY;
      else env.CREDENTIAL_ENCRYPTION_KEY = value;
      expect(() => validateEnv(env)).toThrow(/CREDENTIAL_ENCRYPTION_KEY/);
    });
    it('ausente ou vazia fora de produção é aceita', () => {
      const env: Record<string, unknown> = { ...base, CREDENTIAL_ENCRYPTION_KEY: '' };
      expect(validateEnv(env).CREDENTIAL_ENCRYPTION_KEY).toBeUndefined();
    });
    it('com menos de 32 caracteres falha, mesmo fora de produção', () => {
      expect(() => validateEnv({ ...base, CREDENTIAL_ENCRYPTION_KEY: 'curta' })).toThrow(
        /CREDENTIAL_ENCRYPTION_KEY/,
      );
    });
    it('o erro não vaza o valor da chave', () => {
      const secret = 'curta-secreta';
      expect(() => validateEnv({ ...base, CREDENTIAL_ENCRYPTION_KEY: secret })).toThrow(
        expect.objectContaining({ message: expect.not.stringContaining(secret) }),
      );
    });
  });

  describe('LOG_PII_HMAC_KEY', () => {
    it('ausente em produção falha o boot citando a variável', () => {
      const env: Record<string, unknown> = { ...base, NODE_ENV: 'production' };
      delete env.LOG_PII_HMAC_KEY;
      expect(() => validateEnv(env)).toThrow(/LOG_PII_HMAC_KEY/);
    });
    it('ausente fora de produção é aceita (sem valor padrão)', () => {
      const env: Record<string, unknown> = { ...base };
      delete env.LOG_PII_HMAC_KEY;
      expect(validateEnv(env).LOG_PII_HMAC_KEY).toBeUndefined();
    });
    it('com menos de 32 caracteres falha, mesmo fora de produção', () => {
      expect(() => validateEnv({ ...base, LOG_PII_HMAC_KEY: 'curta' })).toThrow(/LOG_PII_HMAC_KEY/);
    });
  });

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

  describe('LOG_PII_HMAC_KEY (#809)', () => {
    const { LOG_PII_HMAC_KEY: _omit, ...withoutKey } = base;
    const prod = { ...withoutKey, NODE_ENV: 'production' };
    it('obrigatória em production', () => {
      expect(() => validateEnv(prod)).toThrow(/LOG_PII_HMAC_KEY/);
    });
    it('curta (< 32 bytes) é recusada', () => {
      expect(() => validateEnv({ ...prod, LOG_PII_HMAC_KEY: 'curta' })).toThrow(/32 bytes/);
    });
    it('com 32 bytes passa em production', () => {
      const key = 'k'.repeat(32);
      expect(validateEnv({ ...prod, LOG_PII_HMAC_KEY: key }).LOG_PII_HMAC_KEY).toBe(key);
    });
    it('vazia (como no .env.example) vale como ausente: passa em dev, recusada em production', () => {
      expect(() => validateEnv({ ...withoutKey, LOG_PII_HMAC_KEY: '' })).not.toThrow();
      expect(() => validateEnv({ ...prod, LOG_PII_HMAC_KEY: '' })).toThrow(/LOG_PII_HMAC_KEY/);
    });
    it('só espaços vale como ausente; chave não vazia mantém o valor original (sem trim)', () => {
      expect(() => validateEnv({ ...prod, LOG_PII_HMAC_KEY: '   ' })).toThrow(/LOG_PII_HMAC_KEY/);
      const padded = `${'k'.repeat(32)} `;
      expect(validateEnv({ ...prod, LOG_PII_HMAC_KEY: padded }).LOG_PII_HMAC_KEY).toBe(padded);
      const short = `${'k'.repeat(31)} `;
      expect(validateEnv({ ...prod, LOG_PII_HMAC_KEY: short }).LOG_PII_HMAC_KEY).toBe(short);
    });
    it('opcional em test/development', () => {
      expect(() => validateEnv({ ...base })).not.toThrow();
    });
  });

  describe('CREDENTIAL_ENCRYPTION_KEY (#689)', () => {
    const key = 'k'.repeat(32);
    const { CREDENTIAL_ENCRYPTION_KEY: _omit, ...withoutKey } = base;
    const prod = { ...withoutKey, NODE_ENV: 'production' };
    it('obrigatória em production', () => {
      expect(() => validateEnv(prod)).toThrow(/CREDENTIAL_ENCRYPTION_KEY/);
      expect(() => validateEnv({ ...prod, CREDENTIAL_ENCRYPTION_KEY: '' })).toThrow(
        /CREDENTIAL_ENCRYPTION_KEY/,
      );
    });
    it('com 32 caracteres passa em production', () => {
      expect(
        validateEnv({ ...prod, CREDENTIAL_ENCRYPTION_KEY: key }).CREDENTIAL_ENCRYPTION_KEY,
      ).toBe(key);
    });
    it('curta (< 32) é recusada em qualquer ambiente', () => {
      expect(() => validateEnv({ ...withoutKey, CREDENTIAL_ENCRYPTION_KEY: 'curta' })).toThrow(
        /CREDENTIAL_ENCRYPTION_KEY deve ter pelo menos 32/,
      );
      expect(() => validateEnv({ ...prod, CREDENTIAL_ENCRYPTION_KEY: 'k'.repeat(31) })).toThrow(
        /pelo menos 32/,
      );
    });
    it('opcional e vazia valem como ausente em test/development', () => {
      expect(() => validateEnv({ ...base })).not.toThrow();
      expect(
        validateEnv({ ...base, CREDENTIAL_ENCRYPTION_KEY: '' }).CREDENTIAL_ENCRYPTION_KEY,
      ).toBe(undefined);
    });
    it('PREVIOUS é opcional, vazia vale como ausente e chave legada curta é aceita', () => {
      const ok = { ...prod, CREDENTIAL_ENCRYPTION_KEY: key };
      expect(validateEnv({ ...ok, CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: '' })).toBeDefined();
      expect(
        validateEnv({ ...ok, CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: 'p'.repeat(32) })
          .CREDENTIAL_ENCRYPTION_KEY_PREVIOUS,
      ).toBe('p'.repeat(32));
      expect(
        validateEnv({ ...ok, CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: 'legacy-secret' })
          .CREDENTIAL_ENCRYPTION_KEY_PREVIOUS,
      ).toBe('legacy-secret');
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

  describe('CHAT_RETENTION_DAYS', () => {
    it('ausente vira 90', () => {
      expect(validateEnv({ ...base }).CHAT_RETENTION_DAYS).toBe(90);
    });
    it('converte string do .env em número', () => {
      expect(validateEnv({ ...base, CHAT_RETENTION_DAYS: '30' }).CHAT_RETENTION_DAYS).toBe(30);
    });
    it.each(['0', '-1', 'abc', '1.5', '3651'])('rejeita %j citando a variável', (raw) => {
      expect(() => validateEnv({ ...base, CHAT_RETENTION_DAYS: raw })).toThrow(
        /CHAT_RETENTION_DAYS/,
      );
    });
  });

  describe('chat: flag, cota técnica e orçamento global', () => {
    it('CHATBOT_ENABLED é false por padrão e aceita true', () => {
      expect(validateEnv({ ...base }).CHATBOT_ENABLED).toBe(false);
      expect(validateEnv({ ...base, CHATBOT_ENABLED: 'true' }).CHATBOT_ENABLED).toBe(true);
      expect(() => validateEnv({ ...base, CHATBOT_ENABLED: 'sim' })).toThrow(/CHATBOT_ENABLED/);
    });
    it('CHATBOT_PAGE_READ_ENABLED é false por padrão e aceita true', () => {
      expect(validateEnv({ ...base }).CHATBOT_PAGE_READ_ENABLED).toBe(false);
      expect(
        validateEnv({ ...base, CHATBOT_PAGE_READ_ENABLED: '' }).CHATBOT_PAGE_READ_ENABLED,
      ).toBe(false);
      expect(
        validateEnv({ ...base, CHATBOT_PAGE_READ_ENABLED: 'true' }).CHATBOT_PAGE_READ_ENABLED,
      ).toBe(true);
      expect(() => validateEnv({ ...base, CHATBOT_PAGE_READ_ENABLED: 'sim' })).toThrow(
        /CHATBOT_PAGE_READ_ENABLED/,
      );
    });
    it('chaves opcionais ausentes ou vazias ficam undefined', () => {
      const env = validateEnv({ ...base, CHAT_USER_MAX_PER_DAY: '' });
      expect(env.CHAT_USER_MAX_PER_MINUTE).toBeUndefined();
      expect(env.CHAT_USER_MAX_PER_DAY).toBeUndefined();
      expect(env.CHAT_GLOBAL_DAILY_COST_CENTS).toBeUndefined();
      expect(env.CHAT_MAX_HISTORY_MESSAGES).toBeUndefined();
    });
    it('aceita o teto e recusa acima dele', () => {
      const env = validateEnv({
        ...base,
        CHAT_USER_MAX_PER_MINUTE: String(CHAT_USER_MAX_PER_MINUTE_CEILING),
        CHAT_USER_MAX_PER_DAY: '10',
        CHAT_GLOBAL_DAILY_COST_CENTS: '500',
      });
      expect(env.CHAT_USER_MAX_PER_MINUTE).toBe(CHAT_USER_MAX_PER_MINUTE_CEILING);
      expect(env.CHAT_USER_MAX_PER_DAY).toBe(10);
      expect(env.CHAT_GLOBAL_DAILY_COST_CENTS).toBe(500);
      expect(() =>
        validateEnv({
          ...base,
          CHAT_USER_MAX_PER_MINUTE: String(CHAT_USER_MAX_PER_MINUTE_CEILING + 1),
        }),
      ).toThrow(/CHAT_USER_MAX_PER_MINUTE/);
      expect(() =>
        validateEnv({ ...base, CHAT_USER_MAX_PER_DAY: String(CHAT_USER_MAX_PER_DAY_CEILING + 1) }),
      ).toThrow(/CHAT_USER_MAX_PER_DAY/);
      expect(() => validateEnv({ ...base, CHAT_GLOBAL_DAILY_COST_CENTS: '0' })).toThrow(
        /CHAT_GLOBAL_DAILY_COST_CENTS/,
      );
      expect(() => validateEnv({ ...base, CHAT_MAX_HISTORY_MESSAGES: '9999' })).toThrow(
        /CHAT_MAX_HISTORY_MESSAGES/,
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

  describe('GEMINI_CONTENT_MODEL', () => {
    it('ausente vira gemini-3.5-flash-lite', () => {
      expect(validateEnv({ ...base }).GEMINI_CONTENT_MODEL).toBe('gemini-3.5-flash-lite');
    });
    it('aceita valor customizado', () => {
      expect(
        validateEnv({ ...base, GEMINI_CONTENT_MODEL: 'gemini-3.5-pro' }).GEMINI_CONTENT_MODEL,
      ).toBe('gemini-3.5-pro');
    });
    it('rejeita string vazia citando a variavel', () => {
      expect(() => validateEnv({ ...base, GEMINI_CONTENT_MODEL: '' })).toThrow(
        /GEMINI_CONTENT_MODEL/,
      );
    });
  });

  describe('AI_MAX_TOKENS', () => {
    it('ausente vira 512', () => {
      expect(validateEnv({ ...base }).AI_MAX_TOKENS).toBe(512);
    });
    it.each(['0', 'abc', '10000'])('rejeita %j citando a variavel', (raw) => {
      expect(() => validateEnv({ ...base, AI_MAX_TOKENS: raw })).toThrow(/AI_MAX_TOKENS/);
    });
  });

  describe('AI_TIMEOUT_MS', () => {
    it('ausente vira 20000', () => {
      expect(validateEnv({ ...base }).AI_TIMEOUT_MS).toBe(20000);
    });
    it.each(['500', 'abc', '999999'])('rejeita %j citando a variavel', (raw) => {
      expect(() => validateEnv({ ...base, AI_TIMEOUT_MS: raw })).toThrow(/AI_TIMEOUT_MS/);
    });
  });

  describe('CHAT_MAX_STEPS e CHAT_RUN_TIMEOUT_MS (so baixam o teto tecnico)', () => {
    it('ausentes ficam undefined (vale o teto)', () => {
      const env = validateEnv({ ...base });
      expect(env.CHAT_MAX_STEPS).toBeUndefined();
      expect(env.CHAT_RUN_TIMEOUT_MS).toBeUndefined();
    });
    it('vazias contam como ausentes', () => {
      const env = validateEnv({ ...base, CHAT_MAX_STEPS: '', CHAT_RUN_TIMEOUT_MS: ' ' });
      expect(env.CHAT_MAX_STEPS).toBeUndefined();
      expect(env.CHAT_RUN_TIMEOUT_MS).toBeUndefined();
    });
    it('aceitam o teto e valores abaixo dele', () => {
      const env = validateEnv({
        ...base,
        CHAT_MAX_STEPS: String(CHAT_MAX_STEPS_CEILING),
        CHAT_RUN_TIMEOUT_MS: '5000',
      });
      expect(env.CHAT_MAX_STEPS).toBe(CHAT_MAX_STEPS_CEILING);
      expect(env.CHAT_RUN_TIMEOUT_MS).toBe(5000);
    });
    it.each([String(CHAT_MAX_STEPS_CEILING + 1), '0', '1.5', 'abc'])(
      'CHAT_MAX_STEPS rejeita %j',
      (raw) => {
        expect(() => validateEnv({ ...base, CHAT_MAX_STEPS: raw })).toThrow(/CHAT_MAX_STEPS/);
      },
    );
    it.each([String(CHAT_RUN_TIMEOUT_MS_CEILING + 1), '999', '-1', 'abc'])(
      'CHAT_RUN_TIMEOUT_MS rejeita %j',
      (raw) => {
        expect(() => validateEnv({ ...base, CHAT_RUN_TIMEOUT_MS: raw })).toThrow(
          /CHAT_RUN_TIMEOUT_MS/,
        );
      },
    );
  });

  describe('AI_COST_CEILING_CENTS', () => {
    it('ausente fica undefined (sem teto)', () => {
      expect(validateEnv({ ...base }).AI_COST_CEILING_CENTS).toBeUndefined();
    });
    it('aceita inteiro positivo', () => {
      expect(validateEnv({ ...base, AI_COST_CEILING_CENTS: '500' }).AI_COST_CEILING_CENTS).toBe(
        500,
      );
    });
    it.each(['0', 'abc'])('rejeita %j citando a variavel', (raw) => {
      expect(() => validateEnv({ ...base, AI_COST_CEILING_CENTS: raw })).toThrow(
        /AI_COST_CEILING_CENTS/,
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

  describe('BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS', () => {
    it('ausente vira 3', () => {
      expect(validateEnv({ ...base }).BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS).toBe(3);
    });

    it.each([
      ['1', 1],
      ['7', 7],
      ['30', 30],
    ])('converte %j para %d', (raw, expected) => {
      expect(
        validateEnv({ ...base, BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS: raw })
          .BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS,
      ).toBe(expected);
    });

    it.each(['0', '-1', 'abc', '1.5'])('rejeita %j citando a vari�vel', (raw) => {
      expect(() => validateEnv({ ...base, BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS: raw })).toThrow(
        /BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS/,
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

describe('Stripe (stripe-pagamento-global)', () => {
  it('sem nenhuma variavel Stripe o boot funciona e aplica os padroes', () => {
    const env = validateEnv(base);
    expect(env.STRIPE_SECRET_KEY).toBeUndefined();
    expect(env.STRIPE_CHECKOUT_TTL_MINUTES).toBe(30);
    expect(env.STRIPE_ENABLED_CURRENCIES).toEqual(['brl', 'usd', 'eur']);
    expect(env.STRIPE_TAX_ENABLED).toBe(false);
    expect(env.STRIPE_WEBHOOK_TOLERANCE_SECONDS).toBe(300);
  });

  it('aceita a chave sk_test_ fora de producao', () => {
    expect(validateEnv({ ...base, STRIPE_SECRET_KEY: 'sk_test_abc123' }).STRIPE_SECRET_KEY).toBe(
      'sk_test_abc123',
    );
  });

  it('recusa sk_live_ fora de producao e aceita em producao', () => {
    expect(() => validateEnv({ ...base, STRIPE_SECRET_KEY: 'sk_live_abc123' })).toThrow(
      /STRIPE_SECRET_KEY/,
    );
    expect(() =>
      validateEnv({ ...base, NODE_ENV: 'development', STRIPE_SECRET_KEY: 'sk_live_abc123' }),
    ).toThrow(/sk_live_/);
    expect(
      validateEnv({
        ...base,
        NODE_ENV: 'production',
        STRIPE_SECRET_KEY: 'sk_live_abc123',
        STRIPE_WEBHOOK_SECRET: 'whsec_abc',
      }).STRIPE_SECRET_KEY,
    ).toBe('sk_live_abc123');
  });

  it.each(['pk_test_abc', 'rk_live_abc', 'abc', 'sk_test_'])(
    'rejeita STRIPE_SECRET_KEY %j citando a variavel',
    (key) => {
      expect(() => validateEnv({ ...base, STRIPE_SECRET_KEY: key })).toThrow(/STRIPE_SECRET_KEY/);
    },
  );

  it('string vazia conta como ausente (.env.example traz as chaves vazias)', () => {
    const env = validateEnv({ ...base, STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '' });
    expect(env.STRIPE_SECRET_KEY).toBeUndefined();
    expect(env.STRIPE_WEBHOOK_SECRET).toBeUndefined();
  });

  it('rejeita STRIPE_WEBHOOK_SECRET sem o prefixo whsec_', () => {
    expect(() => validateEnv({ ...base, STRIPE_WEBHOOK_SECRET: 'segredo' })).toThrow(
      /STRIPE_WEBHOOK_SECRET/,
    );
  });

  it.each(['29', '1441', 'abc', '45.5'])('rejeita STRIPE_CHECKOUT_TTL_MINUTES %j', (ttl) => {
    expect(() => validateEnv({ ...base, STRIPE_CHECKOUT_TTL_MINUTES: ttl })).toThrow(
      /STRIPE_CHECKOUT_TTL_MINUTES/,
    );
  });

  it.each([
    ['30', 30],
    ['1440', 1440],
  ])('aceita STRIPE_CHECKOUT_TTL_MINUTES %s', (ttl, expected) => {
    expect(
      validateEnv({ ...base, STRIPE_CHECKOUT_TTL_MINUTES: ttl }).STRIPE_CHECKOUT_TTL_MINUTES,
    ).toBe(expected);
  });

  it('normaliza STRIPE_ENABLED_CURRENCIES (minusculo, sem espacos) e rejeita codigo invalido', () => {
    expect(
      validateEnv({ ...base, STRIPE_ENABLED_CURRENCIES: ' BRL, usd ,JPY' })
        .STRIPE_ENABLED_CURRENCIES,
    ).toEqual(['brl', 'usd', 'jpy']);
    expect(() => validateEnv({ ...base, STRIPE_ENABLED_CURRENCIES: 'brl,dolar' })).toThrow(
      /STRIPE_ENABLED_CURRENCIES/,
    );
  });

  it('STRIPE_TAX_ENABLED so liga com "true"', () => {
    expect(validateEnv({ ...base, STRIPE_TAX_ENABLED: 'true' }).STRIPE_TAX_ENABLED).toBe(true);
    expect(() => validateEnv({ ...base, STRIPE_TAX_ENABLED: 'sim' })).toThrow(/STRIPE_TAX_ENABLED/);
  });

  it('producao com STRIPE_SECRET_KEY e sem STRIPE_WEBHOOK_SECRET falha o boot', () => {
    expect(() =>
      validateEnv({ ...base, NODE_ENV: 'production', STRIPE_SECRET_KEY: 'sk_live_abc' }),
    ).toThrow(/STRIPE_WEBHOOK_SECRET/);
  });

  it('producao com as duas variaveis, ou fora de producao sem o segredo, sobe', () => {
    expect(() =>
      validateEnv({
        ...base,
        NODE_ENV: 'production',
        STRIPE_SECRET_KEY: 'sk_live_abc',
        STRIPE_WEBHOOK_SECRET: 'whsec_abc',
      }),
    ).not.toThrow();
    expect(() => validateEnv({ ...base, STRIPE_SECRET_KEY: 'sk_test_abc' })).not.toThrow();
  });
});

describe('CANVAS_UPLOAD_URL_SECRET (#866)', () => {
  const { CANVAS_UPLOAD_URL_SECRET: _omit, ...withoutSecret } = {
    ...base,
    NODE_ENV: 'production',
  } as Record<string, string>;

  it('é obrigatório em produção e aceita ausente fora dela', () => {
    expect(() => validateEnv(withoutSecret)).toThrow('CANVAS_UPLOAD_URL_SECRET');
    expect(() => validateEnv({ ...withoutSecret, NODE_ENV: 'development' })).not.toThrow();
  });

  it('valor vazio vale como ausente: erro em produção, ok fora dela', () => {
    expect(() => validateEnv({ ...withoutSecret, CANVAS_UPLOAD_URL_SECRET: '' })).toThrow(
      'CANVAS_UPLOAD_URL_SECRET',
    );
    expect(() =>
      validateEnv({ ...withoutSecret, NODE_ENV: 'development', CANVAS_UPLOAD_URL_SECRET: '' }),
    ).not.toThrow();
  });

  it('recusa segredo com menos de 32 caracteres', () => {
    expect(() => validateEnv({ ...withoutSecret, CANVAS_UPLOAD_URL_SECRET: 'curto' })).toThrow();
  });
});
