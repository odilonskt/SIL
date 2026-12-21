import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { SuggestCanvasDto } from './canvas-ai.dto';

const base = { productId: '00000000-0000-4000-8000-000000000020', format: 'feed' };
const check = (body: Record<string, unknown>) => {
  const dto = plainToInstance(SuggestCanvasDto, { ...base, ...body });
  return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }) };
};

describe('SuggestCanvasDto', () => {
  it('sem variations: padrão 2', () => {
    const { dto, errors } = check({});
    expect(errors).toHaveLength(0);
    expect(dto.variations).toBe(2);
  });

  it('variations null volta ao padrão em vez de virar zero', () => {
    const { dto, errors } = check({ variations: null });
    expect(errors).toHaveLength(0);
    expect(dto.variations).toBe(2);
  });

  it.each([0, 4, 1.5, -1, 'abc'])('variations %p é recusado', (variations) => {
    expect(check({ variations }).errors.length).toBeGreaterThan(0);
  });

  it.each([1, 2, 3])('variations %p é aceito', (variations) => {
    expect(check({ variations }).errors).toHaveLength(0);
  });

  it('formato e produto inválidos, e campo extra, são recusados', () => {
    expect(check({ format: 'tiktok' }).errors.length).toBeGreaterThan(0);
    expect(check({ productId: 'x' }).errors.length).toBeGreaterThan(0);
    expect(check({ url: 'https://x.example' }).errors.length).toBeGreaterThan(0);
  });
});
