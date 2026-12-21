import { BadRequestException, type INestApplication } from '@nestjs/common';
import type { IncomingMessage } from 'http';
import { json, urlencoded } from 'express';
import {
  CANVAS_BODY_ENVELOPE_BYTES,
  CANVAS_MAX_DEPTH,
  CANVAS_MAX_DOCUMENT_BYTES,
} from '../modules/canvas/canvas.constants';

export const CANVAS_DESIGNS_BASE_PATH = '/api/v1/canvas/designs';
export const CANVAS_BODY_LIMIT_BYTES = CANVAS_MAX_DOCUMENT_BYTES + CANVAS_BODY_ENVELOPE_BYTES;
/** JSON malformado no corpo: o texto do JSON.parse vem em inglês e pode repetir trechos do que foi enviado. */
export const INVALID_JSON_MESSAGE = 'O corpo da requisição não é um JSON válido';

// Guarda os bytes exatos do corpo (assinatura Ed25519 do Discord, webhooks), como o `rawBody: true` do Nest fazia.
function keepRawBody(req: IncomingMessage, _res: unknown, buf: Buffer): void {
  if (Buffer.isBuffer(buf)) (req as IncomingMessage & { rawBody?: Buffer }).rawBody = buf;
}

// O documento válido tem no máximo CANVAS_MAX_DEPTH níveis; o envelope ({ name, document }) soma um. A folga evita
// recusar por engano, e o teto existe porque o ValidationPipe global (class-transformer) percorre o corpo recursivamente
// ANTES de parseCanvasDocument: um JSON aninhado a dezenas de milhares de níveis, que cabe em 272 KB, estoura a pilha
// (RangeError, 500). Esta checagem custa uma passada linear sobre os bytes.
export const CANVAS_BODY_MAX_NESTING = CANVAS_MAX_DEPTH + 12;

/** Recusa com 400, sem tocar no JSON, um corpo aninhado além de CANVAS_BODY_MAX_NESTING (chaves e colchetes fora de texto). */
function assertShallowJson(buf: Buffer): void {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (const byte of buf) {
    if (inString) {
      if (escaped) escaped = false;
      else if (byte === 0x5c)
        escaped = true; // \
      else if (byte === 0x22) inString = false; // "
    } else if (byte === 0x22) {
      inString = true;
    } else if (byte === 0x7b || byte === 0x5b) {
      // { [
      if (++depth > CANVAS_BODY_MAX_NESTING) {
        throw Object.assign(new Error('Documento aninhado demais'), {
          status: 400,
          type: 'entity.parse.failed',
        });
      }
    } else if (byte === 0x7d || byte === 0x5d) {
      depth--; // } ]
    }
  }
}

const UTF8_CHARSETS: ReadonlySet<string> = new Set(['utf-8', 'utf8']);

/** Só UTF-8: o body-parser aceita qualquer `utf-*` (ex.: utf-16le), e a checagem de aninhamento lê bytes de ASCII. */
function assertUtf8(encoding: string | undefined): void {
  if (encoding !== undefined && !UTF8_CHARSETS.has(encoding.toLowerCase())) {
    throw Object.assign(new Error('Use JSON em UTF-8'), {
      status: 415,
      statusCode: 415,
      expose: true,
      type: 'charset.unsupported',
    });
  }
}

function keepRawBodyOfCanvas(
  req: IncomingMessage,
  res: unknown,
  buf: Buffer,
  encoding?: string,
): void {
  assertUtf8(encoding);
  assertShallowJson(buf);
  keepRawBody(req, res, buf);
}

/**
 * Parsers de corpo da API. O padrão do Express aceita 100 KB, menos que um documento válido do canvas (256 KB), então
 * /canvas/designs ganha um parser maior; o resto da API mantém o padrão (100 KB, json + urlencoded) e o `rawBody`.
 * O Nest precisa subir com `bodyParser: false` (main.ts e e2e): com o parser dele ligado, ele roda antes deste e
 * recusa com 413 o que passa de 100 KB mesmo em /canvas/designs. A ordem aqui importa: o do canvas vem primeiro e o
 * padrão pula corpo já lido.
 */
export function applyBodyParsers(app: INestApplication): void {
  app.use(
    CANVAS_DESIGNS_BASE_PATH,
    json({ limit: CANVAS_BODY_LIMIT_BYTES, verify: keepRawBodyOfCanvas }),
  );
  app.use(json({ verify: keepRawBody }));
  app.use(urlencoded({ extended: true, verify: keepRawBody }));
  app.use(translateJsonSyntaxError);
}

/**
 * O Nest transforma o SyntaxError do body-parser em BadRequestException com o texto original (em inglês, com posição e
 * às vezes trecho do corpo) antes de qualquer filtro. Aqui ele vira um 400 com texto nosso. Só o SyntaxError com
 * `type: 'entity.parse.failed'` muda: erros nossos com o mesmo `type` (canvas aninhado demais), 413 e 415 seguem iguais.
 */
function translateJsonSyntaxError(
  err: unknown,
  _req: unknown,
  _res: unknown,
  next: (err?: unknown) => void,
): void {
  const isJsonSyntax =
    err instanceof SyntaxError && (err as { type?: unknown }).type === 'entity.parse.failed';
  next(isJsonSyntax ? new BadRequestException(INVALID_JSON_MESSAGE) : err);
}
