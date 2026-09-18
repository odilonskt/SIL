import { Injectable } from '@nestjs/common';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { SetMarketplaceTagDto } from './dto/set-marketplace-tag.dto';

const TAG_SUMMARY_SELECT = {
  id: true,
  marketplace: true,
  updatedAt: true,
} as const;

@Injectable()
export class MarketplaceTagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialCrypto: CredentialCryptoService,
  ) {}

  upsert(userId: string, dto: SetMarketplaceTagDto) {
    // affiliateTag pode ser um ID simples (Mercado Livre, Amazon) ou um JSON
    // com token de API de verdade (marketplaces atendidos pela Awin) —
    // criptografado em repouso pra cobrir os dois casos com segurança.
    const encrypted = this.credentialCrypto.encrypt(dto.affiliateTag);

    return this.prisma.marketplaceTag.upsert({
      where: {
        userId_marketplace: { userId, marketplace: dto.marketplace },
      },
      update: { affiliateTag: encrypted },
      create: {
        userId,
        marketplace: dto.marketplace,
        affiliateTag: encrypted,
      },
      select: TAG_SUMMARY_SELECT,
    });
  }

  findAll(userId: string) {
    // Nunca devolve o valor descriptografado de volta pro frontend — mesma
    // lógica de "mostra só uma vez" das chaves de API: dá pra saber que está
    // configurado e trocar, mas não dá pra ver o valor salvo de novo.
    return this.prisma.marketplaceTag.findMany({
      where: { userId },
      select: TAG_SUMMARY_SELECT,
    });
  }

  /** Uso interno (AffiliateLinksService) — nunca exposto via controller. */
  async getDecryptedTag(userId: string, marketplace: SetMarketplaceTagDto['marketplace']) {
    const tag = await this.prisma.marketplaceTag.findUnique({
      where: { userId_marketplace: { userId, marketplace } },
      select: { affiliateTag: true },
    });
    if (!tag) return null;
    return this.credentialCrypto.decrypt(tag.affiliateTag);
  }
}
