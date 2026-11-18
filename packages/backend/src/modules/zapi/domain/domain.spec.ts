import { describeProblems, findGroupProblems } from './group-eligibility';
import {
  DEFAULT_SEND_POLICY,
  brazilClock,
  effectiveDailyCap,
  isQuietHour,
  randomJitterMs,
} from './send-policy';
import { isValidGroupId, isValidInstanceAuth, parseZapiCredential } from './zapi-credential';
import { ZapiGroupMetadata } from './zapi.types';

const BOT = '5531999990000';
const group = (over: Partial<ZapiGroupMetadata> = {}): ZapiGroupMetadata => ({
  phone: '120363019502650977-group',
  subject: 'Ofertas',
  adminOnlyMessage: true,
  participants: [
    { phone: BOT, isAdmin: true, isSuperAdmin: false },
    { phone: '5511888888888', isAdmin: false, isSuperAdmin: false },
  ],
  ...over,
});

describe('findGroupProblems (bot admin + só admin fala)', () => {
  it('aprova quando o bot é admin e só admins falam', () => {
    expect(findGroupProblems(group(), BOT)).toEqual([]);
  });

  it('aceita o criador do grupo (superadmin) como admin', () => {
    const meta = group({ participants: [{ phone: BOT, isAdmin: false, isSuperAdmin: true }] });
    expect(findGroupProblems(meta, BOT)).toEqual([]);
  });

  it('recusa bot fora do grupo', () => {
    expect(findGroupProblems(group({ participants: [] }), BOT)).toEqual(['BOT_NOT_IN_GROUP']);
  });

  it('recusa bot que não é admin', () => {
    const meta = group({ participants: [{ phone: BOT, isAdmin: false, isSuperAdmin: false }] });
    expect(findGroupProblems(meta, BOT)).toEqual(['BOT_NOT_ADMIN']);
  });

  it('recusa grupo onde todos podem falar', () => {
    expect(findGroupProblems(group({ adminOnlyMessage: false }), BOT)).toEqual([
      'GROUP_NOT_ADMIN_ONLY',
    ]);
  });

  it('acumula os problemas e traduz em mensagens', () => {
    const meta = group({
      adminOnlyMessage: false,
      participants: [{ phone: BOT, isAdmin: false, isSuperAdmin: false }],
    });
    const problems = findGroupProblems(meta, BOT);
    expect(problems).toEqual(['BOT_NOT_ADMIN', 'GROUP_NOT_ADMIN_ONLY']);
    expect(describeProblems(problems)).toHaveLength(2);
  });

  it('telefone vazio de participante nunca casa com o bot', () => {
    const meta = group({ participants: [{ phone: '', isAdmin: true, isSuperAdmin: true }] });
    expect(findGroupProblems(meta, '')).toEqual(['BOT_NOT_IN_GROUP']);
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

describe('credencial', () => {
  const auth = {
    instanceId: '3C1A2B3C4D5E6F',
    token: 'A1B2C3D4E5F6A7B8',
    clientToken: 'Fabc123456',
  };

  it('aceita formatos válidos', () => {
    expect(isValidInstanceAuth(auth)).toBe(true);
    expect(isValidGroupId('120363019502650977-group')).toBe(true);
    expect(isValidGroupId('5511999999999-1588721491-group')).toBe(true);
  });

  it.each(['../x', 'abc/def', 'a b c d e f g h', 'abc?x=1abcdefgh'])(
    'recusa id/token com caracteres de caminho: %s',
    (bad) => {
      expect(isValidInstanceAuth({ ...auth, instanceId: bad })).toBe(false);
      expect(isValidInstanceAuth({ ...auth, token: bad })).toBe(false);
    },
  );

  it('recusa id de grupo que não é de grupo', () => {
    expect(isValidGroupId('5511999999999')).toBe(false);
    expect(isValidGroupId('../120363019502650977-group')).toBe(false);
  });

  it('parseZapiCredential devolve null para JSON ruim ou incompleto', () => {
    expect(parseZapiCredential('nao-json')).toBeNull();
    expect(parseZapiCredential('{}')).toBeNull();
    expect(
      parseZapiCredential(JSON.stringify({ ...auth, groupId: '120363019502650977-group' })),
    ).toBeNull();
  });

  it('parseZapiCredential aceita a credencial completa', () => {
    const full = { ...auth, groupId: '120363019502650977-group', botPhone: BOT };
    expect(parseZapiCredential(JSON.stringify(full))).toEqual(full);
  });
});
