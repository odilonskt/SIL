import { NotFoundException } from '@nestjs/common';
import { deleteOwned, updateOwned } from './owned-write';

describe('updateOwned', () => {
  it('atualiza quando o recurso pertence ao usuário', async () => {
    const delegate = { updateMany: jest.fn().mockResolvedValue({ count: 1 }) };

    await updateOwned(delegate, { id: 'res-1', userId: 'user-1', data: { name: 'novo' } });

    expect(delegate.updateMany).toHaveBeenCalledWith({
      where: { id: 'res-1', userId: 'user-1' },
      data: { name: 'novo' },
    });
  });

  it('lança 404 quando o recurso pertence a outro usuário', async () => {
    const delegate = { updateMany: jest.fn().mockResolvedValue({ count: 0 }) };

    await expect(
      updateOwned(delegate, { id: 'res-1', userId: 'user-2', data: { name: 'novo' } }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lança 404 quando o recurso não existe', async () => {
    const delegate = { updateMany: jest.fn().mockResolvedValue({ count: 0 }) };

    await expect(
      updateOwned(delegate, { id: 'inexistente', userId: 'user-1', data: { name: 'novo' } }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('duas escritas concorrentes pro mesmo recurso não se misturam: só o dono atual é afetado', async () => {
    // Simula o que o WHERE { id, userId } garante atomicamente no Postgres:
    // entre a criação do rascunho e esta chamada, o recurso passou a
    // pertencer a 'user-2' — a tentativa de 'user-1' (dono antigo) não afeta
    // nenhuma linha, concorrente com a tentativa legítima de 'user-2'.
    const updateMany = jest.fn((args: { where: Record<string, unknown> }) =>
      Promise.resolve({ count: args.where.userId === 'user-2' ? 1 : 0 }),
    );
    const delegate = { updateMany };

    const [legitimo, antigoDono] = await Promise.allSettled([
      updateOwned(delegate, { id: 'res-1', userId: 'user-2', data: { name: 'novo' } }),
      updateOwned(delegate, { id: 'res-1', userId: 'user-1', data: { name: 'novo' } }),
    ]);

    expect(legitimo.status).toBe('fulfilled');
    expect(antigoDono.status).toBe('rejected');
    if (antigoDono.status === 'rejected') {
      expect(antigoDono.reason).toBeInstanceOf(NotFoundException);
    }
  });
});

describe('deleteOwned', () => {
  it('remove quando o recurso pertence ao usuário', async () => {
    const delegate = { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) };

    await deleteOwned(delegate, { id: 'res-1', userId: 'user-1' });

    expect(delegate.deleteMany).toHaveBeenCalledWith({ where: { id: 'res-1', userId: 'user-1' } });
  });

  it('lança 404 quando o recurso pertence a outro usuário', async () => {
    const delegate = { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) };

    await expect(deleteOwned(delegate, { id: 'res-1', userId: 'user-2' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lança 404 quando o recurso não existe', async () => {
    const delegate = { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) };

    await expect(
      deleteOwned(delegate, { id: 'inexistente', userId: 'user-1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
