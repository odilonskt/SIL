import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { UpdateUserDto } from './dto/update-user.dto';

const USER_SUMMARY_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(page = 1, limit = 20, search?: string) {
    const skip = (page - 1) * limit;
    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: USER_SUMMARY_SELECT,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      users,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async update(adminUserId: string, targetUserId: string, dto: UpdateUserDto) {
    // Evita que um admin se auto-rebaixe/desative por aqui e fique trancado
    // fora do painel — mudanças na própria conta passam por /auth.
    if (targetUserId === adminUserId) {
      throw new ForbiddenException('Você não pode alterar sua própria conta por aqui');
    }

    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true },
    });
    if (!target) {
      throw new NotFoundException('Usuário não encontrado');
    }

    // Numa transação só: a conta não pode ficar desativada com sessão ou chave viva (BR-USER-004).
    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: targetUserId },
        data: dto,
        select: USER_SUMMARY_SELECT,
      });

      if (dto.role !== undefined || dto.isActive === false) {
        // O papel e o status ativo vêm gravados no próprio JWT — sem revogar
        // as sessões existentes, uma conta rebaixada ou desativada continuaria
        // com acesso total até o token expirar sozinho (até 7 dias).
        await tx.session.deleteMany({ where: { userId: targetUserId } });
      }
      if (dto.isActive === false) {
        // Reativar não devolve as chaves: uma delas pode ter sido o motivo da desativação.
        await tx.apiKey.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return user;
    });

    if (dto.role !== undefined) {
      await this.prisma.auditLog.create({
        data: {
          action: 'USER_ROLE_CHANGED',
          entity: 'User',
          entityId: targetUserId,
          userId: adminUserId,
        },
      });
    }
    if (dto.isActive !== undefined) {
      await this.prisma.auditLog.create({
        data: {
          action: dto.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
          entity: 'User',
          entityId: targetUserId,
          userId: adminUserId,
        },
      });
    }

    return updated;
  }
}
