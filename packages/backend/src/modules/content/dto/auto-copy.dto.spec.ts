import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AutoCopyDto } from './auto-copy.dto';

const LINK_ID = '69177134-c7b7-40f7-94be-0f867623a68d';
const CONNECTION_ID = '0f506be1-366c-474a-a758-35e5b3c6fe38';

const errorsFor = (payload: Record<string, unknown>) =>
  validateSync(plainToInstance(AutoCopyDto, payload)).map((e) => e.property);

describe('AutoCopyDto', () => {
  it('aceita o link com a plataforma', () => {
    expect(errorsFor({ affiliateLinkId: LINK_ID, platform: 'TELEGRAM' })).toEqual([]);
  });

  it('aceita o link com a conexão', () => {
    expect(errorsFor({ affiliateLinkId: LINK_ID, connectionId: CONNECTION_ID })).toEqual([]);
  });

  it('rejeita os dois destinos juntos', () => {
    expect(
      errorsFor({ affiliateLinkId: LINK_ID, connectionId: CONNECTION_ID, platform: 'TELEGRAM' }),
    ).not.toEqual([]);
  });

  it('rejeita nenhum destino (a regra "exatamente um" não pode ser pulada)', () => {
    expect(errorsFor({ affiliateLinkId: LINK_ID })).not.toEqual([]);
  });

  it.each([undefined, '', 'nao-e-uuid', 123])('rejeita affiliateLinkId inválido (%p)', (value) => {
    expect(errorsFor({ affiliateLinkId: value, platform: 'TELEGRAM' })).toContain(
      'affiliateLinkId',
    );
  });

  it('rejeita plataforma fora do enum', () => {
    expect(errorsFor({ affiliateLinkId: LINK_ID, platform: 'ORKUT' })).not.toEqual([]);
  });
});
