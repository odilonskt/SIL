import { ValidationPipe } from '@nestjs/common';
import { ForgotPasswordDto } from './forgot-password.dto';
import { LoginDto } from './login.dto';
import { RegisterDto } from './register.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });

const cases = [
  ['RegisterDto', RegisterDto, { name: 'Ana', password: 'secret1234' }],
  ['LoginDto', LoginDto, { password: 'secret1234' }],
  ['ForgotPasswordDto', ForgotPasswordDto, {}],
] as const;

describe.each(cases)('%s normaliza o e-mail (#76)', (_name, metatype, rest) => {
  const meta = { type: 'body', metatype } as const;

  it('caixa e espaços nas pontas', async () => {
    await expect(pipe.transform({ ...rest, email: '  Ana@X.com ' }, meta)).resolves.toMatchObject({
      email: 'ana@x.com',
    });
  });

  it('e-mail inválido continua 400', async () => {
    await expect(pipe.transform({ ...rest, email: 'nao-e-email' }, meta)).rejects.toMatchObject({
      status: 400,
    });
  });
});
