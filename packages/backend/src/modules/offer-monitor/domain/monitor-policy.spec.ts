import { DEFAULT_SEND_POLICY } from '../../zapi/domain/send-policy';
import {
  DEFAULT_MONITOR_POLICY,
  checkInterval,
  intervalFloorSeconds,
  isInsideWindow,
  isTickDue,
  publishHold,
} from './monitor-policy';

const send = DEFAULT_SEND_POLICY;
const policy = DEFAULT_MONITOR_POLICY;

describe('intervalFloorSeconds (piso anti-banimento do intervalo)', () => {
  it('WhatsApp com os padrões: max(90+60, 3600/10) = 360 s', () => {
    expect(intervalFloorSeconds('WHATSAPP', send, policy)).toBe(360);
  });

  it('"a cada 5 min" (300 s) fica abaixo do piso do WhatsApp: 12 envios/h estourariam o teto de 10/h', () => {
    const floor = intervalFloorSeconds('WHATSAPP', send, policy);
    expect(checkInterval(300, floor)).toEqual({ ok: false, floorSeconds: 360 });
  });

  it('o piso acompanha o teto por hora do ambiente (6/h => 600 s)', () => {
    expect(intervalFloorSeconds('WHATSAPP', { ...send, hourlyCapPerChannel: 6 }, policy)).toBe(600);
  });

  it('com teto alto, manda o intervalo mínimo + variação (60/h => max(150, 60) = 150 s)', () => {
    expect(intervalFloorSeconds('WHATSAPP', { ...send, hourlyCapPerChannel: 60 }, policy)).toBe(
      150,
    );
  });

  it('destino que não é WhatsApp usa o piso próprio do monitor', () => {
    expect(intervalFloorSeconds('OTHER', send, policy)).toBe(policy.minIntervalSeconds);
  });
});

describe('checkInterval', () => {
  it('aceita no piso e acima, recusa abaixo, fração, NaN e negativo', () => {
    expect(checkInterval(360, 360)).toEqual({ ok: true });
    expect(checkInterval(900, 360)).toEqual({ ok: true });
    expect(checkInterval(359, 360).ok).toBe(false);
    expect(checkInterval(360.5, 360).ok).toBe(false);
    expect(checkInterval(Number.NaN, 360).ok).toBe(false);
    expect(checkInterval(-1, 360).ok).toBe(false);
  });
});

describe('isInsideWindow', () => {
  it('janela simples: início inclusive, fim exclusive', () => {
    expect(isInsideWindow(8, 8, 22)).toBe(true);
    expect(isInsideWindow(21, 8, 22)).toBe(true);
    expect(isInsideWindow(22, 8, 22)).toBe(false);
    expect(isInsideWindow(7, 8, 22)).toBe(false);
  });

  it('janela que atravessa a meia-noite', () => {
    expect(isInsideWindow(23, 20, 4)).toBe(true);
    expect(isInsideWindow(3, 20, 4)).toBe(true);
    expect(isInsideWindow(4, 20, 4)).toBe(false);
    expect(isInsideWindow(12, 20, 4)).toBe(false);
  });

  it('início = fim vale o dia todo', () => {
    expect(isInsideWindow(0, 0, 0)).toBe(true);
    expect(isInsideWindow(13, 6, 6)).toBe(true);
  });
});

/** Brasília é UTC-3 o ano todo (sem horário de verão desde 2019): `hour` é a hora local. */
const at = (hour: number) => new Date(Date.UTC(2026, 10, 18, hour + 3, 30));

describe('publishHold (janela do usuário cortada pelo silêncio noturno)', () => {
  const window = { startHour: 8, endHour: 23 };

  it('22h30 em janela até 23h: o silêncio das 22h corta quando o destino é WhatsApp', () => {
    expect(publishHold(at(22), window, 'WHATSAPP', send)).toBe('QUIET_HOURS');
  });

  it('o mesmo horário em Telegram/Discord publica (o silêncio é do WhatsApp)', () => {
    expect(publishHold(at(22), window, 'OTHER', send)).toBeNull();
  });

  it('fora da janela do usuário segura, e a janela vem antes do silêncio', () => {
    expect(publishHold(at(6), window, 'WHATSAPP', send)).toBe('OUTSIDE_WINDOW');
    expect(publishHold(at(6), window, 'OTHER', send)).toBe('OUTSIDE_WINDOW');
  });

  it('dentro da janela e fora do silêncio publica', () => {
    expect(publishHold(at(10), window, 'WHATSAPP', send)).toBeNull();
  });
});

describe('isTickDue', () => {
  const now = new Date('2026-11-18T15:00:00Z');

  it('nunca rodou => venceu', () => {
    expect(isTickDue(null, 360, now)).toBe(true);
  });

  it('só vence quando o intervalo completo passou', () => {
    expect(isTickDue(new Date('2026-11-18T14:54:01Z'), 360, now)).toBe(false);
    expect(isTickDue(new Date('2026-11-18T14:54:00Z'), 360, now)).toBe(true);
  });
});
