import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import {
  CreateSocialConnectionDto,
  UpdateSocialConnectionDto,
} from './dto/create-social-connection.dto';

const CONNECTION_SUMMARY_SELECT = {
  id: true,
  platform: true,
  label: true,
  isActive: true,
  createdAt: true,
} as const;

@Injectable()
export class SocialConnectionsService {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, dto: CreateSocialConnectionDto) {
    return this.prisma.socialConnection.create({
      data: {
        userId,
        platform: dto.platform,
        label: dto.label,
        credential: dto.credential,
      },
      select: CONNECTION_SUMMARY_SELECT,
    });
  }

  findAll(userId: string) {
    return this.prisma.socialConnection.findMany({
      where: { userId },
      select: CONNECTION_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateSocialConnectionDto,
  ) {
    await this.assertOwnership(userId, id);

    return this.prisma.socialConnection.update({
      where: { id },
      data: dto,
      select: CONNECTION_SUMMARY_SELECT,
    });
  }

  async remove(userId: string, id: string) {
    await this.assertOwnership(userId, id);
    await this.prisma.socialConnection.delete({ where: { id } });
    return { message: 'Conexão removida com sucesso' };
  }

  private async assertOwnership(userId: string, id: string) {
    const connection = await this.prisma.socialConnection.findFirst({
      where: { id, userId },
      select: { id: true },
    });

    if (!connection) {
      throw new NotFoundException('Conexão não encontrada');
    }
  }
}
