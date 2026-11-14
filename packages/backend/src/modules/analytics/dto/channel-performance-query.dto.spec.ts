import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ChannelPerformanceQueryDto } from './channel-performance-query.dto';

describe('ChannelPerformanceQueryDto', () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });
  const run = (value: unknown) =>
    pipe.transform(value, { type: 'query', metatype: ChannelPerformanceQueryDto });

  it.each(['7', '30', '90'])('aceita days=%s (vem string na query, vira número)', async (days) => {
    await expect(run({ days })).resolves.toEqual({ days: Number(days) });
  });

  it('aceita days ausente (o controller usa 30)', async () => {
    await expect(run({})).resolves.toEqual({});
  });

  it.each(['6', '91', '0', '-1', '1.5', 'abc', ''])('days=%j responde 400', async (days) => {
    await expect(run({ days })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('ignora parâmetros desconhecidos (userId do cliente não entra)', async () => {
    await expect(run({ days: '30', userId: 'outro' })).resolves.toEqual({ days: 30 });
  });
});
