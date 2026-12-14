import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CANVAS_LIST_MAX_PAGE } from '../canvas.constants';
import { ListCanvasDesignsQueryDto, UpdateCanvasDesignDto } from './canvas-design.dto';

// Mesmas opções do ValidationPipe global (main.ts).
const OPTIONS = { whitelist: true, forbidNonWhitelisted: true } as const;

describe('UpdateCanvasDesignDto', () => {
  it('aceita só o documento (name ausente)', async () => {
    const dto = plainToInstance(UpdateCanvasDesignDto, { document: {} });
    expect(await validate(dto, OPTIONS)).toHaveLength(0);
  });

  it('recusa name null (iria ao Prisma e viraria 500)', async () => {
    const dto = plainToInstance(UpdateCanvasDesignDto, { name: null });
    expect(await validate(dto, OPTIONS)).not.toHaveLength(0);
  });

  it('recusa name em branco', async () => {
    const dto = plainToInstance(UpdateCanvasDesignDto, { name: '   ' });
    expect(await validate(dto, OPTIONS)).not.toHaveLength(0);
  });

  it('recusa campos que o cliente não pode definir (userId, isTemplate, format, id)', async () => {
    for (const extra of [{ userId: 'x' }, { isTemplate: true }, { format: 'feed' }, { id: 'x' }]) {
      const dto = plainToInstance(UpdateCanvasDesignDto, { name: 'a', ...extra });
      expect(await validate(dto, OPTIONS)).not.toHaveLength(0);
    }
  });
});

describe('ListCanvasDesignsQueryDto', () => {
  it('recusa página astronômica (1e300) em vez de repassar o skip ao Prisma', async () => {
    const dto = plainToInstance(ListCanvasDesignsQueryDto, { page: '1e300' });
    expect(await validate(dto, OPTIONS)).not.toHaveLength(0);
  });

  it('aceita a última página permitida', async () => {
    const dto = plainToInstance(ListCanvasDesignsQueryDto, { page: String(CANVAS_LIST_MAX_PAGE) });
    expect(await validate(dto, OPTIONS)).toHaveLength(0);
  });
});
