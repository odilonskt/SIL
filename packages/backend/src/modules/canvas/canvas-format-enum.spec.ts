import { CanvasFormat } from '../../../generated/prisma/client';
import { CANVAS_FORMATS } from './canvas.constants';

describe('CANVAS_FORMATS x enum CanvasFormat do Prisma', () => {
  it('têm as mesmas chaves', () => {
    expect(Object.keys(CANVAS_FORMATS).sort()).toEqual(Object.values(CanvasFormat).sort());
  });
});
