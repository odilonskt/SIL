import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { BadRequestException } from '@nestjs/common';
import { INVALID_OPTION_MESSAGE, ParseEnumPipe } from './parse-enum.pipe';

enum Loja {
  MERCADO_LIVRE = 'MERCADO_LIVRE',
  AMAZON = 'AMAZON',
}

describe('ParseEnumPipe compartilhado', () => {
  it('aceita um valor da lista', async () => {
    await expect(
      new ParseEnumPipe<unknown>(Loja).transform(Loja.AMAZON, {
        type: 'param',
        data: 'marketplace',
      }),
    ).resolves.toBe(Loja.AMAZON);
  });

  it('valor fora da lista => 400 VALIDATION_ERROR em pt-BR, sem inglês nem a lista do enum', async () => {
    let error: unknown;
    try {
      await new ParseEnumPipe<unknown>(Loja).transform('LOJA_X', {
        type: 'param',
        data: 'marketplace',
      });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BadRequestException);
    const body = (error as BadRequestException).getResponse();
    expect(body).toEqual({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: [INVALID_OPTION_MESSAGE],
      errors: [{ campo: 'marketplace', mensagem: INVALID_OPTION_MESSAGE }],
    });
    expect(JSON.stringify(body)).not.toMatch(/enum|validation failed|MERCADO_LIVRE/i);
  });

  it('nenhum arquivo de src usa o ParseEnumPipe de @nestjs/common', () => {
    const root = join(__dirname, '..', '..', '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (path.endsWith('.ts') && !path.endsWith('.spec.ts')) {
          for (const m of readFileSync(path, 'utf8').matchAll(
            /import\s*\{([^}]*)\}\s*from\s*'@nestjs\/common'/g,
          )) {
            if (/\bParseEnumPipe\b(?!\s+as)/.test(m[1])) offenders.push(path);
          }
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
