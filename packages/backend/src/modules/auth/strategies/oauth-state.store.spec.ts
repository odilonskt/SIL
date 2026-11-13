import { OAuthStateStore } from './oauth-state.store';

// fix-oauth-account-takeover: o `state`/verifier do PKCE precisa ficar
// amarrado ao navegador que INICIOU o fluxo (cookie httpOnly), não a um
// identificador qualquer — do contrário não protege contra login CSRF (ver
// design.md Decisão 3). `passport-oauth2` chama `store`/`verify` com
// aridade variável (lib/strategy.js:218-222, 289-297): sem PKCE,
// `store(req, state, meta, cb)` e `verify` devolve `true`; com PKCE,
// `store(req, verifier, state, meta, cb)` e `verify` devolve o verifier.

type Cb = (...args: unknown[]) => void;

function fakeReq(cookies: Record<string, string> = {}) {
  const res = { cookie: jest.fn(), clearCookie: jest.fn() };
  return { cookies, res } as unknown as { cookies: Record<string, string>; res: typeof res };
}

describe('OAuthStateStore — sem PKCE (Meta)', () => {
  const store = new OAuthStateStore({ provider: 'meta', pkce: false, secure: true });

  it('tem a aridade exigida pelo passport-oauth2 para o modo sem PKCE', () => {
    expect(store.store.length).toBe(4); // (req, state, meta, callback)
    expect(store.verify.length).toBe(3); // (req, providedState, callback)
  });

  it('store grava um cookie httpOnly/secure/sameSite=lax e entrega o state gerado', (done) => {
    const req = fakeReq();
    (store.store as Cb)(req, undefined, undefined, (err: Error | null, state: string) => {
      expect(err).toBeNull();
      expect(typeof state).toBe('string');
      expect(state.length).toBeGreaterThan(16);
      expect(req.res.cookie).toHaveBeenCalledWith(
        'oauth_tx_meta',
        expect.any(String),
        expect.objectContaining({
          httpOnly: true,
          secure: true,
          sameSite: 'lax',
          path: '/api/v1/auth',
        }),
      );
      done();
    });
  });

  it('verify aceita o state correto, devolve true (não string) e apaga o cookie', (done) => {
    const storeReq = fakeReq();
    (store.store as Cb)(storeReq, undefined, undefined, (_err: Error | null, state: string) => {
      const cookieValue = storeReq.res.cookie.mock.calls[0][1] as string;
      const verifyReq = fakeReq({ oauth_tx_meta: cookieValue });

      store.verify(verifyReq as never, state, (err: Error | null, ok: unknown) => {
        expect(err).toBeNull();
        expect(ok).toBe(true);
        expect(verifyReq.res.clearCookie).toHaveBeenCalledWith('oauth_tx_meta', expect.anything());
        done();
      });
    });
  });

  it('recusa sem cookie (callback não indica sucesso)', (done) => {
    const req = fakeReq();
    store.verify(req as never, 'qualquer-state', (err: Error | null, ok: unknown) => {
      expect(err).toBeNull();
      expect(ok).toBeFalsy();
      done();
    });
  });

  it('recusa quando o state da query não bate com o do cookie', (done) => {
    const storeReq = fakeReq();
    (store.store as Cb)(storeReq, undefined, undefined, () => {
      const cookieValue = storeReq.res.cookie.mock.calls[0][1] as string;
      const verifyReq = fakeReq({ oauth_tx_meta: cookieValue });

      store.verify(
        verifyReq as never,
        'state-totalmente-diferente',
        (_err: Error | null, ok: unknown) => {
          expect(ok).toBeFalsy();
          done();
        },
      );
    });
  });
});

describe('OAuthStateStore — com PKCE (Google/Microsoft)', () => {
  const store = new OAuthStateStore({ provider: 'google', pkce: true, secure: false });

  it('tem a aridade exigida pelo passport-oauth2 para o modo PKCE', () => {
    expect(store.store.length).toBe(5); // (req, verifier, state, meta, callback)
    expect(store.verify.length).toBe(3);
  });

  it('verify devolve o verifier (string), não um booleano, quando o par bate', (done) => {
    const storeReq = fakeReq();
    (store.store as Cb)(
      storeReq,
      'pkce-verifier-xyz',
      undefined,
      undefined,
      (_err: Error | null, state: string) => {
        const cookieValue = storeReq.res.cookie.mock.calls[0][1] as string;
        const verifyReq = fakeReq({ oauth_tx_google: cookieValue });

        store.verify(verifyReq as never, state, (err: Error | null, verifier: unknown) => {
          expect(err).toBeNull();
          expect(verifier).toBe('pkce-verifier-xyz');
          done();
        });
      },
    );
  });

  it('cada chamada a store gera um state diferente (sem reuso de nonce)', (done) => {
    const reqA = fakeReq();
    const reqB = fakeReq();
    (store.store as Cb)(reqA, 'v1', undefined, undefined, (_e1: Error | null, stateA: string) => {
      (store.store as Cb)(reqB, 'v2', undefined, undefined, (_e2: Error | null, stateB: string) => {
        expect(stateA).not.toBe(stateB);
        done();
      });
    });
  });
});
