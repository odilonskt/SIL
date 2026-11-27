import { ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateFeedbackDto } from './create-feedback.dto';
import { UpdateFeedbackDto } from './update-feedback.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const create = (body: object) =>
  pipe.transform(body, { type: 'body', metatype: CreateFeedbackDto });

const base = { productId: '3f2b8c1e-8a52-4b7e-9d1c-0a1b2c3d4e5f', rating: 4, comment: 'ok' };

describe('CreateFeedbackDto', () => {
  it.each([1, 2, 5])('aceita rating inteiro %s', async (rating) => {
    await expect(create({ ...base, rating })).resolves.toMatchObject({ rating });
  });

  it.each([3.5, 0.5, 4.0000001, 0, 6, -1, '4', null])(
    'rejeita rating %p com 400',
    async (rating) => {
      await expect(create({ ...base, rating })).rejects.toMatchObject({ status: 400 });
    },
  );

  it('aceita comment com exatamente 2000 caracteres', async () => {
    await expect(create({ ...base, comment: 'a'.repeat(2000) })).resolves.toBeDefined();
  });

  it('rejeita comment com 2001 caracteres (400)', async () => {
    await expect(create({ ...base, comment: 'a'.repeat(2001) })).rejects.toMatchObject({
      status: 400,
    });
  });
});

// Sob o Jest, o PartialType do @nestjs/mapped-types (ESM) não aplica @IsOptional ao mesmo registro
// do class-validator (em Node puro aplica), então não dá para validar um PATCH parcial aqui: as
// asserções olham só as restrições herdadas de `rating` e `comment`.
describe('UpdateFeedbackDto (herda as regras)', () => {
  const constraintsOf = (body: object, property: string) =>
    validateSync(plainToInstance(UpdateFeedbackDto, body)).find((e) => e.property === property)
      ?.constraints ?? {};

  it('rejeita rating fracionario (isInt)', () => {
    expect(constraintsOf({ rating: 3.5 }, 'rating')).toHaveProperty('isInt');
    expect(constraintsOf({ rating: 5 }, 'rating')).toEqual({});
  });

  it('rejeita comment com 2001 caracteres (maxLength) e aceita 2000', () => {
    expect(constraintsOf({ comment: 'a'.repeat(2001) }, 'comment')).toHaveProperty('maxLength');
    expect(constraintsOf({ comment: 'a'.repeat(2000) }, 'comment')).toEqual({});
  });
});
