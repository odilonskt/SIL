import { ValidationPipe } from '@nestjs/common';
import { CreateProductDto, UpdateProductDto } from './create-product.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const run = (metatype: typeof CreateProductDto | typeof UpdateProductDto, body: object) =>
  pipe.transform(body, { type: 'body', metatype });

const base = {
  name: 'Fone X',
  description: 'Fone bluetooth',
  categoryId: '3f2b8c1e-8a52-4b7e-9d1c-0a1b2c3d4e5f',
};

describe.each([
  ['CreateProductDto', CreateProductDto],
  ['UpdateProductDto', UpdateProductDto],
])('%s', (_label, metatype) => {
  it('aceita name com 100 e description com 2000 caracteres', async () => {
    await expect(
      run(metatype, { ...base, name: 'n'.repeat(100), description: 'd'.repeat(2000) }),
    ).resolves.toBeDefined();
  });

  it('rejeita name com 101 caracteres (400)', async () => {
    await expect(run(metatype, { ...base, name: 'n'.repeat(101) })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('rejeita description com 2001 caracteres (400)', async () => {
    await expect(run(metatype, { ...base, description: 'd'.repeat(2001) })).rejects.toMatchObject({
      status: 400,
    });
  });
});
