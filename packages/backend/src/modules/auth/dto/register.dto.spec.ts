import { ValidationPipe } from '@nestjs/common';
import { RegisterDto } from './register.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const meta = { type: 'body', metatype: RegisterDto } as const;
const base = { name: 'Ana', email: 'ana@example.com', password: 'secret1' };

describe('RegisterDto.ref', () => {
  it('ausente é aceito', async () => {
    await expect(pipe.transform(base, meta)).resolves.toMatchObject(base);
  });

  it('código válido é aceito', async () => {
    await expect(pipe.transform({ ...base, ref: 'ABCDEFGH' }, meta)).resolves.toMatchObject({
      ref: 'ABCDEFGH',
    });
  });

  it.each([
    ['minúsculas (não é normalizado)', 'abcdefgh'],
    ['curto', 'ABCDEFG'],
    ['longo', 'ABCDEFGHJ'],
    ['caractere fora do alfabeto (0)', 'ABCDEFG0'],
    ['caractere fora do alfabeto (L)', 'ABCDEFGL'],
    ['símbolo', 'ABCDEF-H'],
    ['vazio', ''],
  ])('rejeita ref %s com 400', async (_label, ref) => {
    await expect(pipe.transform({ ...base, ref }, meta)).rejects.toMatchObject({ status: 400 });
  });
});

describe('RegisterDto.name (tamanho)', () => {
  it('aceita name com exatamente 100 caracteres', async () => {
    await expect(pipe.transform({ ...base, name: 'n'.repeat(100) }, meta)).resolves.toBeDefined();
  });

  it('rejeita name com 101 caracteres (400)', async () => {
    await expect(pipe.transform({ ...base, name: 'n'.repeat(101) }, meta)).rejects.toMatchObject({
      status: 400,
    });
  });
});
