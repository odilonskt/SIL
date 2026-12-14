import { ValidationOptions, registerDecorator } from 'class-validator';
import { CANVAS_LAYER_ID_PATTERN } from '../canvas.constants';

// Intervalos de code units UTF-16 que nunca entram em texto do canvas (números, não regex, para o arquivo ficar ASCII):
// controles C0 (exceto \n quando permitido), DEL e C1, soft hyphen, ALM, Mongolian vowel separator, zero-width
// (200B, 200C, 200E, 200F), separadores de linha/parágrafo e controles bidi (2028-202E, 2060-206F), BOM/ZWNBSP e
// anotações interlineares. U+200D (ZWJ) e U+FE0F ficam de fora: emojis compostos dependem deles.
const FORBIDDEN_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x00ad, 0x00ad],
  [0x061c, 0x061c],
  [0x180e, 0x180e],
  [0x200b, 0x200c],
  [0x200e, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x206f],
  [0xfeff, 0xfeff],
  [0xfff9, 0xfffb],
  [0x034f, 0x034f], // CGJ
  [0x115f, 0x1160], // Hangul fillers
  [0x2800, 0x2800], // braille em branco
  [0x3164, 0x3164], // Hangul filler
  [0xffa0, 0xffa0], // halfwidth Hangul filler
];
// Tag characters U+E0000-U+E007F (surrogates DB40 + DC00-DC7F): escondem texto de quem lê, vetor de prompt injection.
const TAG_HIGH_SURROGATE = 0xdb40;
const isTagCharacter = (high: number, low: number | undefined): boolean =>
  high === TAG_HIGH_SURROGATE && low !== undefined && low >= 0xdc00 && low <= 0xdc7f;
const NEWLINE = 0x0a;
const ZWJ = 0x200d;
const isAscii = (code: number | undefined): boolean => code !== undefined && code <= 0x7f;
const isHighSurrogate = (code: number | undefined): boolean =>
  code !== undefined && code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number | undefined): boolean =>
  code !== undefined && code >= 0xdc00 && code <= 0xdfff;

/**
 * Texto puro do canvas: sem controle, sem caractere invisível, sem surrogate solto (o jsonb do Postgres o recusa e
 * viraria 500 na #864), ZWJ só dentro de sequência de emoji e com ao menos um caractere visível.
 */
export function isCanvasPlainText(value: unknown, allowNewline: boolean): boolean {
  if (typeof value !== 'string') return false;
  let visible = false;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    const prev = i > 0 ? value.charCodeAt(i - 1) : undefined;
    const next = i + 1 < value.length ? value.charCodeAt(i + 1) : undefined;

    if (code === NEWLINE && allowNewline) continue;
    if (FORBIDDEN_RANGES.some(([lo, hi]) => code >= lo && code <= hi)) return false;
    if (
      code === ZWJ &&
      (prev === undefined || isAscii(prev) || next === undefined || isAscii(next))
    ) {
      return false;
    }
    if (isHighSurrogate(code) && !isLowSurrogate(next)) return false;
    if (isTagCharacter(code, next)) return false;
    if (isLowSurrogate(code) && !isHighSurrogate(prev)) return false;
    if (code !== 0x20 && code !== 0xa0 && !(code >= 0x2000 && code <= 0x200a)) visible = true;
  }
  return visible;
}

export function CanvasPlainText(allowNewline: boolean, options?: ValidationOptions) {
  return (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'canvasPlainText',
      target: target.constructor,
      propertyName,
      options,
      validator: { validate: (value: unknown): boolean => isCanvasPlainText(value, allowNewline) },
    });
  };
}

/** id da camada: padrão fechado e nunca um nome herdado de Object.prototype (`constructor`, `toString`...). */
export function isCanvasLayerId(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    CANVAS_LAYER_ID_PATTERN.test(value) &&
    !(value in Object.prototype) &&
    !value.startsWith('__')
  );
}

export function CanvasLayerId(options?: ValidationOptions) {
  return (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'canvasLayerId',
      target: target.constructor,
      propertyName,
      options,
      validator: { validate: isCanvasLayerId },
    });
  };
}
