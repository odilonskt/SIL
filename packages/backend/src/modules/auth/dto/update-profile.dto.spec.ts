import { ValidationPipe } from '@nestjs/common';
import { UpdateProfileDto } from './update-profile.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const run = (body: object) => pipe.transform(body, { type: 'body', metatype: UpdateProfileDto });

describe('UpdateProfileDto.bio', () => {
  it('aceita bio com exatamente 500 caracteres', async () => {
    await expect(run({ bio: 'b'.repeat(500) })).resolves.toBeDefined();
  });

  it('rejeita bio com 501 caracteres (400)', async () => {
    await expect(run({ bio: 'b'.repeat(501) })).rejects.toMatchObject({ status: 400 });
  });
});
