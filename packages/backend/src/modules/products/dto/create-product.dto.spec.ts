import { ValidationPipe } from '@nestjs/common';
import { CreateProductDto, UpdateProductDto } from './create-product.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const check = (metatype: new () => object, body: object): Promise<unknown> =>
  pipe.transform(body, { type: 'body', metatype }) as Promise<unknown>;

const NAME_MAX = 150;
const DESCRIPTION_MAX = 2000;
const base = {
  name: 'Fone',
  description: 'desc',
  categoryId: '3f2b8c1e-8a52-4b7e-9d1c-0a1b2c3d4e5f',
};

describe.each([
  ['CreateProductDto', CreateProductDto],
  ['UpdateProductDto', UpdateProductDto],
] as const)('%s: limites de texto (#81)', (_nome, Dto) => {
  it('aceita name e description no limite exato', async () => {
    const body = { ...base, name: 'n'.repeat(NAME_MAX), description: 'd'.repeat(DESCRIPTION_MAX) };
    await expect(check(Dto, body)).resolves.toMatchObject(body);
  });

  it('rejeita name com um caractere a mais', async () => {
    await expect(check(Dto, { ...base, name: 'n'.repeat(NAME_MAX + 1) })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('imageUrl: aceita 2048 caracteres e rejeita 2049 (#808)', async () => {
    const url = (n: number) => `https://x.example/${'a'.repeat(n - 'https://x.example/'.length)}`;
    await expect(check(Dto, { ...base, imageUrl: url(2048) })).resolves.toBeDefined();
    await expect(check(Dto, { ...base, imageUrl: url(2049) })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('rejeita description com um caractere a mais', async () => {
    await expect(
      check(Dto, { ...base, description: 'd'.repeat(DESCRIPTION_MAX + 1) }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
