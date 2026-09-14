import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import {
  CreateContentTemplateDto,
  UpdateContentTemplateDto,
} from './dto/create-content-template.dto';

@Injectable()
export class ContentTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, dto: CreateContentTemplateDto) {
    return this.prisma.contentTemplate.create({
      data: { userId, name: dto.name, body: dto.body },
    });
  }

  findAll(userId: string) {
    return this.prisma.contentTemplate.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async update(userId: string, id: string, dto: UpdateContentTemplateDto) {
    await this.assertOwnership(userId, id);
    return this.prisma.contentTemplate.update({
      where: { id },
      data: dto,
    });
  }

  async remove(userId: string, id: string) {
    await this.assertOwnership(userId, id);
    await this.prisma.contentTemplate.delete({ where: { id } });
    return { message: 'Template removido com sucesso' };
  }

  private async assertOwnership(userId: string, id: string) {
    const template = await this.prisma.contentTemplate.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!template) {
      throw new NotFoundException('Template não encontrado');
    }
  }
}
