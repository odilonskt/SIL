import { Injectable } from '@nestjs/common';
import { deleteOwned, updateOwned } from '../shared/prisma/owned-write';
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
    await updateOwned(this.prisma.contentTemplate, {
      id,
      userId,
      data: dto,
      notFoundMessage: 'Template não encontrado',
    });

    return this.prisma.contentTemplate.findFirst({ where: { id, userId } });
  }

  async remove(userId: string, id: string) {
    await deleteOwned(this.prisma.contentTemplate, {
      id,
      userId,
      notFoundMessage: 'Template não encontrado',
    });

    return { message: 'Template removido com sucesso' };
  }
}
