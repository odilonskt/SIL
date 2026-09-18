export type AllowedImageType = 'image/jpeg' | 'image/png' | 'image/webp';

const EXTENSION_BY_TYPE: Record<AllowedImageType, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

/**
 * Confere os magic bytes de verdade em vez de confiar no `mimetype` que o
 * multipart declara (campo controlado pelo cliente, fácil de forjar) — só
 * assim garantimos que o arquivo salvo em disco é mesmo uma imagem do tipo
 * que ele diz ser.
 */
export function detectImageType(buffer: Buffer): AllowedImageType | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function extensionForImageType(type: AllowedImageType): string {
  return EXTENSION_BY_TYPE[type];
}
