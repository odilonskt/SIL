import { randomUUID } from 'crypto';
import { ValidationPipe } from '@nestjs/common';
import { CreateSalesPostDto } from './create-sales-post.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const check = (metatype: new () => object, body: object): Promise<unknown> =>
  pipe.transform(body, { type: 'body', metatype }) as Promise<unknown>;

const MESSAGE_MAX = 4096;
const IMAGE_URL_MAX = 2048;
const CONNECTIONS_MAX = 50;
const ids = (n: number): string[] => Array.from({ length: n }, () => randomUUID());
const base = { message: 'oferta', connectionIds: [randomUUID()] };

describe('CreateSalesPostDto: limites (#71)', () => {
  it('aceita message no limite exato e rejeita com um caractere a mais', async () => {
    const message = 'm'.repeat(MESSAGE_MAX);
    await expect(check(CreateSalesPostDto, { ...base, message })).resolves.toMatchObject({
      message,
    });
    await expect(
      check(CreateSalesPostDto, { ...base, message: 'm'.repeat(MESSAGE_MAX + 1) }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('aceita imageUrl no limite exato e rejeita com um caractere a mais', async () => {
    const prefix = 'https://img.example/';
    const imageUrl = prefix + 'a'.repeat(IMAGE_URL_MAX - prefix.length);
    await expect(check(CreateSalesPostDto, { ...base, imageUrl })).resolves.toMatchObject({
      imageUrl,
    });
    await expect(
      check(CreateSalesPostDto, { ...base, imageUrl: `${imageUrl}a` }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it.each([
    'http://img.example/a.jpg',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    '//img.example/a.jpg',
    '',
  ])('rejeita imageUrl que não seja https: %s', async (imageUrl) => {
    await expect(check(CreateSalesPostDto, { ...base, imageUrl })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('aceita 50 canais e rejeita 51 (fan-out ilimitado numa só requisição)', async () => {
    await expect(
      check(CreateSalesPostDto, { ...base, connectionIds: ids(CONNECTIONS_MAX) }),
    ).resolves.toBeDefined();
    await expect(
      check(CreateSalesPostDto, { ...base, connectionIds: ids(CONNECTIONS_MAX + 1) }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejeita IDs de canal repetidos com 400 (antes virava um 404 enganoso)', async () => {
    const id = randomUUID();
    await expect(
      check(CreateSalesPostDto, { ...base, connectionIds: [id, id] }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('continua exigindo pelo menos um canal', async () => {
    await expect(check(CreateSalesPostDto, { ...base, connectionIds: [] })).rejects.toMatchObject({
      status: 400,
    });
  });
});
