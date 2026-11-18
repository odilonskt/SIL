import { describeProblems, findDeclarationProblems } from './group-eligibility';
import {
  DEFAULT_SEND_POLICY,
  brazilClock,
  effectiveDailyCap,
  isQuietHour,
  randomJitterMs,
} from './send-policy';
import { isValidChannelAuth, isValidGroupId, parseZapiCredential } from './zapi-credential';

describe('findDeclarationProblems (bot admin + só admin fala, por declaração)', () => {
  it('aprova quando o cliente declara as duas condições', () => {
    expect(findDeclarationProblems({ botIsAdmin: true, adminOnlyMessages: true })).toEqual([]);
  });

  it('recusa cada condição não declarada e acumula', () => {
    expect(findDeclarationProblems({ botIsAdmin: false, adminOnlyMessages: true })).toEqual([
      'BOT_NOT_ADMIN_DECLARED',
    ]);
    expect(findDeclarationProblems({ botIsAdmin: true, adminOnlyMessages: false })).toEqual([
      'GROUP_NOT_ADMIN_ONLY_DECLARED',
    ]);
    const both = findDeclarationProblems({ botIsAdmin: false, adminOnlyMessages: false });
    expect(both).toHaveLength(2);
    expect(describeProblems(both)).toHaveLength(2);
  });

  it('só `true` de verdade vale (nada de valor truthy)', () => {
    const loose = { botIsAdmin: 'true', adminOnlyMessages: 1 } as never;
    expect(findDeclarationProblems(loose)).toHaveLength(2);
  });
});

describe('isQuietHour', () => {
  const policy = DEFAULT_SEND_POLICY; // 22h às 7h

  it.each([22, 23, 0, 3, 6])('%ih está no silêncio', (hour) => {
    expect(isQuietHour(hour, policy)).toBe(true);
  });

  it.each([7, 8, 12, 21])('%ih está liberado', (hour) => {
    expect(isQuietHour(hour, policy)).toBe(false);
  });

  it('janela sem atravessar a meia-noite', () => {
    const p = { ...policy, quietStartHour: 1, quietEndHour: 5 };
    expect(isQuietHour(2, p)).toBe(true);
    expect(isQuietHour(5, p)).toBe(false);
  });

  it('início igual ao fim desliga o silêncio', () => {
    expect(isQuietHour(3, { ...policy, quietStartHour: 4, quietEndHour: 4 })).toBe(false);
  });
});

describe('brazilClock', () => {
  it('usa o dia e a hora de Brasília, não os do servidor', () => {
    // 02:30 UTC de 19/11 = 23:30 de 18/11 em Brasília (UTC-3).
    expect(brazilClock(new Date('2026-11-19T02:30:00Z'))).toEqual({ day: '2026-11-18', hour: 23 });
  });
});

describe('effectiveDailyCap (aquecimento)', () => {
  const now = new Date('2026-11-18T15:00:00Z');
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

  it('número novo é limitado a warmupDailyLimit', () => {
    expect(effectiveDailyCap(100, null, now, DEFAULT_SEND_POLICY)).toBe(10);
    expect(effectiveDailyCap(100, daysAgo(1), now, DEFAULT_SEND_POLICY)).toBe(10);
  });

  it('o plano menor que o aquecimento prevalece', () => {
    expect(effectiveDailyCap(5, daysAgo(1), now, DEFAULT_SEND_POLICY)).toBe(5);
  });

  it('depois do aquecimento vale o teto do plano', () => {
    expect(effectiveDailyCap(100, daysAgo(4), now, DEFAULT_SEND_POLICY)).toBe(100);
  });
});

describe('randomJitterMs', () => {
  it('fica entre 0 e o jitter configurado', () => {
    expect(randomJitterMs(DEFAULT_SEND_POLICY, () => 0)).toBe(0);
    expect(randomJitterMs(DEFAULT_SEND_POLICY, () => 0.999)).toBeLessThan(60_000);
  });
});

describe('credencial do Omni', () => {
  const auth = {
    channelId: '01A1F010D9C572D689572F5FED92B031',
    secretKey: 'sk_live-0123456789abcdef',
  };
  const full = {
    ...auth,
    groupId: '120363019502650977-group',
    adminDeclaredAt: '2026-11-18T12:00:00Z',
  };

  it('aceita formatos válidos', () => {
    expect(isValidChannelAuth(auth)).toBe(true);
    expect(isValidGroupId('120363019502650977-group')).toBe(true);
  });

  it.each(['../x', 'abc/def', 'a b c d e f g h', 'abc?x=1abcdefgh'])(
    'recusa id de canal com caracteres de caminho: %s',
    (bad) => {
      expect(isValidChannelAuth({ ...auth, channelId: bad })).toBe(false);
    },
  );

  it('recusa Secret Key com espaço ou quebra de linha (injeção de cabeçalho)', () => {
    expect(isValidChannelAuth({ ...auth, secretKey: 'abc def ghi jkl mno pqr' })).toBe(false);
    expect(isValidChannelAuth({ ...auth, secretKey: 'abcdefghijklmnop\r\nX-Evil: 1' })).toBe(false);
  });

  it('recusa id de grupo com caracteres perigosos', () => {
    expect(isValidGroupId('../x')).toBe(false);
    expect(isValidGroupId('a b')).toBe(false);
  });

  it('parseZapiCredential: JSON ruim, incompleto ou sem a declaração vira null', () => {
    expect(parseZapiCredential('nao-json')).toBeNull();
    expect(parseZapiCredential('{}')).toBeNull();
    const { adminDeclaredAt: _omit, ...withoutDeclaration } = full;
    expect(parseZapiCredential(JSON.stringify(withoutDeclaration))).toBeNull();
  });

  it('parseZapiCredential aceita a credencial completa', () => {
    expect(parseZapiCredential(JSON.stringify(full))).toEqual(full);
  });
});
