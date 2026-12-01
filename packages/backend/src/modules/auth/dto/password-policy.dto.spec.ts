import { ValidationPipe } from '@nestjs/common';
import { ChangePasswordDto } from './change-password.dto';
import { LoginDto } from './login.dto';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password-policy';
import { RegisterDto } from './register.dto';
import { ResetPasswordDto } from './reset-password.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const run = (metatype: new () => object, body: object) =>
  pipe.transform(body, { type: 'body', metatype });

const ok = 'a'.repeat(PASSWORD_MIN_LENGTH);
const tooShort = 'a'.repeat(PASSWORD_MIN_LENGTH - 1);
const tooLong = 'a'.repeat(PASSWORD_MAX_LENGTH + 1);

const cases: [string, new () => object, string, object][] = [
  ['RegisterDto', RegisterDto, 'password', { name: 'Ana', email: 'ana@x.com' }],
  ['ResetPasswordDto', ResetPasswordDto, 'password', { token: 't' }],
  ['ChangePasswordDto', ChangePasswordDto, 'newPassword', { currentPassword: 'antiga' }],
];

describe.each(cases)('%s: senha de 10 a 128 caracteres (#40)', (_name, metatype, field, rest) => {
  it('aceita o mínimo e o máximo exatos', async () => {
    await expect(run(metatype, { ...rest, [field]: ok })).resolves.toBeDefined();
    await expect(
      run(metatype, { ...rest, [field]: 'a'.repeat(PASSWORD_MAX_LENGTH) }),
    ).resolves.toBeDefined();
  });

  it.each([
    ['uma abaixo do mínimo', tooShort],
    ['uma acima do máximo', tooLong],
    ['vazia', ''],
  ])('rejeita senha %s com 400', async (_label, value) => {
    await expect(run(metatype, { ...rest, [field]: value })).rejects.toMatchObject({ status: 400 });
  });
});

describe('LoginDto: só o teto (conta antiga com senha curta continua entrando)', () => {
  const base = { email: 'ana@x.com' };

  it('aceita senha curta', async () => {
    await expect(run(LoginDto, { ...base, password: 'abc' })).resolves.toBeDefined();
  });

  it('rejeita senha acima de 128 caracteres com 400 (antes de gastar CPU no hash)', async () => {
    await expect(run(LoginDto, { ...base, password: tooLong })).rejects.toMatchObject({
      status: 400,
    });
  });
});

describe('ChangePasswordDto.currentPassword', () => {
  it('rejeita senha atual acima de 128 caracteres', async () => {
    await expect(
      run(ChangePasswordDto, { currentPassword: tooLong, newPassword: ok }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
