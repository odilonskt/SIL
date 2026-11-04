import { TwoFactorService } from './two-factor.service';

describe('TwoFactorService brand', () => {
  it('usa SIL como emissor no otpauth URL', async () => {
    const prisma = { user: { update: jest.fn().mockResolvedValue({}) } };
    const crypto = { encrypt: jest.fn().mockReturnValue('enc') };
    const service = new TwoFactorService(prisma as never, crypto as never);

    const { otpauthUrl } = await service.setup('u1', 'a@b.com');

    expect(otpauthUrl).toContain('issuer=SIL');
    expect(otpauthUrl).not.toMatch(/feedback/i);
  });
});
