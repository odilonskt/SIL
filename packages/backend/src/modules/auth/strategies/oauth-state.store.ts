import { randomBytes } from 'crypto';
import { timingSafeStringEqual } from '../../shared/crypto/timing-safe-equal';

export type OAuthProviderKey = 'google' | 'microsoft' | 'meta';

export interface OAuthStateStoreOptions {
  provider: OAuthProviderKey;
  // true liga o par state+verifier do PKCE (Google e Microsoft); false guarda
  // só o state (Meta — não confirmamos na documentação oficial que o fluxo
  // dela aceite PKCE, ver proposal.md).
  pkce: boolean;
  secure: boolean;
  cookieTtlMs?: number;
}

type StoreCallback = (err: Error | null, handle?: string) => void;
type VerifyCallback = (err: Error | null, okOrVerifier?: boolean | string, state?: unknown) => void;

interface CookieJar {
  cookie: (name: string, value: string, options: Record<string, unknown>) => void;
  clearCookie: (name: string, options: Record<string, unknown>) => void;
}

interface RequestWithRes {
  res?: CookieJar;
  cookies?: Record<string, string>;
}

const DEFAULT_TTL_MS = 10 * 60 * 1000;
const COOKIE_PATH = '/api/v1/auth';

interface StoredPayload {
  s: string;
  v?: string;
}

/**
 * State store do `passport-oauth2` para Google, Microsoft e Meta: guarda o
 * `state` (e o verifier do PKCE, quando houver) num cookie `httpOnly`
 * amarrado ao navegador que INICIOU o fluxo — nunca num identificador
 * genérico no Redis, que não protegeria contra login CSRF (o atacante
 * também teria um identificador válido para o fluxo dele; ver design.md
 * Decisão 3).
 *
 * `passport-oauth2` (`lib/strategy.js:218-222`, `289-297`) chama `store`/
 * `verify` com aridade variável e decide o que fazer pelo `.length` da
 * função: sem PKCE, `store(req, state, meta, cb)` e `verify` devolve `true`
 * no sucesso; com PKCE, `store(req, verifier, state, meta, cb)` e `verify`
 * devolve o verifier (string) no sucesso. `verify` é sempre
 * `verify(req, providedState, cb)` (aridade 3), independente do PKCE.
 */
export class OAuthStateStore {
  private readonly cookieName: string;
  private readonly ttlMs: number;

  readonly store: (...args: never[]) => void;
  readonly verify: (req: RequestWithRes, providedState: string, callback: VerifyCallback) => void;

  constructor(private readonly options: OAuthStateStoreOptions) {
    this.cookieName = `oauth_tx_${options.provider}`;
    this.ttlMs = options.cookieTtlMs ?? DEFAULT_TTL_MS;

    // A aridade de `store` PRECISA bater exatamente com o que o passport
    // espera para cada modo — é por isso que são duas funções com listas de
    // parâmetros diferentes, e não uma função com parâmetros opcionais
    // (parâmetro opcional do TS não reduz o `.length` em tempo de execução).
    this.store = (options.pkce
      ? (
          req: RequestWithRes,
          verifier: string,
          _state: unknown,
          _meta: unknown,
          callback: StoreCallback,
        ) => this.doStore(req, callback, verifier)
      : (req: RequestWithRes, _state: unknown, _meta: unknown, callback: StoreCallback) =>
          this.doStore(req, callback)) as unknown as (...args: never[]) => void;

    this.verify = (req, providedState, callback) => this.doVerify(req, providedState, callback);
  }

  private cookieOptions(): Record<string, unknown> {
    return {
      httpOnly: true,
      secure: this.options.secure,
      // O callback é uma navegação de topo vindo do provedor (outro site);
      // `sameSite: 'strict'` não enviaria o cookie de volta.
      sameSite: 'lax',
      path: COOKIE_PATH,
      maxAge: this.ttlMs,
    };
  }

  private doStore(req: RequestWithRes, callback: StoreCallback, verifier?: string): void {
    const res = req.res;
    if (!res) {
      callback(new Error('OAuthStateStore requer acesso a `req.res` (Express)'));
      return;
    }

    const state = randomBytes(24).toString('base64url');
    const payload: StoredPayload = verifier ? { s: state, v: verifier } : { s: state };
    res.cookie(this.cookieName, JSON.stringify(payload), this.cookieOptions());
    callback(null, state);
  }

  private doVerify(req: RequestWithRes, providedState: string, callback: VerifyCallback): void {
    const raw = req.cookies?.[this.cookieName];
    const res = req.res;

    if (!raw || typeof providedState !== 'string') {
      callback(null, false);
      return;
    }

    let parsed: StoredPayload | undefined;
    try {
      parsed = JSON.parse(raw);
    } catch {
      res?.clearCookie(this.cookieName, { path: COOKIE_PATH });
      callback(null, false);
      return;
    }

    // De uso único: o cookie some tanto no sucesso quanto na falha, pra não
    // sobrar um `state` válido reaproveitável numa segunda tentativa.
    res?.clearCookie(this.cookieName, { path: COOKIE_PATH });

    if (!parsed?.s || !timingSafeStringEqual(parsed.s, providedState)) {
      callback(null, false);
      return;
    }

    callback(null, parsed.v ?? true);
  }
}
