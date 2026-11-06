import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateSocialConnectionDto, UpdateSocialConnectionDto } from './create-social-connection.dto';

const errorsFor = (dtoClass: typeof CreateSocialConnectionDto, data: Record<string, unknown>) =>
  validateSync(plainToInstance(dtoClass, data));

describe('CreateSocialConnectionDto — limites de entrada (#71)', () => {
  const base = (overrides: Record<string, unknown> = {}) => ({
    platform: 'TELEGRAM',
    label: 'Canal principal',
    credential: JSON.stringify({ botToken: 'x', chatId: 'y' }),
    ...overrides,
  });

  it('aceita um payload válido dentro dos limites', () => {
    expect(errorsFor(CreateSocialConnectionDto, base())).toHaveLength(0);
  });

  it('rejeita label acima do @MaxLength configurado (100)', () => {
    const errors = errorsFor(CreateSocialConnectionDto, base({ label: 'x'.repeat(101) }));
    expect(errors.some((e) => e.property === 'label')).toBe(true);
  });

  it('aceita label exatamente no limite (100)', () => {
    const errors = errorsFor(CreateSocialConnectionDto, base({ label: 'x'.repeat(100) }));
    expect(errors.some((e) => e.property === 'label')).toBe(false);
  });

  it('rejeita credential acima do @MaxLength configurado (8192)', () => {
    const errors = errorsFor(CreateSocialConnectionDto, base({ credential: 'x'.repeat(8193) }));
    expect(errors.some((e) => e.property === 'credential')).toBe(true);
  });

  it('aceita credential exatamente no limite (8192)', () => {
    const errors = errorsFor(CreateSocialConnectionDto, base({ credential: 'x'.repeat(8192) }));
    expect(errors.some((e) => e.property === 'credential')).toBe(false);
  });
});

describe('UpdateSocialConnectionDto — limites de entrada (#71)', () => {
  it('rejeita label acima do @MaxLength configurado (100)', () => {
    const errors = errorsFor(
      UpdateSocialConnectionDto as unknown as typeof CreateSocialConnectionDto,
      { label: 'x'.repeat(101) },
    );
    expect(errors.some((e) => e.property === 'label')).toBe(true);
  });

  it('rejeita credential acima do @MaxLength configurado (8192)', () => {
    const errors = errorsFor(
      UpdateSocialConnectionDto as unknown as typeof CreateSocialConnectionDto,
      { credential: 'x'.repeat(8193) },
    );
    expect(errors.some((e) => e.property === 'credential')).toBe(true);
  });

  it('aceita um payload parcial válido', () => {
    const errors = errorsFor(
      UpdateSocialConnectionDto as unknown as typeof CreateSocialConnectionDto,
      { label: 'Novo nome' },
    );
    expect(errors).toHaveLength(0);
  });
});
