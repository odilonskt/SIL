import { Injectable } from '@nestjs/common';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { deleteOwned, updateOwned } from '../shared/prisma/owned-write';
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

const ADMIN_CONNECTION_SELECT = {
  ...CONNECTION_SUMMARY_SELECT,
  user: { select: { id: true, name: true, email: true } },
} as const;

@Injectable()
export class SocialConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialCrypto: CredentialCryptoService,
  ) {}

  async create(userId: string, dto: CreateSocialConnectionDto) {
    const connection = await this.prisma.socialConnection.create({
      data: {
        userId,
        platform: dto.platform,
        label: dto.label,
        credential: this.credentialCrypto.encrypt(dto.credential),
      },
      select: CONNECTION_SUMMARY_SELECT,
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'SOCIAL_CONNECTION_CREATED',
        entity: 'SocialConnection',
        entityId: connection.id,
        userId,
      },
    });

    return connection;
  }

  findAll(userId: string) {
    return this.prisma.socialConnection.findMany({
      where: { userId },
      select: CONNECTION_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Visão de admin: todos os bots/canais cadastrados na plataforma, de todos os usuários. */
  findAllForAdmin() {
    return this.prisma.socialConnection.findMany({
      select: ADMIN_CONNECTION_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async update(userId: string, id: string, dto: UpdateSocialConnectionDto) {
    await updateOwned(this.prisma.socialConnection, {
      id,
      userId,
      notFoundMessage: 'Conexão não encontrada',
      data: {
        ...dto,
        credential:
          dto.credential !== undefined ? this.credentialCrypto.encrypt(dto.credential) : undefined,
      },
    });

    // AuditLog só na rotação de credencial (#74), não em toda atualização
    // (trocar só o label não é um evento de segurança).
    if (dto.credential !== undefined) {
      await this.prisma.auditLog.create({
        data: {
          action: 'SOCIAL_CONNECTION_UPDATED',
          entity: 'SocialConnection',
          entityId: id,
          userId,
        },
      });
    }

    return this.prisma.socialConnection.findFirst({
      where: { id, userId },
      select: CONNECTION_SUMMARY_SELECT,
    });
  }

  async remove(userId: string, id: string) {
    await deleteOwned(this.prisma.socialConnection, {
      id,
      userId,
      notFoundMessage: 'Conexão não encontrada',
    });

    await this.prisma.auditLog.create({
      data: {
        action: 'SOCIAL_CONNECTION_REVOKED',
        entity: 'SocialConnection',
        entityId: id,
        userId,
      },
    });

    return { message: 'Conexão removida com sucesso' };
  }
}
