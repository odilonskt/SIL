import { ValidationPipe } from '@nestjs/common';
import { AdminLogsQueryDto } from './admin-logs-query.dto';

// #74: GET /automation/posts/admin/logs recebia platform/status via @Query()
// cru, sem DTO nem @IsEnum — um valor fora do enum chegava direto ao Prisma
// e estourava um 500 em vez de um 400 claro.
describe('AdminLogsQueryDto (#74)', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });
  const validate = (q: object) => pipe.transform(q, { type: 'query', metatype: AdminLogsQueryDto });

  it('rejeita platform fora do enum com 400', async () => {
    await expect(validate({ platform: 'nao-existe' })).rejects.toMatchObject({ status: 400 });
  });

  it('rejeita status fora do enum com 400', async () => {
    await expect(validate({ status: 'nao-existe' })).rejects.toMatchObject({ status: 400 });
  });

  it('aceita platform e status válidos', async () => {
    await expect(validate({ platform: 'TELEGRAM', status: 'SENT' })).resolves.toMatchObject({
      platform: 'TELEGRAM',
      status: 'SENT',
    });
  });

  it('aceita query vazia (ambos opcionais)', async () => {
    await expect(validate({})).resolves.toBeDefined();
  });
});
