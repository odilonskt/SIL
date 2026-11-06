import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateSalesPostDto } from './create-sales-post.dto';

// Tetos de entrada (#71): message sem @MaxLength e connectionIds sem
// @ArrayMaxSize/@ArrayUnique deixavam passar uma mensagem gigante direto pro
// Prisma, e uma lista de connectionIds duplicada fazia `create` devolver um
// 404 enganoso (findMany com menos linhas que connectionIds.length) em vez
// de um 400 claro.
const VALID_CONNECTION_ID_A = '0f506be1-366c-474a-a758-35e5b3c6fe38';
const VALID_CONNECTION_ID_B = '69177134-c7b7-40f7-94be-0f867623a68d';

const base = (overrides: Record<string, unknown> = {}) => ({
  message: 'oferta',
  connectionIds: [VALID_CONNECTION_ID_A],
  ...overrides,
});

const errorsFor = (data: Record<string, unknown>) =>
  validateSync(plainToInstance(CreateSalesPostDto, data));

describe('CreateSalesPostDto — limites de entrada (#71)', () => {
  it('aceita um payload válido dentro dos limites', () => {
    expect(errorsFor(base())).toHaveLength(0);
  });

  it('rejeita message acima do @MaxLength configurado (4096)', () => {
    const errors = errorsFor(base({ message: 'x'.repeat(4097) }));
    expect(errors.some((e) => e.property === 'message')).toBe(true);
  });

  it('aceita message exatamente no limite (4096)', () => {
    const errors = errorsFor(base({ message: 'x'.repeat(4096) }));
    expect(errors.some((e) => e.property === 'message')).toBe(false);
  });

  it('rejeita connectionIds com mais entradas que o @ArrayMaxSize configurado (20)', () => {
    const ids = Array.from({ length: 21 }, (_, i) => `0f506be1-366c-474a-a758-35e5b3c6fe3${i % 10}`);
    const errors = errorsFor(base({ connectionIds: ids }));
    expect(errors.some((e) => e.property === 'connectionIds')).toBe(true);
  });

  it('rejeita connectionIds com id duplicado (nunca o 404 enganoso de findMany)', () => {
    const errors = errorsFor(
      base({ connectionIds: [VALID_CONNECTION_ID_A, VALID_CONNECTION_ID_A] }),
    );
    expect(errors.some((e) => e.property === 'connectionIds')).toBe(true);
  });

  it('aceita connectionIds únicos e dentro do teto', () => {
    const errors = errorsFor(
      base({ connectionIds: [VALID_CONNECTION_ID_A, VALID_CONNECTION_ID_B] }),
    );
    expect(errors.some((e) => e.property === 'connectionIds')).toBe(false);
  });
});
