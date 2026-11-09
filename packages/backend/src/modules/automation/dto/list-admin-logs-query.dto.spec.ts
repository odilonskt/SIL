import { ValidationPipe } from '@nestjs/common';
import { ListAdminLogsQueryDto } from './list-admin-logs-query.dto';

// Mesmas opções do ValidationPipe global em main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const check = (query: object): Promise<unknown> =>
  pipe.transform(query, { type: 'query', metatype: ListAdminLogsQueryDto }) as Promise<unknown>;

describe('ListAdminLogsQueryDto (#74)', () => {
  it('aceita a consulta sem filtros', async () => {
    await expect(check({})).resolves.toEqual({});
  });

  it('filtro vazio (?platform=&status=) vale como sem filtro, como antes', async () => {
    await expect(check({ platform: '', status: '' })).resolves.toEqual({});
  });

  it('aceita plataforma e status válidos', async () => {
    await expect(check({ platform: 'TELEGRAM', status: 'SENT' })).resolves.toMatchObject({
      platform: 'TELEGRAM',
      status: 'SENT',
    });
  });

  it.each([
    ['platform', 'ORKUT'],
    ['platform', 'telegram'],
    ['status', 'ENVIADO'],
    ['status', "SENT' OR 1=1"],
  ])('%s=%s vira 400 em vez de erro do Prisma (500)', async (field, value) => {
    await expect(check({ [field]: value })).rejects.toMatchObject({ status: 400 });
  });
});
