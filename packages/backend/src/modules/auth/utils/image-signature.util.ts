export type AllowedImageType = 'image/jpeg' | 'image/png' | 'image/webp';

const EXTENSION_BY_TYPE: Record<AllowedImageType, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Confere os magic bytes de verdade em vez de confiar no `mimetype` que o
 * multipart declara (campo controlado pelo cliente, fácil de forjar) e, além
 * da assinatura inicial, a estrutura do arquivo (ver `has*Structure`): um
 * cabeçalho válido seguido de conteúdo arbitrário não passa. Não decodifica a
 * imagem nem remove metadados (isso exigiria uma biblioteca de imagem).
 */
export function detectImageType(buffer: Buffer): AllowedImageType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return hasJpegStructure(buffer) ? 'image/jpeg' : null;
  }

  if (buffer.length >= 8 && PNG_SIGNATURE.every((byte, i) => buffer[i] === byte)) {
    return hasPngStructure(buffer) ? 'image/png' : null;
  }

  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return hasWebpStructure(buffer) ? 'image/webp' : null;
  }

  return null;
}

/** Segmentos de marcador até o SOS (com um SOF antes) e EOI (FFD9) no fim, ignorando padding de zeros. */
function hasJpegStructure(buffer: Buffer): boolean {
  let end = buffer.length;
  while (end > 0 && buffer[end - 1] === 0x00) end--;
  if (end < 4 || buffer[end - 2] !== 0xff || buffer[end - 1] !== 0xd9) return false;

  let pos = 2;
  let sawSof = false;
  while (pos + 1 < end) {
    if (buffer[pos] !== 0xff) return false;
    const marker = buffer[pos + 1];
    if (marker === 0xff) {
      pos += 1; // byte de preenchimento antes do marcador
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2; // marcadores sem payload
      continue;
    }
    if (marker === 0xd9) return false; // EOI antes de qualquer scan
    if (pos + 4 > end) return false;
    const length = buffer.readUInt16BE(pos + 2);
    if (length < 2 || pos + 2 + length > end) return false;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      sawSof = true;
    }
    if (marker === 0xda) return sawSof; // dados do scan seguem até o EOI conferido acima
    pos += 2 + length;
  }
  return false;
}

/** IHDR primeiro, cadeia de chunks coerente com o tamanho e IEND como último chunk, sem bytes depois. */
function hasPngStructure(buffer: Buffer): boolean {
  let pos = 8;
  let first = true;
  while (pos + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(pos);
    const type = buffer.toString('latin1', pos + 4, pos + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) return false;
    if (first && (type !== 'IHDR' || length !== 13)) return false;
    first = false;
    const next = pos + 12 + length;
    if (next > buffer.length) return false;
    if (type === 'IEND') return length === 0 && next === buffer.length;
    pos = next;
  }
  return false;
}

/** Tamanho RIFF igual ao do arquivo e primeiro chunk VP8/VP8L/VP8X com tamanho dentro do arquivo. */
function hasWebpStructure(buffer: Buffer): boolean {
  if (buffer.length < 20) return false;
  if (buffer.readUInt32LE(4) + 8 !== buffer.length) return false;
  const fourcc = buffer.toString('ascii', 12, 16);
  if (fourcc !== 'VP8 ' && fourcc !== 'VP8L' && fourcc !== 'VP8X') return false;
  return 20 + buffer.readUInt32LE(16) <= buffer.length;
}

export function extensionForImageType(type: AllowedImageType): string {
  return EXTENSION_BY_TYPE[type];
}
