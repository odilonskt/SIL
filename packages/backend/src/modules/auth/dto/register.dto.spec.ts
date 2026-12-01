import { ValidationPipe } from '@nestjs/common';
import { RegisterDto } from './register.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const meta = { type: 'body', metatype: RegisterDto } as const;
const base = { name: 'Ana', email: 'ana@example.com', password: 'secret1234' };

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

describe('RegisterDto.name (#81)', () => {
  it('aceita 100 caracteres, o limite exato', async () => {
    const name = 'a'.repeat(100);
    await expect(pipe.transform({ ...base, name }, meta)).resolves.toMatchObject({ name });
  });

  it('rejeita 101 caracteres com 400', async () => {
    await expect(pipe.transform({ ...base, name: 'a'.repeat(101) }, meta)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('continua exigindo pelo menos 2 caracteres', async () => {
    await expect(pipe.transform({ ...base, name: 'A' }, meta)).rejects.toMatchObject({
      status: 400,
    });
  });
});
