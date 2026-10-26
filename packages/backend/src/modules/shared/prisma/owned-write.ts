import { NotFoundException } from '@nestjs/common';

interface BatchPayload {
  count: number;
}

interface OwnedUpdateDelegate<TData> {
  updateMany(args: { where: Record<string, unknown>; data: TData }): Promise<BatchPayload>;
}

interface OwnedDeleteDelegate {
  deleteMany(args: { where: Record<string, unknown> }): Promise<BatchPayload>;
}

/**
 * Atualiza um recurso só se `id` pertencer a `userId`, numa única operação
 * atômica (sem checagem de posse separada da escrita). Lança 404 se o
 * recurso não existir ou pertencer a outro usuário — as duas situações são
 * indistinguíveis pra quem chamou, de propósito (não vazar existência).
 */
export async function updateOwned<TData>(
  delegate: OwnedUpdateDelegate<TData>,
  params: { id: string; userId: string; data: TData; notFoundMessage?: string },
): Promise<void> {
  const { id, userId, data, notFoundMessage } = params;
  const result = await delegate.updateMany({ where: { id, userId }, data });

  if (result.count !== 1) {
    throw new NotFoundException(notFoundMessage ?? 'Recurso não encontrado');
  }
}

/**
 * Remove um recurso só se `id` pertencer a `userId`, numa única operação
 * atômica. Lança 404 se o recurso não existir ou pertencer a outro usuário.
 */
export async function deleteOwned(
  delegate: OwnedDeleteDelegate,
  params: { id: string; userId: string; notFoundMessage?: string },
): Promise<void> {
  const { id, userId, notFoundMessage } = params;
  const result = await delegate.deleteMany({ where: { id, userId } });

  if (result.count !== 1) {
    throw new NotFoundException(notFoundMessage ?? 'Recurso não encontrado');
  }
}
