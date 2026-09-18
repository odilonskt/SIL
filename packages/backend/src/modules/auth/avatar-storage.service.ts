import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import { AllowedImageType, extensionForImageType } from './utils/image-signature.util';

const UPLOAD_DIR = join(process.cwd(), 'uploads', 'avatars');
const PUBLIC_PREFIX = '/uploads/avatars/';

@Injectable()
export class AvatarStorageService {
  async save(buffer: Buffer, type: AllowedImageType): Promise<string> {
    await mkdir(UPLOAD_DIR, { recursive: true });
    const filename = `${randomUUID()}${extensionForImageType(type)}`;
    await writeFile(join(UPLOAD_DIR, filename), buffer);
    return `${PUBLIC_PREFIX}${filename}`;
  }

  /**
   * Apaga o arquivo antigo ao trocar/remover o avatar. `publicUrl` vem do
   * banco — mesmo sendo sempre um valor que este serviço mesmo gerou,
   * revalida o formato do nome antes de tocar no disco (nunca confia cegamente
   * numa string salva pra montar um caminho de arquivo).
   */
  async delete(publicUrl: string | null | undefined): Promise<void> {
    if (!publicUrl || !publicUrl.startsWith(PUBLIC_PREFIX)) return;
    const filename = publicUrl.slice(PUBLIC_PREFIX.length);
    if (!/^[\w-]+\.(jpg|png|webp)$/.test(filename)) return;

    try {
      await unlink(join(UPLOAD_DIR, filename));
    } catch {
      // Arquivo já não existe — nada a fazer.
    }
  }
}
