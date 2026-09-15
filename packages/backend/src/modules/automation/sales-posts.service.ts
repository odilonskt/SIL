import { Injectable, NotFoundException } from '@nestjs/common';
import { SalesPostStatus, SocialPlatform } from '../../../generated/prisma/client';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateSalesPostDto } from './dto/create-sales-post.dto';
import { PublisherRegistryService } from './publishers/publisher-registry.service';

const POST_SUMMARY_SELECT = {
  id: true,
  message: true,
  imageUrl: true,
  status: true,
  createdAt: true,
  targets: {
    select: {
      status: true,
      sentAt: true,
      errorMessage: true,
      connection: { select: { platform: true, label: true } },
    },
  },
} as const;

const ADMIN_LOG_SELECT = {
  id: true,
  status: true,
  sentAt: true,
  errorMessage: true,
  salesPost: { select: { id: true, message: true, createdAt: true } },
  connection: {
    select: {
      id: true,
      platform: true,
      label: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
} as const;

interface DispatchConnection {
  id: string;
  platform: SocialPlatform;
  credential: string;
}

interface DispatchContent {
  message: string;
  imageUrl?: string;
}

@Injectable()
export class SalesPostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly publisherRegistry: PublisherRegistryService,
    private readonly credentialCrypto: CredentialCryptoService,
  ) {}

  async create(userId: string, dto: CreateSalesPostDto) {
    const connections = await this.prisma.socialConnection.findMany({
      where: { id: { in: dto.connectionIds }, userId, isActive: true },
      select: { id: true, platform: true, credential: true },
    });

    if (connections.length !== dto.connectionIds.length) {
      throw new NotFoundException(
        'Uma ou mais conexões selecionadas não foram encontradas',
      );
    }

    const salesPost = await this.prisma.salesPost.create({
      data: {
        userId,
        message: dto.message,
        imageUrl: dto.imageUrl,
        affiliateLinkId: dto.affiliateLinkId,
        status: 'SCHEDULED',
        targets: {
          create: connections.map((connection) => ({
            connectionId: connection.id,
            status: 'SCHEDULED',
          })),
        },
      },
      select: { id: true },
    });

    await this.dispatch(salesPost.id, connections, dto);

    return this.findOne(userId, salesPost.id);
  }

  findAll(userId: string) {
    return this.prisma.salesPost.findMany({
      where: { userId },
      select: POST_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Visão de admin: log de publicações de todos os bots/canais da
   * plataforma, de todos os usuários — sucesso/falha por plataforma,
   * pra análise/auditoria cross-user (não fica restrito a um dono só).
   */
  findAllLogsForAdmin(platform?: SocialPlatform, status?: SalesPostStatus) {
    return this.prisma.salesPostTarget.findMany({
      where: {
        ...(platform ? { connection: { platform } } : {}),
        ...(status ? { status } : {}),
      },
      select: ADMIN_LOG_SELECT,
      orderBy: { id: 'desc' },
      take: 200,
    });
  }

  async findOne(userId: string, id: string) {
    const salesPost = await this.prisma.salesPost.findFirst({
      where: { id, userId },
      select: POST_SUMMARY_SELECT,
    });

    if (!salesPost) {
      throw new NotFoundException('Post não encontrado');
    }

    return salesPost;
  }

  async approve(userId: string, id: string) {
    const salesPost = await this.getOwnedDraft(userId, id);

    const connections = await this.prisma.socialConnection.findMany({
      where: {
        id: { in: salesPost.targets.map((target) => target.connectionId) },
      },
      select: { id: true, platform: true, credential: true },
    });

    await this.dispatch(
      salesPost.id,
      connections,
      { message: salesPost.message, imageUrl: salesPost.imageUrl ?? undefined },
    );

    return this.findOne(userId, id);
  }

  async reject(userId: string, id: string) {
    await this.getOwnedDraft(userId, id);

    await this.prisma.salesPostTarget.updateMany({
      where: { salesPostId: id },
      data: { status: 'CANCELED' },
    });

    return this.prisma.salesPost.update({
      where: { id },
      data: { status: 'CANCELED' },
      select: POST_SUMMARY_SELECT,
    });
  }

  private async getOwnedDraft(userId: string, id: string) {
    const salesPost = await this.prisma.salesPost.findFirst({
      where: { id, userId },
      select: {
        id: true,
        message: true,
        imageUrl: true,
        status: true,
        targets: { select: { connectionId: true } },
      },
    });

    if (!salesPost) {
      throw new NotFoundException('Post não encontrado');
    }
    if (salesPost.status !== 'DRAFT') {
      throw new NotFoundException(
        'Este post já foi aprovado, rejeitado ou enviado',
      );
    }

    return salesPost;
  }

  getPublicFeed() {
    return this.prisma.salesPost.findMany({
      where: {
        targets: {
          some: { status: 'SENT', connection: { platform: 'SAAS_FEED' } },
        },
      },
      select: {
        id: true,
        message: true,
        imageUrl: true,
        createdAt: true,
        affiliateLink: {
          select: { generatedUrl: true, marketplace: true },
        },
        user: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  private async dispatch(
    salesPostId: string,
    connections: DispatchConnection[],
    content: DispatchContent,
  ) {
    const results = await Promise.all(
      connections.map(async (connection) => {
        const publisher = this.publisherRegistry.resolve(connection.platform);
        const credential = this.credentialCrypto.decrypt(connection.credential);
        const result = await publisher.publish(credential, {
          message: content.message,
          imageUrl: content.imageUrl,
        });
        return { connectionId: connection.id, result };
      }),
    );

    await this.prisma.$transaction(
      results.map(({ connectionId, result }) =>
        this.prisma.salesPostTarget.updateMany({
          where: { salesPostId, connectionId },
          data: {
            status: result.success ? 'SENT' : 'FAILED',
            sentAt: result.success ? new Date() : null,
            errorMessage: result.errorMessage,
          },
        }),
      ),
    );

    const allSent = results.every((entry) => entry.result.success);
    await this.prisma.salesPost.update({
      where: { id: salesPostId },
      data: { status: allSent ? 'SENT' : 'FAILED' },
    });
  }
}
