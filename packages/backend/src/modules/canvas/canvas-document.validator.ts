import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { ValidationError, validate } from 'class-validator';
import {
  CANVAS_FORBIDDEN_KEYS,
  CANVAS_INVALID_CODE,
  CANVAS_MAX_DEPTH,
  CANVAS_MAX_DOCUMENT_BYTES,
  CANVAS_MAX_NODES,
  CANVAS_TOO_LARGE_CODE,
} from './canvas.constants';
import { CanvasDocumentDto } from './dto/canvas-document.dto';

interface CanvasErrorDetail {
  path: string;
  rules: string[];
}

type Precheck = 'ok' | 'invalid' | 'too_large';

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(CANVAS_FORBIDDEN_KEYS);
// Propriedade que não existe no contrato: o nome vem do cliente, então não volta na resposta.
const UNKNOWN_PROPERTY_RULE = 'whitelistValidation';
const UNKNOWN_PROPERTY_PATH = '*';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Pré-checagem barata, iterativa e com orçamento, antes de serializar ou transformar qualquer coisa.
 * Só aceita o que JSON.parse produz (objeto simples, lista, texto, número finito, booleano, null), recusa chaves de
 * poluição de protótipo e para no primeiro estouro de profundidade, de nós ou de bytes. O custo fica limitado por
 * CANVAS_MAX_NODES e CANVAS_MAX_DOCUMENT_BYTES, não pelo tamanho da entrada.
 */
function precheck(root: Record<string, unknown>): Precheck {
  // length em unidades UTF-16 nunca passa dos bytes em UTF-8: é um piso seguro para "grande demais".
  let floorBytes = 0;
  let nodes = 0;
  const stack: Array<{ value: unknown; depth: number }> = [{ value: root, depth: 1 }];

  while (stack.length > 0) {
    const { value, depth } = stack.pop() as { value: unknown; depth: number };
    if (++nodes > CANVAS_MAX_NODES) return 'invalid';

    if (typeof value === 'string') {
      floorBytes += value.length;
    } else if (typeof value === 'number') {
      if (!Number.isFinite(value)) return 'invalid';
    } else if (typeof value === 'boolean' || value === null) {
      continue;
    } else if (Array.isArray(value)) {
      if (depth >= CANVAS_MAX_DEPTH || value.length > CANVAS_MAX_NODES) return 'invalid';
      for (const item of value as unknown[]) stack.push({ value: item, depth: depth + 1 });
    } else if (isPlainObject(value)) {
      if (depth >= CANVAS_MAX_DEPTH) return 'invalid';
      const keys = Object.keys(value);
      if (keys.length > CANVAS_MAX_NODES) return 'invalid';
      for (const key of keys) {
        if (FORBIDDEN_KEYS.has(key)) return 'invalid';
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor || !('value' in descriptor)) return 'invalid'; // getter: não é JSON
        floorBytes += key.length;
        stack.push({ value: descriptor.value, depth: depth + 1 });
      }
    } else {
      return 'invalid'; // undefined, bigint, função, símbolo, Date, Map, instância de classe
    }

    if (floorBytes > CANVAS_MAX_DOCUMENT_BYTES) return 'too_large';
  }
  return 'ok';
}

function flatten(errors: ValidationError[], prefix = ''): CanvasErrorDetail[] {
  return errors.flatMap((error) => {
    const constraints = error.constraints ? Object.keys(error.constraints) : [];
    const unknown = constraints.includes(UNKNOWN_PROPERTY_RULE);
    const name = unknown ? UNKNOWN_PROPERTY_PATH : error.property;
    const path = prefix ? `${prefix}.${name}` : name;
    const own = constraints.length > 0 ? [{ path, rules: constraints }] : [];
    return [...own, ...flatten(error.children ?? [], path)];
  });
}

function invalid(details: CanvasErrorDetail[] = []): BadRequestException {
  return new BadRequestException({
    code: CANVAS_INVALID_CODE,
    message: 'O documento do canvas é inválido. Revise as camadas e tente de novo.',
    details,
  });
}

function tooLarge(): BadRequestException {
  return new BadRequestException({
    code: CANVAS_TOO_LARGE_CODE,
    message: 'O documento do canvas é grande demais. Remova camadas ou reduza os textos.',
  });
}

/** Valida o documento do canvas (BR-CANV-*). Reusada pela API (#864) e pela saída da IA (#870). */
export async function parseCanvasDocument(raw: unknown): Promise<CanvasDocumentDto> {
  if (!isPlainObject(raw)) throw invalid();
  // Cada camada é objeto simples: null quebraria o class-transformer e [] passaria como "camada" sem erro.
  if ('layers' in raw && (!Array.isArray(raw.layers) || !raw.layers.every(isPlainObject))) {
    throw invalid();
  }

  const checked = precheck(raw);
  if (checked === 'too_large') throw tooLarge();
  if (checked === 'invalid') throw invalid();

  // Aqui o documento já cabe no orçamento: a serialização é limitada e dá o tamanho exato em bytes.
  if (Buffer.byteLength(JSON.stringify(raw)) > CANVAS_MAX_DOCUMENT_BYTES) throw tooLarge();

  let instance: CanvasDocumentDto;
  let errors: ValidationError[];
  try {
    instance = plainToInstance(CanvasDocumentDto, raw);
    errors = await validate(instance, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });
  } catch {
    throw invalid(); // falha inesperada do transformer/validador nunca vira 500
  }
  if (errors.length > 0) throw invalid(flatten(errors));
  return instance;
}

/** Ids de upload citados pelas camadas image/logo (únicos). Aceita o documento validado ou o JSON gravado. */
export function collectUploadIds(document: unknown): string[] {
  const layers = (document as { layers?: unknown } | null)?.layers;
  if (!Array.isArray(layers)) return [];
  const ids = new Set<string>();
  for (const layer of layers as Array<{ type?: unknown; uploadId?: unknown }>) {
    if ((layer?.type === 'image' || layer?.type === 'logo') && typeof layer.uploadId === 'string') {
      ids.add(layer.uploadId);
    }
  }
  return [...ids];
}
