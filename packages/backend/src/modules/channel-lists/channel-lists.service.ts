import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { deleteOwned, updateOwned } from '../shared/prisma/owned-write';
import { PrismaService } from '../shared/prisma/prisma.service';

// Nunca selecionar `credential`: a lista só precisa identificar a conexão.
const LIST_SELECT = {
  id: true,
  name: true,
  createdAt: true,
  updatedAt: true,
  items: {
    orderBy: { createdAt: 'asc' as const },
    select: {
      createdAt: true,
      socialConnection: { select: { id: true, label: true, platform: true, isActive: true } },
    },
  },
} satisfies Prisma.ChannelListSelect;

const CONNECTION_NOT_FOUND = 'Conexão não encontrada';
const LIST_NOT_FOUND = 'Lista não encontrada';

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

@Injectable()
export class ChannelListsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
  ) {}

  async create(userId: string, name: string) {
    await this.planAccess.assertCanCreateChannelList(userId);

    try {
      return await this.prisma.channelList.create({
        data: { userId, name },
        select: LIST_SELECT,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Você já tem uma lista com esse nome');
      }
      throw error;
    }
  }

  findAll(userId: string) {
    return this.prisma.channelList.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: LIST_SELECT,
    });
  }

  async findOne(userId: string, id: string) {
    const list = await this.prisma.channelList.findFirst({
      where: { id, userId },
      select: LIST_SELECT,
    });
    if (!list) {
      throw new NotFoundException(LIST_NOT_FOUND);
    }
    return list;
  }

  async rename(userId: string, id: string, name: string) {
    try {
      await updateOwned(this.prisma.channelList, {
        id,
        userId,
        data: { name },
        notFoundMessage: LIST_NOT_FOUND,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Você já tem uma lista com esse nome');
      }
      throw error;
    }
    return this.findOne(userId, id);
  }

  async remove(userId: string, id: string) {
    await deleteOwned(this.prisma.channelList, {
      id,
      userId,
      notFoundMessage: LIST_NOT_FOUND,
    });
    return { message: 'Lista removida com sucesso' };
  }

  /**
   * Lista e conexão precisam ser do usuário; as duas ausências respondem 404 igual a "é de outro
   * usuário" (não revela existência). Só depois vem o teto de itens do plano.
   */
  async addItem(userId: string, channelListId: string, connectionId: string) {
    const list = await this.prisma.channelList.findFirst({
      where: { id: channelListId, userId },
      select: { id: true },
    });
    if (!list) {
      throw new NotFoundException(LIST_NOT_FOUND);
    }

    const connection = await this.prisma.socialConnection.findFirst({
      where: { id: connectionId, userId },
      select: { id: true },
    });
    if (!connection) {
      throw new NotFoundException(CONNECTION_NOT_FOUND);
    }

    await this.planAccess.assertCanAddChannelListItem(userId, channelListId);

    try {
      await this.prisma.channelListItem.create({
        data: { channelListId, socialConnectionId: connectionId },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Esse canal já está na lista');
      }
      throw error;
    }

    return this.findOne(userId, channelListId);
  }

  async removeItem(userId: string, channelListId: string, connectionId: string) {
    const result = await this.prisma.channelListItem.deleteMany({
      where: { channelListId, socialConnectionId: connectionId, channelList: { userId } },
    });
    if (result.count !== 1) {
      throw new NotFoundException('Canal não está nessa lista');
    }
    return this.findOne(userId, channelListId);
  }
}
