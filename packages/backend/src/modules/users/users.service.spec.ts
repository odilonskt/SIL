import { UsersService } from './users.service';

function build() {
  const tx = {
    user: { update: jest.fn().mockResolvedValue({ id: 'u1' }) },
    session: { deleteMany: jest.fn() },
    apiKey: { updateMany: jest.fn() },
  };
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'u1' }) },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  return { tx, prisma, service: new UsersService(prisma as never) };
}

describe('UsersService.update: desativação (BR-USER-004)', () => {
  it('desativa, derruba sessões e revoga as chaves de API numa transação só', async () => {
    const { tx, prisma, service } = build();

    await service.update('admin', 'u1', { isActive: false });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.user.update).toHaveBeenCalled();
    expect(tx.session.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
    expect(tx.apiKey.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('falha ao revogar as chaves derruba a transação (nada de auditoria de desativado)', async () => {
    const { tx, prisma, service } = build();
    tx.apiKey.updateMany.mockRejectedValue(new Error('banco fora'));

    await expect(service.update('admin', 'u1', { isActive: false })).rejects.toThrow('banco fora');
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('reativar não mexe nas chaves nem nas sessões', async () => {
    const { tx, service } = build();

    await service.update('admin', 'u1', { isActive: true });

    expect(tx.session.deleteMany).not.toHaveBeenCalled();
    expect(tx.apiKey.updateMany).not.toHaveBeenCalled();
  });
});
