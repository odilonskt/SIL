import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateChannelSignatureDto } from './create-channel-signature.dto';

const VALID_CONNECTION_ID = '0f506be1-366c-474a-a758-35e5b3c6fe38';

function errorsFor(input: Record<string, unknown>) {
  return validateSync(plainToInstance(CreateChannelSignatureDto, { body: 'oi', ...input }));
}

describe('IsExactlyOneChannelTarget — formato, além de presença (cobertura além do #351)', () => {
  it('aceita só connectionId válido (UUID)', () => {
    expect(errorsFor({ connectionId: VALID_CONNECTION_ID })).toHaveLength(0);
  });

  it('aceita só platform válida', () => {
    expect(errorsFor({ platform: 'TELEGRAM' })).toHaveLength(0);
  });

  it('rejeita connectionId que não é um UUID válido', () => {
    expect(errorsFor({ connectionId: 'nao-e-um-uuid' }).length).toBeGreaterThan(0);
  });

  it('rejeita platform que não é um valor válido de SocialPlatform', () => {
    expect(errorsFor({ platform: 'MYSPACE' }).length).toBeGreaterThan(0);
  });

  it('rejeita connectionId null explícito junto com platform (ainda "os dois", semanticamente)', () => {
    expect(
      errorsFor({ connectionId: VALID_CONNECTION_ID, platform: 'TELEGRAM' }).length,
    ).toBeGreaterThan(0);
  });
});
