import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateFeedbackDto } from './create-feedback.dto';

// Regressao da issue [qa] feedback: rating fracionario (#87), corrigida com @IsInt() no DTO.
describe('CreateFeedbackDto rating (QA)', () => {
  const base = { productId: '3f2b8c1e-8a52-4b7e-9d1c-0a1b2c3d4e5f', comment: 'ok' };

  it('aceita nota inteira', async () => {
    const errors = await validate(plainToInstance(CreateFeedbackDto, { ...base, rating: 4 }));
    expect(errors).toHaveLength(0);
  });

  // Feedback.rating e Int no Prisma: 3.5 passa no DTO e estoura no banco (500).
  it('rejeita nota fracionaria na validacao (400), antes de chegar ao Prisma', async () => {
    const errors = await validate(plainToInstance(CreateFeedbackDto, { ...base, rating: 3.5 }));
    expect(errors.length).toBeGreaterThan(0);
  });
});
