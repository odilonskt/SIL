import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateAffiliateLinkDto } from '../../affiliate-links/dto/create-affiliate-link.dto';
import { PreviewProductDto } from './preview-product.dto';

describe('productUrl nos DTOs: teto de 2048 caracteres', () => {
  const ok = 'https://www.amazon.com.br/dp/B0X';
  const huge = `https://www.amazon.com.br/dp/${'a'.repeat(2030)}`;

  it.each([
    ['preview', PreviewProductDto],
    ['link de afiliado', CreateAffiliateLinkDto],
  ] as const)('%s: aceita URL normal e recusa URL acima do teto', async (_name, Dto) => {
    const base = { marketplace: 'AMAZON' };
    expect(await validate(plainToInstance(Dto, { ...base, productUrl: ok }))).toHaveLength(0);
    const errors = await validate(plainToInstance(Dto, { ...base, productUrl: huge }));
    expect(errors.some((e) => e.property === 'productUrl')).toBe(true);
  });
});
