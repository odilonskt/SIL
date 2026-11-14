import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ChannelAnalyticsQueryDto } from './channel-analytics-query.dto';

describe('ChannelAnalyticsQueryDto', () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });
  const run = (value: unknown) =>
    pipe.transform(value, { type: 'query', metatype: ChannelAnalyticsQueryDto });

  it.each(['weekly', 'monthly'])('aceita period=%s', async (period) => {
    await expect(run({ period })).resolves.toMatchObject({ period });
  });

  it('aceita period ausente (o controller usa weekly)', async () => {
    await expect(run({})).resolves.toEqual({});
  });

  it.each(['yearly', 'WEEKLY', '', '7'])('period=%j responde 400', async (period) => {
    await expect(run({ period })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('ignora parâmetros desconhecidos (userId do cliente não entra)', async () => {
    await expect(run({ period: 'weekly', userId: 'outro' })).resolves.toEqual({ period: 'weekly' });
  });
});
