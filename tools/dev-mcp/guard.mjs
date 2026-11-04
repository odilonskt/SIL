// Confinamento, denylist, teto de bytes e redação de segredos. Espelha .claude/hooks/guard.js e .claude/settings.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MAX_BYTES = 8 * 1024;

export class ToolError extends Error {}

// Mesmo regex do guard.js (.env real; .env*.example liberado).
export const ENV_RE = /(^|\/)\.env(\.(?!example$)[\w.-]+)?$/;
export const DENY = [
  ENV_RE,
  /^graphify-out\/graph\.json$/,
  /^graphify-out\/cache\//,
  /(^|\/)dist\//,
  /(^|\/)\.next\//,
  /^\.nx\//,
  /^packages\/backend\/generated\//,
  /^yarn\.lock$/,
  /^docs\/archive\//,
  /\.(pem|key)$/i,
  /(^|\/)id_rsa/,
];

const posix = (p) => p.split(path.sep).join('/');
export const isDenied = (rel) => DENY.some((re) => re.test(rel));

// Resolve um caminho do usuário para um arquivo real sob a raiz; lança ToolError curto caso contrário.
export function confine(input, root = ROOT) {
  if (typeof input !== 'string' || !input || input.includes('\0')) throw new ToolError('erro: caminho inválido');
  if (input.split(/[\\/]/).includes('..')) throw new ToolError('erro: caminho fora do repo');
  const realRoot = fs.realpathSync(root);
  const lexical = path.resolve(root, input);
  const lexRel = posix(path.relative(root, lexical));
  if (lexRel.startsWith('..') || path.isAbsolute(lexRel)) throw new ToolError('erro: caminho fora do repo');
  if (isDenied(lexRel)) throw new ToolError('erro: caminho protegido');
  let real;
  try {
    real = fs.realpathSync(lexical);
  } catch {
    throw new ToolError('erro: arquivo não encontrado');
  }
  const rel = posix(path.relative(realRoot, real));
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new ToolError('erro: caminho fora do repo');
  if (isDenied(rel)) throw new ToolError('erro: caminho protegido');
  return { abs: real, rel };
}

export function cap(text, max = MAX_BYTES) {
  if (Buffer.byteLength(text) <= max) return text;
  const note = '\n... truncado: resposta acima do teto de bytes';
  const keep = Buffer.from(text).subarray(0, max - Buffer.byteLength(note)).toString().replace(/�+$/, '');
  return keep + note;
}

export function redact(text) {
  return String(text)
    .replace(/(Bearer\s+)[\w.~+/=-]+/gi, '$1[redigido]')
    .replace(/\bsk-[\w-]{8,}/g, '[redigido]')
    .replace(/\b([A-Za-z]\w*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD)\w*)\s*[=:]\s*\S+/gi, '$1=[redigido]');
}
