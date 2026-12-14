import { request as httpsRequest } from 'node:https';
import { LookupFunction, isIP } from 'node:net';
import { Readable, Transform, pipeline } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { EgressBlockedError, egressDns, isBlockedAddress, parseHttpsUrl } from './egress-guard';

/**
 * Transporte de saída para URL que o usuário controla (#808). Diferente do `fetch` global, valida o IP NA CONEXÃO:
 * o `lookup` do socket recusa endereço privado/reservado e o socket conecta no IP que passou, então um host com DNS
 * de TTL zero não consegue trocar de IP entre a validação e a conexão (DNS rebinding). Nunca segue redirect (a
 * resposta 3xx volta como está; quem segue revalida cada salto), só `https`, teto de bytes e prazo total.
 */
export const DEFAULT_MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const LOOKUP_TIMEOUT_MS = 5_000;
const NULL_BODY_STATUS = new Set([101, 204, 205, 304]);

export interface SafeFetchInit {
  method?: string;
  headers?: HeadersInit;
  body?: string | Uint8Array | URLSearchParams | null;
  signal?: AbortSignal | null;
  maxBytes?: number;
  /** Prazo total, inclusive a leitura do corpo. */
  deadlineMs?: number;
}

export class ResponseTooLargeError extends Error {
  constructor() {
    super('Resposta maior que o limite permitido');
    this.name = 'ResponseTooLargeError';
  }
}

/** Resolve e valida no momento da conexão. Qualquer endereço proibido na resposta recusa o host inteiro. */
export const guardedLookup: LookupFunction = (hostname, options, callback) => {
  const timeout = new Promise<never>((_, reject) => {
    const timer = setTimeout(
      () => reject(new EgressBlockedError('DNS demorou demais')),
      LOOKUP_TIMEOUT_MS,
    );
    (timer as unknown as { unref?: () => void }).unref?.();
  });
  Promise.race([egressDns.lookup(hostname), timeout]).then(
    (addresses) => {
      if (addresses.length === 0 || addresses.some((a) => isBlockedAddress(a.address))) {
        callback(
          new EgressBlockedError('endereço privado ou reservado') as NodeJS.ErrnoException,
          '',
        );
        return;
      }
      if (options.all) {
        callback(
          null,
          addresses.map((a) => ({ address: a.address, family: a.family ?? isIP(a.address) })),
        );
        return;
      }
      const [first] = addresses;
      callback(null, first!.address, first!.family ?? isIP(first!.address));
    },
    () => callback(new EgressBlockedError('host não resolve') as NodeJS.ErrnoException, ''),
  );
};

function limitBytes(maxBytes: number): Transform {
  let received = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      if (received > maxBytes) {
        done(new ResponseTooLargeError());
        return;
      }
      done(null, chunk);
    },
  });
}

function decoderFor(encoding: string): Transform | null {
  switch (encoding) {
    case 'gzip':
    case 'x-gzip':
      return createGunzip();
    case 'deflate':
      return createInflate();
    case 'br':
      return createBrotliDecompress();
    default:
      return null;
  }
}

export async function nodeHttpsFetch(input: URL, init: SafeFetchInit = {}): Promise<Response> {
  const url = parseHttpsUrl(input);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // Host em formato de IP não passa pelo `lookup`: valida aqui.
  if (isIP(host) && isBlockedAddress(host)) {
    return Promise.reject(new EgressBlockedError('endereço privado ou reservado'));
  }
  const { body } = init;
  if (
    body !== undefined &&
    body !== null &&
    typeof body !== 'string' &&
    !(body instanceof Uint8Array) &&
    !(body instanceof URLSearchParams)
  ) {
    return Promise.reject(new TypeError('Corpo de requisição não suportado'));
  }

  const startedAt = Date.now();
  return new Promise<Response>((resolve, reject) => {
    let blocked: Error | undefined;
    const lookup: LookupFunction = (hostname, options, callback) =>
      guardedLookup(hostname, options, (err, ...rest) => {
        if (err instanceof EgressBlockedError) {
          blocked = err;
        }
        (callback as (...args: unknown[]) => void)(err, ...rest);
      });

    const headers = new Headers(init.headers);
    if (!headers.has('accept-encoding')) {
      headers.set('accept-encoding', 'gzip, deflate, br');
    }
    const payload = body instanceof URLSearchParams ? body.toString() : body;
    if (body instanceof URLSearchParams && !headers.has('content-type')) {
      headers.set('content-type', 'application/x-www-form-urlencoded;charset=UTF-8');
    }

    const method = (init.method ?? 'GET').toUpperCase();
    const req = httpsRequest(
      url,
      {
        method,
        headers: Object.fromEntries(headers.entries()),
        lookup,
        signal: init.signal ?? undefined,
      },
      (res) => {
        const status = res.statusCode ?? 502;
        // `new Response` lança RangeError fora de 200-599; dentro deste callback isso derrubaria o processo.
        if (status < 200 || status > 599) {
          res.resume();
          reject(new Error(`Status HTTP inválido do servidor: ${status}`));
          return;
        }
        const responseHeaders = new Headers();
        for (const [name, value] of Object.entries(res.headers)) {
          for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
            responseHeaders.append(name, v);
          }
        }
        if (NULL_BODY_STATUS.has(status) || method === 'HEAD') {
          res.resume();
          resolve(new Response(null, { status, headers: responseHeaders }));
          return;
        }
        const decoder = decoderFor(String(res.headers['content-encoding'] ?? '').toLowerCase());
        if (decoder) {
          responseHeaders.delete('content-encoding');
          responseHeaders.delete('content-length');
        }
        const limited = limitBytes(init.maxBytes ?? DEFAULT_MAX_RESPONSE_BYTES);
        const stages = decoder ? [res, decoder, limited] : [res, limited];
        pipeline(stages as [Readable, ...Transform[]], () => undefined);
        // O prazo vale até o corpo terminar: um servidor que goteja bytes não prende a conexão.
        if (init.deadlineMs !== undefined) {
          const timer = setTimeout(
            () => req.destroy(new Error('Tempo limite da resposta excedido')),
            // Prazo absoluto desde o início do pedido: o tempo até os cabeçalhos já conta.
            Math.max(0, init.deadlineMs - (Date.now() - startedAt)),
          );
          (timer as unknown as { unref?: () => void }).unref?.();
          limited.once('close', () => clearTimeout(timer));
        }
        resolve(
          new Response(Readable.toWeb(limited) as unknown as ReadableStream, {
            status,
            statusText: res.statusMessage,
            headers: responseHeaders,
          }),
        );
      },
    );
    // `lookup` recusado chega como erro de socket (às vezes embrulhado): devolve o erro de egress original.
    req.on('error', (error) => reject(blocked ?? error));
    req.end(payload);
  });
}

/** Ponto de troca para os testes (sem rede real). */
export const egressTransport = {
  fetch: (url: URL, init: SafeFetchInit): Promise<Response> => nodeHttpsFetch(url, init),
};
