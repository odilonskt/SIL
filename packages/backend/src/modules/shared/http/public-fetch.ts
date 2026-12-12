import { request } from 'node:https';
import { LookupFunction, isIP } from 'node:net';
import { Readable } from 'node:stream';
import {
  EgressBlockedError,
  assertSafeEgressUrl,
  egressDns,
  isBlockedAddress,
} from './egress-guard';
import { resolveFetchTimeoutMs } from './fetch-with-timeout';

/**
 * `fetch` para URL que o usuário controla (alerta de SSRF #19). Diferente de `fetchWithTimeout` (só hosts oficiais),
 * aceita qualquer host público, mas:
 *  - valida a URL antes (`assertSafeEgressUrl`: https, sem credencial, IP público);
 *  - valida o IP de novo NA CONEXÃO (`guardedLookup`): o socket só abre num endereço que passou na checagem, então um
 *    host que troca de IP entre a validação e o connect (DNS rebinding) é recusado;
 *  - nunca segue redirecionamento (devolve o 3xx; quem chama valida o `Location` com o guarda e chama de novo);
 *  - corta a resposta no limite de bytes e no prazo total.
 */
export const MAX_PUBLIC_RESPONSE_BYTES = 5 * 1024 * 1024;

export interface PublicFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
}

/** Resolve o host e recusa qualquer endereço privado/reservado; devolve só endereços já validados ao `connect`. */
export const guardedLookup: LookupFunction = (hostname, options, callback) => {
  egressDns.lookup(hostname).then(
    (addresses) => {
      if (addresses.length === 0 || addresses.some((a) => isBlockedAddress(a.address))) {
        callback(
          new EgressBlockedError('endereço privado ou reservado') as NodeJS.ErrnoException,
          '',
        );
        return;
      }
      const list = addresses.map((a) => ({ address: a.address, family: isIP(a.address) }));
      if (options.all) {
        callback(null, list);
      } else {
        callback(null, list[0].address, list[0].family);
      }
    },
    () => callback(new EgressBlockedError('host não resolve') as NodeJS.ErrnoException, ''),
  );
};

const NULL_BODY_STATUS = new Set([101, 204, 205, 304]);

function httpsFetch(url: URL, init: RequestInit, maxBytes: number): Promise<Response> {
  const headers = new Headers(init.headers);
  let payload: Buffer | undefined;
  const raw = init.body;
  if (raw !== undefined && raw !== null) {
    if (typeof raw === 'string') {
      payload = Buffer.from(raw);
    } else if (raw instanceof URLSearchParams) {
      payload = Buffer.from(raw.toString());
      if (!headers.has('content-type')) {
        headers.set('content-type', 'application/x-www-form-urlencoded;charset=UTF-8');
      }
    } else if (ArrayBuffer.isView(raw)) {
      payload = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
    } else {
      return Promise.reject(new TypeError('Corpo de requisição não suportado'));
    }
    headers.set('content-length', String(payload.length));
  }

  return new Promise<Response>((resolve, reject) => {
    const req = request(
      url,
      {
        method: init.method ?? 'GET',
        headers: Object.fromEntries(headers),
        lookup: guardedLookup,
        signal: init.signal ?? undefined,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status < 200 || status > 599 || Number(res.headers['content-length'] ?? 0) > maxBytes) {
          res.destroy();
          reject(new Error('Resposta recusada: status inválido ou maior que o limite'));
          return;
        }
        const responseHeaders = new Headers();
        for (const [name, value] of Object.entries(res.headers)) {
          for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
            responseHeaders.append(name, item);
          }
        }
        const meta = { status, statusText: res.statusMessage, headers: responseHeaders };
        if (NULL_BODY_STATUS.has(status) || (status >= 300 && status < 400)) {
          res.resume();
          resolve(new Response(null, meta));
          return;
        }
        let received = 0;
        const limited = (Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>).pipeThrough(
          new TransformStream<Uint8Array, Uint8Array>({
            transform(chunk, controller) {
              received += chunk.byteLength;
              if (received > maxBytes) {
                controller.error(new Error('Resposta maior que o limite'));
              } else {
                controller.enqueue(chunk);
              }
            },
          }),
        );
        resolve(new Response(limited, meta));
      },
    );
    req.on('error', reject);
    req.end(payload);
  });
}

/** Ponto de troca para os testes (sem rede real). */
export const publicTransport = {
  fetch: (url: URL, init: RequestInit, maxBytes: number): Promise<Response> =>
    httpsFetch(url, init, maxBytes),
};

export async function fetchPublic(
  input: string | URL,
  init: RequestInit = {},
  options: PublicFetchOptions = {},
): Promise<Response> {
  const url = await assertSafeEgressUrl(String(input));
  const deadline = AbortSignal.timeout(resolveFetchTimeoutMs(options.timeoutMs));
  const signal = init.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
  return publicTransport.fetch(
    url,
    { ...init, redirect: 'manual', signal },
    options.maxBytes ?? MAX_PUBLIC_RESPONSE_BYTES,
  );
}
