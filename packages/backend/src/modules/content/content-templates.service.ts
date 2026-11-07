import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { deleteOwned, updateOwned } from '../shared/prisma/owned-write';
import { PrismaService } from '../shared/prisma/prisma.service';
import {
  CreateContentTemplateDto,
  UpdateContentTemplateDto,
} from './dto/create-content-template.dto';
import {
  UnknownTemplateVariableError,
  templateHasLink,
  validateTemplateVariables,
} from './utils/render-template';
import { MAX_LIST_ITEMS } from '../shared/pagination/max-list-items';

/** Converte o erro de domínio de variável desconhecida num 400 limpo pro cliente. */
function assertValidBody(body: string): void {
  try {
    validateTemplateVariables(body);
  } catch (error) {
    if (error instanceof UnknownTemplateVariableError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}

@Injectable()
export class ContentTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
  ) {}

  async create(userId: string, dto: CreateContentTemplateDto) {
    assertValidBody(dto.body);
    await this.planAccess.assertCanCreateTemplate(userId);

    return this.prisma.contentTemplate.create({
      data: { userId, name: dto.name, body: dto.body },
    });
  }

  findAll(userId: string) {
    return this.prisma.contentTemplate.findMany({
      where: { userId },
      select: { id: true, name: true, body: true, createdAt: true, updatedAt: true },
      orderBy: { createdAt: 'desc' },
      take: MAX_LIST_ITEMS,
    });
  }

  async update(userId: string, id: string, dto: UpdateContentTemplateDto) {
    if (dto.body !== undefined) {
      assertValidBody(dto.body);
    }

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

  /**
   * Carrega um template escopado por dono (404, nunca 403, pra não vazar
   * existência) e garante a regra de "canal de venda" (design.md D2: todo
   * SocialPlatform deste produto é canal de venda) antes de ele ser usado
   * numa prévia ou numa campanha.
   */
  async getOwnedForUse(userId: string, id: string) {
    const template = await this.prisma.contentTemplate.findFirst({ where: { id, userId } });
    if (!template) {
      throw new NotFoundException('Template não encontrado');
    }
    if (!templateHasLink(template.body)) {
      throw new BadRequestException(
        'Template sem {link} não pode ser usado em nenhum canal (todo canal deste produto é canal de venda)',
      );
    }
    return template;
  }
}
