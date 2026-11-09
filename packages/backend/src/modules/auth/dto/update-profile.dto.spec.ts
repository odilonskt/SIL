import { ValidationPipe } from '@nestjs/common';
import { UpdateProfileDto } from './update-profile.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const check = (metatype: new () => object, body: object): Promise<unknown> =>
  pipe.transform(body, { type: 'body', metatype }) as Promise<unknown>;

describe('UpdateProfileDto.bio (#81)', () => {
  it('aceita 500 caracteres, o limite exato', async () => {
    const bio = 'b'.repeat(500);
    await expect(check(UpdateProfileDto, { bio })).resolves.toMatchObject({ bio });
  });

  it('rejeita 501 caracteres com 400', async () => {
    await expect(check(UpdateProfileDto, { bio: 'b'.repeat(501) })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('aceita o corpo sem bio', async () => {
    await expect(check(UpdateProfileDto, {})).resolves.toBeDefined();
  });
});
