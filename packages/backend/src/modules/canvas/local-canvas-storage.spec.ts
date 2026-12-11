import { ConfigService } from '@nestjs/config';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { LocalCanvasStorage } from './local-canvas-storage';

const KEY = '00000000-0000-4000-8000-000000000001.png';

describe('LocalCanvasStorage', () => {
  let dir: string;
  let storage: LocalCanvasStorage;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'canvas-st-'));
    storage = new LocalCanvasStorage({ get: () => dir } as unknown as ConfigService);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('grava, não sobrescreve e apaga (idempotente)', async () => {
    await storage.put(KEY, Buffer.from('a'));
    expect(readFileSync(join(dir, KEY)).toString()).toBe('a');
    await expect(storage.put(KEY, Buffer.from('b'))).rejects.toMatchObject({ code: 'EEXIST' });
    await storage.delete(KEY);
    await storage.delete(KEY);
    expect(existsSync(join(dir, KEY))).toBe(false);
  });

  it.each([
    '../x.png',
    '..%2f.png',
    'a/b.png',
    'x.svg',
    `${KEY}/..`,
    '',
    '-'.repeat(36) + '.png',
    'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA.png',
    `${KEY}\\..\\x`,
  ])('recusa chave fora do padrão: %s', async (k) => {
    await expect(storage.put(k, Buffer.from('a'))).rejects.toThrow('Chave');
    await expect(storage.delete(k)).rejects.toThrow('Chave');
  });

  it('stream: lê o arquivo gravado e rejeita ENOENT na abertura (antes de responder)', async () => {
    await storage.put(KEY, Buffer.from('conteudo'));
    const chunks: Buffer[] = [];
    for await (const c of await storage.stream(KEY)) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe('conteudo');
    await expect(storage.stream('00000000-0000-4000-8000-000000000002.png')).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('stream: link simbólico no lugar do arquivo é recusado (POSIX)', async () => {
    const outside = join(dir, '..', `fora-${Date.now()}.txt`);
    writeFileSync(outside, 'segredo');
    try {
      try {
        symlinkSync(outside, join(dir, KEY));
      } catch {
        return; // sem permissão para symlink (Windows sem modo desenvolvedor)
      }
      if (process.platform === 'win32') return; // O_NOFOLLOW não existe no Windows
      await expect(storage.stream(KEY)).rejects.toBeDefined();
    } finally {
      rmSync(outside, { force: true });
    }
  });

  it('diretório relativo é resolvido a partir do cwd e a gravação fica dentro dele', async () => {
    const rel = new LocalCanvasStorage({
      get: () => './storage-spec-rel',
    } as unknown as ConfigService);
    const abs = join(process.cwd(), 'storage-spec-rel');
    try {
      await rel.put(KEY, Buffer.from('a'));
      expect(existsSync(join(abs, KEY))).toBe(true);
    } finally {
      rmSync(abs, { recursive: true, force: true });
    }
  });
});
