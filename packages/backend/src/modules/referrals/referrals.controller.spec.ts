import { ValidationPipe } from '@nestjs/common';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { ValidateReferralDto } from './dto/validate-referral.dto';
import { ReferralsController } from './referrals.controller';
import { ReferralsService } from './referrals.service';

describe('ReferralsController', () => {
  const service = { getMine: jest.fn(), validate: jest.fn() };
  const controller = new ReferralsController(service as unknown as ReferralsService);
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true });
  const meta = { type: 'query', metatype: ValidateReferralDto } as const;

  it('me usa só o userId da sessão', async () => {
    service.getMine.mockResolvedValue({ code: 'X' });
    await controller.getMine({ userId: 'u1' } as never);
    expect(service.getMine).toHaveBeenCalledWith('u1');
  });

  it('me não é público; validate é público com throttle estrito no default', () => {
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, ReferralsController.prototype.getMine),
    ).toBeUndefined();
    const handler = ReferralsController.prototype.validate;
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(10);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', handler)).toBe(60000);
    expect(Reflect.getMetadata('THROTTLER:SKIPdefault', handler)).toBeUndefined();
  });

  it.each([undefined, '', 'abc', 'ABCDEFG', 'ABCDEFGHI', 'ABCDEF0O', 'abcdefgh'])(
    'validate rejeita code %j com 400',
    async (code) => {
      await expect(pipe.transform({ code }, meta)).rejects.toMatchObject({ status: 400 });
    },
  );

  it('validate aceita código bem formado', async () => {
    await expect(pipe.transform({ code: 'ABCDEFGH' }, meta)).resolves.toMatchObject({
      code: 'ABCDEFGH',
    });
  });
});
