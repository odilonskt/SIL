import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SocialPlatform } from '../../../generated/prisma/client';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { deleteOwned, updateOwned } from '../shared/prisma/owned-write';
import { PrismaService } from '../shared/prisma/prisma.service';
import {
  CreateChannelSignatureDto,
  UpdateChannelSignatureDto,
} from './dto/create-channel-signature.dto';
import { placeholdersUsedIn } from './utils/render-template';
import { MAX_LIST_ITEMS } from '../shared/pagination/max-list-items';

// ChannelSignature SHALL NOT conter {link} nem variáveis de preço (spec
// "Assinatura por canal") — ela nunca carrega o CTA/link de afiliado nem
// preço, só identidade/rodapé.
const FORBIDDEN_SIGNATURE_VARIABLES = ['link', 'preco', 'preco_original', 'desconto'];

function assertValidSignatureBody(body: string): void {
  const used = placeholdersUsedIn(body);
  const forbidden = used.filter((v) => FORBIDDEN_SIGNATURE_VARIABLES.includes(v));
  if (forbidden.length > 0) {
    throw new BadRequestException(
      `Assinatura não pode conter: ${forbidden.join(', ')} (link e preço são sempre do post, nunca da assinatura)`,
    );
  }
}

@Injectable()
export class ChannelSignatureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
  ) {}

  async create(userId: string, dto: CreateChannelSignatureDto) {
    assertValidSignatureBody(dto.body);

    if (dto.connectionId) {
      const connection = await this.prisma.socialConnection.findFirst({
        where: { id: dto.connectionId, userId },
        select: { id: true },
      });
      if (!connection) {
        throw new NotFoundException('Conexão não encontrada');
      }
    }

    await this.planAccess.assertCanCreateChannelSignature(userId);

    return this.prisma.channelSignature.create({
      data: {
        userId,
        body: dto.body,
        connectionId: dto.connectionId ?? null,
        platform: dto.platform ?? null,
      },
    });
  }

  findAll(userId: string) {
    return this.prisma.channelSignature.findMany({
      where: { userId },
      select: {
        id: true,
        connectionId: true,
        platform: true,
        body: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: MAX_LIST_ITEMS,
    });
  }

  async update(userId: string, id: string, dto: UpdateChannelSignatureDto) {
    assertValidSignatureBody(dto.body);

    await updateOwned(this.prisma.channelSignature, {
      id,
      userId,
      data: { body: dto.body },
      notFoundMessage: 'Assinatura não encontrada',
    });

    return this.prisma.channelSignature.findFirst({ where: { id, userId } });
  }

  async remove(userId: string, id: string) {
    await deleteOwned(this.prisma.channelSignature, {
      id,
      userId,
      notFoundMessage: 'Assinatura não encontrada',
    });

    return { message: 'Assinatura removida com sucesso' };
  }

  /**
   * Resolução "mais específico vence" (design.md D4): se existir assinatura
   * pra essa connectionId exata, usa ela; senão cai pra assinatura da
   * platform; senão, nenhuma (string vazia).
   */
  async resolveForTarget(
    userId: string,
    target: { connectionId?: string; platform?: SocialPlatform },
  ): Promise<string> {
    if (target.connectionId) {
      const byConnection = await this.prisma.channelSignature.findFirst({
        where: { userId, connectionId: target.connectionId },
        select: { body: true },
      });
      if (byConnection) return byConnection.body;
    }

    if (target.platform) {
      const byPlatform = await this.prisma.channelSignature.findFirst({
        where: { userId, platform: target.platform },
        select: { body: true },
      });
      if (byPlatform) return byPlatform.body;
    }

    return '';
  }
}
