import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { BadRequestException, HttpStatus, NotFoundException } from '@nestjs/common';
import { INVALID_ID_MESSAGE, ParseUUIDPipe } from './parse-uuid.pipe';

const UUID = '3f1c2b7a-9d4e-4c1a-8b2f-6e5d4c3b2a10';

async function errorBody(pipe: ParseUUIDPipe, value: string, data?: string) {
  try {
    await pipe.transform(value, { type: 'param', data });
  } catch (error) {
    return error;
  }
  throw new Error('deveria ter recusado');
}

describe('ParseUUIDPipe compartilhado (#956)', () => {
  it('deixa passar um UUID válido', async () => {
    await expect(new ParseUUIDPipe().transform(UUID, { type: 'param', data: 'id' })).resolves.toBe(
      UUID,
    );
  });

  it('id que não é UUID => 400 no formato VALIDATION_ERROR, em pt-BR', async () => {
    const error = await errorBody(new ParseUUIDPipe(), 'abc', 'id');
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect((error as BadRequestException).getResponse()).toEqual({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: [INVALID_ID_MESSAGE],
      errors: [{ campo: 'id', mensagem: INVALID_ID_MESSAGE }],
    });
  });

  it('a mensagem não tem termo técnico nem inglês', async () => {
    const error = await errorBody(new ParseUUIDPipe(), 'abc', 'id');
    const text = JSON.stringify((error as BadRequestException).getResponse());
    expect(text).not.toMatch(/uuid|validation failed|bad request/i);
  });

  it('usa o nome do parâmetro da rota no campo', async () => {
    const error = await errorBody(new ParseUUIDPipe(), 'x', 'productId');
    expect((error as BadRequestException).getResponse()).toMatchObject({
      errors: [{ campo: 'productId' }],
    });
  });

  it('respeita um exceptionFactory próprio', async () => {
    const pipe = new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });
    await expect(pipe.transform('abc', { type: 'param', data: 'id' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('nenhum arquivo de src usa o ParseUUIDPipe de @nestjs/common', () => {
    const root = join(__dirname, '..', '..', '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (path.endsWith('.ts') && !path.endsWith('.spec.ts')) {
          const source = readFileSync(path, 'utf8');
          const nestImport = /import\s*\{([^}]*)\}\s*from\s*'@nestjs\/common'/g;
          for (const match of source.matchAll(nestImport)) {
            if (/\bParseUUIDPipe\b(?!\s+as)/.test(match[1])) offenders.push(path);
          }
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
