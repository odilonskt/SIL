import { ValidationPipe } from '@nestjs/common';
import { CreateFeedbackDto } from './create-feedback.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const check = (metatype: new () => object, body: object): Promise<unknown> =>
  pipe.transform(body, { type: 'body', metatype }) as Promise<unknown>;

const COMMENT_MAX = 2000;
const base = { productId: '3f2b8c1e-8a52-4b7e-9d1c-0a1b2c3d4e5f', rating: 4, comment: 'ok' };

describe('CreateFeedbackDto (#87, #81)', () => {
  it.each([1, 3, 5])('aceita a nota inteira %i', async (rating) => {
    await expect(check(CreateFeedbackDto, { ...base, rating })).resolves.toMatchObject({ rating });
  });

  it.each([[3.5], [0], [6], ['4']])('rejeita a nota %j com 400', async (rating) => {
    await expect(check(CreateFeedbackDto, { ...base, rating })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('aceita comentário no limite exato', async () => {
    const comment = 'a'.repeat(COMMENT_MAX);
    await expect(check(CreateFeedbackDto, { ...base, comment })).resolves.toMatchObject({
      comment,
    });
  });

  it('rejeita comentário com um caractere a mais', async () => {
    const comment = 'a'.repeat(COMMENT_MAX + 1);
    await expect(check(CreateFeedbackDto, { ...base, comment })).rejects.toMatchObject({
      status: 400,
    });
  });
});

// PATCH /feedback/:id usa UpdateFeedbackDto = PartialType(CreateFeedbackDto), que herda @IsInt e @MaxLength. Isso não
// é testável aqui: o Jest troca @nestjs/mapped-types por um mock (src/__mocks__/@nestjs/mapped-types.ts) cujo
// PartialType devolve a própria classe, sem tornar os campos opcionais. Conferido no runtime real (Node, sem Jest):
// `{}` e `{ rating: 2 }` passam; `{ rating: 3.5 }` falha com isInt; comentário de 2001 caracteres falha com maxLength.
