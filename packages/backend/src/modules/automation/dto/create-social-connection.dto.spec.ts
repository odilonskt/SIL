import { ValidationPipe } from '@nestjs/common';
import { SocialPlatform } from '../../../../generated/prisma/client';
import {
  CreateSocialConnectionDto,
  UpdateSocialConnectionDto,
} from './create-social-connection.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const check = (metatype: new () => object, body: object): Promise<unknown> =>
  pipe.transform(body, { type: 'body', metatype }) as Promise<unknown>;

const LABEL_MAX = 100;
const CREDENTIAL_MAX = 4096;
const platform = Object.values(SocialPlatform)[0];
const base = { platform, label: 'Meu canal', credential: '{"token":"t"}' };

describe('CreateSocialConnectionDto: limites (#71)', () => {
  it('aceita label e credential no limite exato', async () => {
    const body = { ...base, label: 'l'.repeat(LABEL_MAX), credential: 'c'.repeat(CREDENTIAL_MAX) };
    await expect(check(CreateSocialConnectionDto, body)).resolves.toMatchObject(body);
  });

  it('rejeita label com um caractere a mais', async () => {
    await expect(
      check(CreateSocialConnectionDto, { ...base, label: 'l'.repeat(LABEL_MAX + 1) }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejeita credential com um caractere a mais', async () => {
    await expect(
      check(CreateSocialConnectionDto, { ...base, credential: 'c'.repeat(CREDENTIAL_MAX + 1) }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('UpdateSocialConnectionDto: limites (#71)', () => {
  it('aceita label e credential no limite exato', async () => {
    const body = { label: 'l'.repeat(LABEL_MAX), credential: 'c'.repeat(CREDENTIAL_MAX) };
    await expect(check(UpdateSocialConnectionDto, body)).resolves.toMatchObject(body);
  });

  it('rejeita label e credential acima do limite', async () => {
    await expect(
      check(UpdateSocialConnectionDto, { label: 'l'.repeat(LABEL_MAX + 1) }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      check(UpdateSocialConnectionDto, { credential: 'c'.repeat(CREDENTIAL_MAX + 1) }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('aceita só isActive', async () => {
    await expect(check(UpdateSocialConnectionDto, { isActive: false })).resolves.toBeDefined();
  });
});
