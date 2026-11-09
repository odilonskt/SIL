import { mkdir, unlink, writeFile } from 'fs/promises';
import { join, sep } from 'path';
import { AvatarStorageService } from './avatar-storage.service';
import { AllowedImageType } from './utils/image-signature.util';

// Nada toca o disco: o serviço é o único ponto que monta caminho de arquivo a partir de dado do banco.
jest.mock('fs/promises', () => ({
  mkdir: jest.fn().mockResolvedValue(undefined),
  writeFile: jest.fn().mockResolvedValue(undefined),
  unlink: jest.fn().mockResolvedValue(undefined),
}));

const UPLOAD_DIR = join(process.cwd(), 'uploads', 'avatars');
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const VALID_NAME = '3f2b8c1e-9d4a-4b7e-8a15-0c6d2e7f9a10.png';

describe('AvatarStorageService', () => {
  let service: AvatarStorageService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AvatarStorageService();
  });

  describe('save', () => {
    it.each([
      ['image/jpeg', '.jpg'],
      ['image/png', '.png'],
      ['image/webp', '.webp'],
    ] as [AllowedImageType, string][])(
      '%s: grava dentro do diretório de avatares com nome aleatório%s e devolve a URL pública',
      async (type, extension) => {
        const buffer = Buffer.from('conteudo');

        const url = await service.save(buffer, type);

        expect(url).toMatch(new RegExp(`^/uploads/avatars/${UUID}\\${extension}$`));
        const filename = url.slice('/uploads/avatars/'.length);
        expect(mkdir).toHaveBeenCalledWith(UPLOAD_DIR, { recursive: true });
        expect(writeFile).toHaveBeenCalledWith(join(UPLOAD_DIR, filename), buffer);
      },
    );

    it('cada gravação gera um nome novo (nunca sobrescreve o avatar de outro usuário)', async () => {
      const urls = await Promise.all([
        service.save(Buffer.from('a'), 'image/png'),
        service.save(Buffer.from('a'), 'image/png'),
        service.save(Buffer.from('a'), 'image/png'),
      ]);

      expect(new Set(urls).size).toBe(3);
    });

    it('não grava se não conseguir criar o diretório', async () => {
      (mkdir as jest.Mock).mockRejectedValueOnce(new Error('EACCES'));

      await expect(service.save(Buffer.from('a'), 'image/png')).rejects.toThrow('EACCES');

      expect(writeFile).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it.each([null, undefined, ''])('%p: não faz nada', async (value) => {
      await service.delete(value);

      expect(unlink).not.toHaveBeenCalled();
    });

    it.each([
      ['URL de outro host', `https://evil.example/uploads/avatars/${VALID_NAME}`],
      ['outro diretório', `/uploads/other/${VALID_NAME}`],
      ['prefixo parecido', `/uploads/avatars-x/${VALID_NAME}`],
      [
        'só o nome do arquivo, sem o prefixo público (não é URL gerada por este serviço)',
        VALID_NAME,
      ],
      ['sobe um nível (..)', '/uploads/avatars/../../etc/passwd'],
      ['sobe um nível e termina em extensão válida', '/uploads/avatars/../secret.png'],
      ['barra no nome', '/uploads/avatars/sub/arquivo.png'],
      ['barra invertida', '/uploads/avatars/..\\..\\arquivo.png'],
      ['barra codificada', '/uploads/avatars/..%2F..%2Farquivo.png'],
      ['ponto extra no nome', '/uploads/avatars/arquivo.v2.png'],
      ['extensão fora da lista (svg)', '/uploads/avatars/arquivo.svg'],
      ['extensão fora da lista (php)', '/uploads/avatars/arquivo.php'],
      ['extensão dupla', '/uploads/avatars/arquivo.png.php'],
      ['sem extensão', '/uploads/avatars/arquivo'],
      ['nome vazio', '/uploads/avatars/'],
      ['quebra de linha no fim', `/uploads/avatars/${VALID_NAME}\n`],
      ['byte nulo', `/uploads/avatars/${VALID_NAME}\0.php`],
    ])('%s: ignora e não toca no disco', async (_name, publicUrl) => {
      await service.delete(publicUrl);

      expect(unlink).not.toHaveBeenCalled();
    });

    it.each(['.jpg', '.png', '.webp'])(
      'apaga só o arquivo de avatar válido (%s), sempre dentro do diretório de avatares',
      async (extension) => {
        const name = `3f2b8c1e-9d4a-4b7e-8a15-0c6d2e7f9a10${extension}`;

        await service.delete(`/uploads/avatars/${name}`);

        expect(unlink).toHaveBeenCalledTimes(1);
        const target = (unlink as jest.Mock).mock.calls[0][0] as string;
        expect(target).toBe(join(UPLOAD_DIR, name));
        expect(target.startsWith(UPLOAD_DIR + sep)).toBe(true);
      },
    );

    it('arquivo que já não existe (ENOENT) não derruba a troca de avatar', async () => {
      (unlink as jest.Mock).mockRejectedValueOnce(
        Object.assign(new Error('ENOENT'), { code: 'ENOENT' }),
      );

      await expect(service.delete(`/uploads/avatars/${VALID_NAME}`)).resolves.toBeUndefined();
    });
  });
});
