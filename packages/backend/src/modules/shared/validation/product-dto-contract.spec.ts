import { BadRequestException, Type, ValidationPipe } from '@nestjs/common';
import { ParseUUIDPipe } from './parse-uuid.pipe';
import { CreateApiKeyDto } from '../../api-keys/dto/create-api-key.dto';
import { CreateCampaignDto } from '../../campaigns/dto/create-campaign.dto';
import { CreateCouponDto } from '../../coupons/dto/coupon.dto';
import { CreateProductDto } from '../../products/dto/create-product.dto';
import { FindProductsQueryDto } from '../../products/dto/find-products-query.dto';
import { CreateSupportTicketDto } from '../../support/dto/create-support-ticket.dto';

// Mesmas opções de borda do main.ts: campo desconhecido é rejeitado.
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const UUID = '11111111-1111-4111-8111-111111111111';
const HUGE = 'x'.repeat(10_000);

const run = (dto: Type<unknown>, body: unknown) =>
  pipe.transform(body, { type: 'body', metatype: dto });

const validProduct = { name: 'Fone', description: 'Bom', categoryId: UUID };

describe('contrato de borda dos DTOs de produto (#791)', () => {
  it('produto válido passa', async () => {
    await expect(run(CreateProductDto, validProduct)).resolves.toBeDefined();
  });

  it.each([
    ['campo extra', { ...validProduct, role: 'ADMIN' }],
    ['tipo errado', { ...validProduct, price: 'barato' }],
    ['texto gigante', { ...validProduct, name: HUGE }],
    ['imagem http', { ...validProduct, imageUrl: 'http://x.com/a.png' }],
    ['preço absurdo', { ...validProduct, price: 1e12 }],
  ])('produto: %s => 400', async (_n, body) => {
    await expect(run(CreateProductDto, body)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('paginação: limit acima do teto => 400', async () => {
    await expect(
      pipe.transform({ limit: '101' }, { type: 'query', metatype: FindProductsQueryDto }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    [CreateCampaignDto, { name: HUGE, templateId: UUID, intervalMinutes: 10, productIds: [UUID] }],
    [
      CreateCampaignDto,
      { name: 'c', templateId: UUID, intervalMinutes: 10, productIds: [UUID], x: 1 },
    ],
    [CreateApiKeyDto, { name: HUGE }],
    [CreateSupportTicketDto, { subject: 's', message: HUGE }],
    [
      CreateCouponDto,
      {
        marketplace: 'AMAZON',
        code: 'A',
        title: 't',
        kind: 'PERCENT',
        targetUrl: 'http://x.com',
        startsAt: '2030-01-01',
        expiresAt: '2030-02-01',
      },
    ],
  ])('%p rejeita payload inválido => 400', async (dto, body) => {
    await expect(run(dto as Type<unknown>, body)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('id que não é UUID => 400', async () => {
    await expect(new ParseUUIDPipe().transform('abc', { type: 'param' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
