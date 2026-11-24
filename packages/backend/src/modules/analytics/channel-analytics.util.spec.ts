import { classifyBrowser, classifyDevice, periodDays, periodStart } from './channel-analytics.util';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID_PHONE =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const ANDROID_TABLET =
  'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const WIN_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const WIN_EDGE = `${WIN_CHROME} Edg/120.0.0.0`;
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0';

describe('classifyDevice', () => {
  it.each([
    [IPHONE, 'mobile'],
    [IPAD, 'tablet'],
    [ANDROID_PHONE, 'mobile'],
    [ANDROID_TABLET, 'tablet'],
    [WIN_CHROME, 'desktop'],
    [MAC_SAFARI, 'desktop'],
    [FIREFOX, 'desktop'],
    ['algo-desconhecido/1.0', 'other'],
    [null, 'other'],
    [undefined, 'other'],
    ['', 'other'],
  ])('%s -> %s', (ua, expected) => {
    expect(classifyDevice(ua)).toBe(expected);
  });
});

describe('classifyBrowser', () => {
  it.each([
    [WIN_EDGE, 'Edge'],
    [WIN_CHROME, 'Chrome'],
    [ANDROID_PHONE, 'Chrome'],
    [MAC_SAFARI, 'Safari'],
    [IPHONE, 'Safari'],
    [FIREFOX, 'Firefox'],
    [`${WIN_CHROME} OPR/105.0.0.0`, 'Opera'],
    [`${ANDROID_PHONE} SamsungBrowser/23.0`, 'Samsung Internet'],
    ['algo-desconhecido/1.0', 'Other'],
    [null, 'Other'],
  ])('%s -> %s', (ua, expected) => {
    expect(classifyBrowser(ua)).toBe(expected);
  });
});

describe('período', () => {
  it('weekly = 7 dias e monthly = 30 dias', () => {
    expect(periodDays('weekly')).toBe(7);
    expect(periodDays('monthly')).toBe(30);
  });

  it('periodStart recua exatamente os dias do período', () => {
    const now = new Date('2026-11-14T12:00:00.000Z');
    expect(periodStart('weekly', now).toISOString()).toBe('2026-11-07T12:00:00.000Z');
    expect(periodStart('monthly', now).toISOString()).toBe('2026-10-15T12:00:00.000Z');
  });
});
