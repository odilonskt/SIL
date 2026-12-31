import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { generateApiKey } from './utils/hash-api-key';

const KEY_SUMMARY_SELECT = {
  id: true,
  name: true,
  keyPrefix: true,
  writeAccess: true,
  lastUsedAt: true,
  requestsCount: true,
  expiresAt: true,
  revokedAt: true,
  createdAt: true,
} as const;

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateApiKeyDto) {
    const { rawKey, keyPrefix, keyHash } = generateApiKey();

    const apiKey = await this.prisma.apiKey.create({
      data: {
        userId,
        name: dto.name,
        writeAccess: dto.writeAccess ?? 'NONE',
        keyPrefix,
        keyHash,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
      select: KEY_SUMMARY_SELECT,
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'API_KEY_CREATED',
        entity: 'ApiKey',
        entityId: apiKey.id,
        userId,
      },
    });

    // A chave completa só existe aqui, na resposta de criação — nunca é
    // persistida nem retornada novamente depois disso.
    return { ...apiKey, key: rawKey };
  }

  findAll(userId: string) {
    return this.prisma.apiKey.findMany({
      where: { userId },
      select: KEY_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async revoke(userId: string, id: string) {
    const apiKey = await this.prisma.apiKey.findFirst({
      where: { id, userId },
      select: { id: true, revokedAt: true },
    });

    if (!apiKey) {
      throw new NotFoundException('Chave de API não encontrada');
    }

    if (apiKey.revokedAt) {
      throw new ForbiddenException('Chave de API já revogada');
    }

    await this.prisma.apiKey.update({
      where: { id },
      data: { revokedAt: new Date() },
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'API_KEY_REVOKED',
        entity: 'ApiKey',
        entityId: id,
        userId,
      },
    });

    return { message: 'Chave de API revogada com sucesso' };
  }
}
