import { describeProblems, findGroupProblems } from './group-policy';
import {
  DEFAULT_SEND_POLICY,
  brazilClock,
  effectiveDailyCap,
  isQuietHour,
  randomJitterMs,
} from './send-policy';
import {
  canonicalGroupId,
  isValidChannelAuth,
  isValidCredential,
  parseZapiCredential,
} from './zapi-credential';
import { ZapiGroupInfo } from './zapi.types';

const group: ZapiGroupInfo = {
  groupId: '120363019502650977@g.us',
  subject: 'Ofertas',
  botIsAdmin: true,
  adminOnlyMessages: true,
};

describe('canonicalGroupId (só grupos, forma única)', () => {
  it.each([
    ['120363019502650977', '120363019502650977@g.us'],
    ['120363019502650977@g.us', '120363019502650977@g.us'],
    ['5531999990000-1587000000', '5531999990000-1587000000@g.us'],
    ['5531999990000-1587000000@g.us', '5531999990000-1587000000@g.us'],
  ])('aceita %s e devolve a forma canônica', (input, expected) => {
    expect(canonicalGroupId(input)).toBe(expected);
  });

  it.each([
    '5531999990000@s.whatsapp.net',
    '5531999990000@lid',
    '120363019502650977@newsletter',
    '120363019502650977@broadcast',
    '120363019502650977@g.us@s.whatsapp.net',
    '5531999990000-abc@g.us',
    '5531999990000-1587000000-1@g.us',
    '../x',
    'abc',
    '1234',
    '',
  ])('recusa %s', (input) => {
    expect(canonicalGroupId(input)).toBeNull();
  });

  it('recusa valores que não são texto', () => {
    expect(canonicalGroupId(12345678)).toBeNull();
    expect(canonicalGroupId(undefined)).toBeNull();
  });
});

describe('findGroupProblems (regra verificada no WhatsApp)', () => {
  it('aprova grupo com número admin e só-admin-fala', () => {
    expect(findGroupProblems(group)).toEqual([]);
  });

  it('grupo ausente é GROUP_NOT_FOUND', () => {
    expect(findGroupProblems(undefined)).toEqual(['GROUP_NOT_FOUND']);
  });

  it('número sem admin é BOT_NOT_ADMIN', () => {
    expect(findGroupProblems({ ...group, botIsAdmin: false })).toEqual(['BOT_NOT_ADMIN']);
  });

  it('grupo em que todos falam é GROUP_NOT_ADMIN_ONLY', () => {
    expect(findGroupProblems({ ...group, adminOnlyMessages: false })).toEqual([
      'GROUP_NOT_ADMIN_ONLY',
    ]);
  });

  it('acumula os dois problemas e descreve cada um', () => {
    const problems = findGroupProblems({ ...group, botIsAdmin: false, adminOnlyMessages: false });
    expect(problems).toEqual(['BOT_NOT_ADMIN', 'GROUP_NOT_ADMIN_ONLY']);
    expect(describeProblems(problems)).toEqual([
      { code: 'BOT_NOT_ADMIN', message: expect.stringContaining('administrador') },
      { code: 'GROUP_NOT_ADMIN_ONLY', message: expect.stringContaining('apenas administradores') },
    ]);
  });

  it('só `true` de verdade vale (nada de valor truthy)', () => {
    const loose = {
      ...group,
      botIsAdmin: 'true',
      adminOnlyMessages: 1,
    } as unknown as ZapiGroupInfo;
    expect(findGroupProblems(loose)).toHaveLength(2);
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

describe('credencial do canal', () => {
  const auth = { channelId: '01A1F010D9C572D689572F5FED92B031' };
  const full = {
    ...auth,
    groupId: '120363019502650977@g.us',
    verifiedAt: '2026-11-18T12:00:00Z',
  };

  it('aceita id de canal válido', () => {
    expect(isValidChannelAuth(auth)).toBe(true);
  });

  it.each(['../x', 'abc/def', 'a b c d e f g h', 'abc?x=1abcdefgh'])(
    'recusa id de canal com caracteres de caminho: %s',
    (bad) => {
      expect(isValidChannelAuth({ ...auth, channelId: bad })).toBe(false);
    },
  );

  it('recusa credencial cujo grupo não está na forma canônica', () => {
    expect(isValidCredential({ ...full, groupId: '120363019502650977' })).toBe(false);
    expect(isValidCredential({ ...full, groupId: '../x' })).toBe(false);
  });

  it('exige verifiedAt, não a antiga declaração', () => {
    const { verifiedAt: _omit, ...withoutVerification } = full;
    expect(isValidCredential(withoutVerification)).toBe(false);
    expect(isValidCredential({ ...full, verifiedAt: '' })).toBe(false);
  });

  it('parseZapiCredential: JSON ruim, incompleto ou sem verifiedAt vira null', () => {
    expect(parseZapiCredential('nao-json')).toBeNull();
    expect(parseZapiCredential('{}')).toBeNull();
    expect(
      parseZapiCredential(JSON.stringify({ ...full, verifiedAt: undefined, adminDeclaredAt: 'x' })),
    ).toBeNull();
  });

  it('parseZapiCredential aceita a credencial completa', () => {
    expect(parseZapiCredential(JSON.stringify(full))).toEqual(full);
  });
});
