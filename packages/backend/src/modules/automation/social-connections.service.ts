import { Injectable } from '@nestjs/common';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { assertConnectionNotInUse } from '../shared/prisma/connection-usage';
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

  create(userId: string, dto: CreateSocialConnectionDto) {
    return this.prisma.socialConnection.create({
      data: {
        userId,
        platform: dto.platform,
        label: dto.label,
        credential: this.credentialCrypto.encrypt(dto.credential),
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

    return this.prisma.socialConnection.findFirst({
      where: { id, userId },
      select: CONNECTION_SUMMARY_SELECT,
    });
  }

  async remove(userId: string, id: string) {
    // Com envio agendado ou campanha ativa a remoção é recusada (409); conexão de outro usuário segue para o 404.
    await assertConnectionNotInUse(this.prisma, userId, id);

    await deleteOwned(this.prisma.socialConnection, {
      id,
      userId,
      notFoundMessage: 'Conexão não encontrada',
    });

    return { message: 'Conexão removida com sucesso' };
  }
}
