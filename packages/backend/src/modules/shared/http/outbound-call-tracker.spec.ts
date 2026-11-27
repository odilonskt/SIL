import { fetchWithTimeout } from './fetch-with-timeout';
import { markOutboundCall, trackOutboundCalls } from './outbound-call-tracker';

describe('outbound-call-tracker', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sem chamada externa: called=false, preservando valor e rejeição', async () => {
    await expect(trackOutboundCalls(() => Promise.resolve(1))).resolves.toEqual({
      result: { status: 'fulfilled', value: 1 },
      called: false,
    });
    const err = new Error('x');
    await expect(trackOutboundCalls(() => Promise.reject(err))).resolves.toEqual({
      result: { status: 'rejected', reason: err },
      called: false,
    });
  });

  it('fetchWithTimeout marca a chamada, mesmo quando o fetch falha (rede/timeout)', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('ECONNRESET'));
    const { result, called } = await trackOutboundCalls(async () => {
      await Promise.resolve();
      return fetchWithTimeout('https://example.com');
    });
    expect(called).toBe(true);
    expect(result.status).toBe('rejected');
  });

  it('escopos concorrentes não se contaminam; fora de escopo markOutboundCall é no-op', async () => {
    expect(() => markOutboundCall()).not.toThrow();
    const [a, b] = await Promise.all([
      trackOutboundCalls(async () => {
        await new Promise((r) => setTimeout(r, 5));
        markOutboundCall();
      }),
      trackOutboundCalls(async () => {
        await new Promise((r) => setTimeout(r, 1));
      }),
    ]);
    expect([a.called, b.called]).toEqual([true, false]);
  });
});
