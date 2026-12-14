import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { constants } from 'fs';
import { mkdir, open, unlink, writeFile } from 'fs/promises';
import { isAbsolute, join, resolve, sep } from 'path';
import { Readable } from 'stream';
import { CanvasStorage } from './canvas-storage';

const KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

@Injectable()
export class LocalCanvasStorage implements CanvasStorage {
  private readonly root: string;

  constructor(config: ConfigService) {
    const dir = config.get<string>('CANVAS_UPLOAD_DIR') ?? './storage/canvas-uploads';
    this.root = isAbsolute(dir) ? resolve(dir) : resolve(process.cwd(), dir);
  }

  async put(key: string, data: Buffer): Promise<void> {
    const path = this.pathFor(key);
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    await writeFile(path, data, { flag: 'wx', mode: 0o600 });
  }

  async stream(key: string): Promise<Readable> {
    // Abre antes de devolver: arquivo ausente falha aqui (o serviço traduz), não no meio da resposta.
    // O_NOFOLLOW (POSIX) recusa um link simbólico no lugar do arquivo.
    const handle = await open(this.pathFor(key), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    return handle.createReadStream();
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.pathFor(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }

  private pathFor(key: string): string {
    if (!KEY_PATTERN.test(key)) throw new Error('Chave de armazenamento inválida');
    const path = resolve(join(this.root, key));
    if (!path.startsWith(this.root + sep)) throw new Error('Chave de armazenamento inválida');
    return path;
  }
}
