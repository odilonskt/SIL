import { EgressBlockedError, assertSafeEgressUrl } from './egress-guard';
import { fetchWithTimeout } from './fetch-with-timeout';
import { isAllowedByRobots } from './robots';
import { ResponseTooLargeError } from './safe-fetch';

/**
 * Leitura educada de UMA página pública (extraída do leitor de listagens do monitor; BR-MON-006). Para ao primeiro
 * sinal de bloqueio e nunca contorna nada: `robots.txt` respeitado, `User-Agent` identificado, `egress-guard` em cada
 * salto, redirect só dentro do mesmo host, teto de bytes, 403/429/503 ou desafio de CAPTCHA encerram a leitura. Sem
 * navegador, sem JavaScript, sem cookie, sem rotação de IP.
 */
export type PoliteFailure =
  'ROBOTS_DISALLOW' | 'BLOCKED' | 'HTTP_ERROR' | 'UNSAFE_URL' | 'TOO_LARGE';
export type PoliteResult = { ok: true; body: string } | { ok: false; reason: PoliteFailure };

export interface PoliteOptions {
  /** Token do agente no `robots.txt` (ex.: `SILBot`). */
  agentToken: string;
  userAgent: string;
  maxBytes: number;
  /** Cabeçalho `Accept` e tipos de conteúdo aceitos na resposta. */
  accept: string;
  readableTypes: RegExp;
  /** Prazo TOTAL (robots.txt + página, inclusive a leitura do corpo). Padrão 20 s. */
  deadlineMs?: number;
}

const MAX_REDIRECTS = 3;
const DEFAULT_DEADLINE_MS = 20_000;
const ROBOTS_MAX_BYTES = 500_000;
const CHALLENGE_SNIFF_BYTES = 20_000;
/** Sinais de desafio anti-robô na própria resposta. Achou, PARA: não há tentativa de passar. */
const CHALLENGE =
  /captcha|cf-challenge|cf-chl|just a moment|attention required|verify you are (a )?human|verifique que (voce|você) (e|é) humano/i;
const BLOCKING_STATUS = new Set([403, 429, 503]);
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

class FetchStop extends Error {
  constructor(readonly reason: PoliteFailure) {
    super(reason);
  }
}

export async function politeFetchText(
  pageUrl: string,
  options: PoliteOptions,
): Promise<PoliteResult> {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), options.deadlineMs ?? DEFAULT_DEADLINE_MS);
  (timer as unknown as { unref?: () => void }).unref?.();
  const { signal } = deadline;
  try {
    const url = await assertSafeEgressUrl(pageUrl);
    await assertRobotsAllow(url, options, signal);
    const body = await readPage(url, options, signal);
    if (CHALLENGE.test(body.slice(0, CHALLENGE_SNIFF_BYTES))) {
      return { ok: false, reason: 'BLOCKED' };
    }
    return { ok: true, body };
  } catch (error) {
    if (error instanceof FetchStop) {
      return { ok: false, reason: error.reason };
    }
    if (error instanceof EgressBlockedError) {
      return { ok: false, reason: 'UNSAFE_URL' };
    }
    // O limite duro do transporte pode disparar antes do `readText`: página grande demais não é erro transitório.
    if (error instanceof ResponseTooLargeError) {
      return { ok: false, reason: 'TOO_LARGE' };
    }
    return { ok: false, reason: 'HTTP_ERROR' };
  } finally {
    clearTimeout(timer);
  }
}

async function assertRobotsAllow(
  url: URL,
  options: PoliteOptions,
  signal: AbortSignal,
): Promise<void> {
  let response: Response;
  try {
    response = await get(new URL('/robots.txt', url.origin), options, signal);
  } catch {
    // Não conseguiu ler as regras do site: não lê a página (RFC 9309, indisponível por erro de servidor).
    throw new FetchStop('ROBOTS_DISALLOW');
  }
  if (BLOCKING_STATUS.has(response.status) && response.status !== 503) {
    throw new FetchStop('BLOCKED');
  }
  if (response.status >= 500) {
    throw new FetchStop('ROBOTS_DISALLOW');
  }
  if (response.status >= 400) {
    return; // sem robots.txt: sem regras
  }
  const rules = await readText(response, ROBOTS_MAX_BYTES, signal);
  if (!isAllowedByRobots(rules, `${url.pathname}${url.search}`, options.agentToken)) {
    throw new FetchStop('ROBOTS_DISALLOW');
  }
}

async function readPage(url: URL, options: PoliteOptions, signal: AbortSignal): Promise<string> {
  const response = await get(url, options, signal);
  if (BLOCKING_STATUS.has(response.status)) {
    throw new FetchStop('BLOCKED');
  }
  if (!response.ok) {
    throw new FetchStop('HTTP_ERROR');
  }
  if (!options.readableTypes.test(response.headers.get('content-type') ?? '')) {
    throw new FetchStop('HTTP_ERROR');
  }
  return readText(response, options.maxBytes, signal);
}

/** GET sem seguir redirect sozinho: cada salto passa pelo `egress-guard` e só vale dentro do mesmo site. */
async function get(first: URL, options: PoliteOptions, signal: AbortSignal): Promise<Response> {
  let url = first;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetchWithTimeout(url, {
      redirect: 'manual',
      headers: { 'User-Agent': options.userAgent, Accept: options.accept },
      signal,
      egress: 'public-only',
      // Folga sobre o teto do chamador: o `readText` acusa TOO_LARGE primeiro; este é só o limite duro do transporte.
      maxBytes: Math.max(options.maxBytes, ROBOTS_MAX_BYTES) + 65_536,
    });
    if (!REDIRECT_STATUS.has(response.status)) {
      return response;
    }
    const location = response.headers.get('location');
    void response.body?.cancel();
    const next = location ? new URL(location, url) : null;
    if (next === null || next.host !== first.host) {
      throw new FetchStop('HTTP_ERROR');
    }
    url = await assertSafeEgressUrl(next.toString());
  }
  throw new FetchStop('HTTP_ERROR');
}

/** Lê o corpo até o teto ou até o prazo total (`signal`); passou de um deles, cancela e para. */
async function readText(
  response: Response,
  maxBytes: number,
  signal: AbortSignal,
): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    return '';
  }
  const expired = new Promise<never>((_, reject) => {
    const stop = () => reject(new FetchStop('HTTP_ERROR'));
    if (signal.aborted) {
      stop();
    } else {
      signal.addEventListener('abort', stop, { once: true });
    }
  });
  expired.catch(() => undefined); // sem rejeição solta quando a leitura termina antes do prazo
  const decoder = new TextDecoder('utf-8');
  let received = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), expired]);
      if (done) {
        break;
      }
      received += value.byteLength;
      if (received > maxBytes) {
        throw new FetchStop('TOO_LARGE');
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    throw error;
  }
  return text + decoder.decode();
}
