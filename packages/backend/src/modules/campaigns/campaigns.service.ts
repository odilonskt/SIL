import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { renderTemplate } from '../content/utils/render-template';
import { PublisherRegistryService } from '../automation/publishers/publisher-registry.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateCampaignDto, UpdateCampaignDto } from './dto/create-campaign.dto';
import { CampaignQueueService } from './queue/campaign-queue.service';

const CAMPAIGN_DETAIL_INCLUDE = {
  template: true,
  connection: true,
  products: { include: { product: true } },
} as const;

@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planAccess: PlanAccessService,
    private readonly publisherRegistry: PublisherRegistryService,
    private readonly campaignQueue: CampaignQueueService,
  ) {}

  async create(userId: string, dto: CreateCampaignDto) {
    await this.assertTemplateOwnership(userId, dto.templateId);
    await this.assertConnectionOwnership(userId, dto.connectionId);

    const products = await this.prisma.product.findMany({
      where: { id: { in: dto.productIds } },
      select: { id: true },
    });
    if (products.length !== dto.productIds.length) {
      throw new NotFoundException(
        'Um ou mais produtos selecionados não foram encontrados',
      );
    }

    return this.prisma.campaign.create({
      data: {
        userId,
        name: dto.name,
        templateId: dto.templateId,
        connectionId: dto.connectionId,
        intervalMinutes: dto.intervalMinutes,
        products: {
          create: dto.productIds.map((productId) => ({ productId })),
        },
      },
      include: CAMPAIGN_DETAIL_INCLUDE,
    });
  }

  findAll(userId: string) {
    return this.prisma.campaign.findMany({
      where: { userId },
      include: CAMPAIGN_DETAIL_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  }

  findOne(userId: string, id: string) {
    return this.getOwnedWithDetails(userId, id);
  }

  async update(userId: string, id: string, dto: UpdateCampaignDto) {
    await this.getOwnedWithDetails(userId, id);
    return this.prisma.campaign.update({
      where: { id },
      data: dto,
      include: CAMPAIGN_DETAIL_INCLUDE,
    });
  }

  async activate(userId: string, id: string) {
    const campaign = await this.getOwnedWithDetails(userId, id);
    await this.assertRunnable(userId, campaign);

    const updated = await this.prisma.campaign.update({
      where: { id },
      data: { status: 'ACTIVE' },
    });

    await this.campaignQueue.upsertRepeatable(id, campaign.intervalMinutes);

    return updated;
  }

  async pause(userId: string, id: string) {
    await this.getOwnedWithDetails(userId, id);

    const updated = await this.prisma.campaign.update({
      where: { id },
      data: { status: 'PAUSED' },
    });

    await this.campaignQueue.removeRepeatable(id);

    return updated;
  }

  findCampaignOwner(campaignId: string) {
    return this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { userId: true },
    });
  }

  async runOnce(userId: string, id: string) {
    const campaign = await this.getOwnedWithDetails(userId, id);

    if (campaign.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'A campanha precisa estar ACTIVE para poder rodar',
      );
    }
    await this.assertRunnable(userId, campaign);

    const approvedProducts = campaign.products
      .map((campaignProduct) => campaignProduct.product)
      .filter((product) => product.status === 'APPROVED');

    const product =
      approvedProducts[Math.floor(Math.random() * approvedProducts.length)];

    const message = renderTemplate(campaign.template.body, {
      productName: product.name,
      productDescription: product.description,
    });

    const publisher = this.publisherRegistry.resolve(
      campaign.connection.platform,
    );
    const result = await publisher.publish(campaign.connection.credential, {
      message,
    });

    const salesPost = await this.prisma.salesPost.create({
      data: {
        userId,
        message,
        status: result.success ? 'SENT' : 'FAILED',
        targets: {
          create: [
            {
              connectionId: campaign.connectionId,
              status: result.success ? 'SENT' : 'FAILED',
              sentAt: result.success ? new Date() : null,
              errorMessage: result.errorMessage,
            },
          ],
        },
      },
      select: { id: true, message: true, status: true },
    });

    await this.prisma.auditLog.create({
      data: {
        action: result.success ? 'AUTOMATION_STARTED' : 'AUTOMATION_FAILED',
        entity: 'Campaign',
        entityId: id,
        userId,
      },
    });

    return { salesPost, product: { id: product.id, name: product.name } };
  }

  private async assertRunnable(
    userId: string,
    campaign: Awaited<ReturnType<typeof this.getOwnedWithDetails>>,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true },
    });
    if (!user?.isActive) {
      throw new ForbiddenException('Usuário inativo');
    }

    const hasApiAccess = await this.planAccess.hasApiAccess(userId);
    if (!hasApiAccess) {
      throw new ForbiddenException(
        'O plano atual não permite automações de divulgação',
      );
    }

    if (!campaign.connection.isActive) {
      throw new ForbiddenException('O canal desta campanha está desativado');
    }

    const hasApprovedProduct = campaign.products.some(
      (campaignProduct) => campaignProduct.product.status === 'APPROVED',
    );
    if (!hasApprovedProduct) {
      throw new ForbiddenException(
        'A campanha não tem nenhum produto aprovado para divulgar',
      );
    }
  }

  private async getOwnedWithDetails(userId: string, id: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id, userId },
      include: CAMPAIGN_DETAIL_INCLUDE,
    });

    if (!campaign) {
      throw new NotFoundException('Campanha não encontrada');
    }

    return campaign;
  }

  private async assertTemplateOwnership(userId: string, templateId: string) {
    const template = await this.prisma.contentTemplate.findFirst({
      where: { id: templateId, userId },
      select: { id: true },
    });
    if (!template) {
      throw new NotFoundException('Template não encontrado');
    }
  }

  private async assertConnectionOwnership(
    userId: string,
    connectionId: string,
  ) {
    const connection = await this.prisma.socialConnection.findFirst({
      where: { id: connectionId, userId },
      select: { id: true },
    });
    if (!connection) {
      throw new NotFoundException('Conexão não encontrada');
    }
  }
}
