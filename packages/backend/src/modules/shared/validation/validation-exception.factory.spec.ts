import { ValidationPipe } from '@nestjs/common';
import { IsNotEmpty, IsString, IsUrl, MaxLength } from 'class-validator';
import { validationExceptionFactory } from './validation-exception.factory';

class Dto {
  @IsString()
  @MaxLength(5)
  name!: string;

  @IsUrl()
  productUrl!: string;

  @IsNotEmpty()
  subject!: string;
}

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: validationExceptionFactory,
});

async function run(value: unknown) {
  try {
    await pipe.transform(value, { type: 'body', metatype: Dto });
  } catch (e) {
    return e as {
      getStatus(): number;
      getResponse(): { code: string; message: string[]; errors: unknown[] };
    };
  }
  throw new Error('não validou');
}

describe('validationExceptionFactory', () => {
  it('devolve 400 em pt-BR sem nome técnico de campo', async () => {
    const e = await run({ name: 'x'.repeat(5000), productUrl: 'não é url', subject: '' });
    const body = e.getResponse();
    expect(e.getStatus()).toBe(400);
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(body.message).toEqual(
      expect.arrayContaining([
        'Nome deve ter no máximo 5 caracteres.',
        'Link do produto inválido.',
        'Assunto é obrigatório.',
      ]),
    );
    expect(JSON.stringify(body.message)).not.toMatch(/must be|should not|UUID|productUrl/);
    expect(body.errors).toContainEqual({
      campo: 'name',
      mensagem: 'Nome deve ter no máximo 5 caracteres.',
    });
  });

  it('tipo errado vira mensagem em português', async () => {
    const e = await run({ name: 123, productUrl: 'https://a.com', subject: 'ok' });
    expect(e.getResponse().message).toEqual(['Nome deve ser um texto.']);
  });

  it('campo extra não expõe o nome do campo', async () => {
    const e = await run({ name: 'ok', productUrl: 'https://a.com', subject: 'ok', campoExtra: 1 });
    expect(e.getResponse().message).toEqual(['A requisição tem um campo que não é aceito.']);
  });
});
