import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import { AwinLinkBuilderService } from './awin/awin-link-builder.service';
import {
  getCredentialSchema,
  hasRemoteVerification,
  normalizeCredential,
} from './marketplace-credential-schema';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { SetMarketplaceTagDto } from './dto/set-marketplace-tag.dto';

const TAG_SUMMARY_SELECT = {
  id: true,
  marketplace: true,
  updatedAt: true,
  status: true,
  lastCheckedAt: true,
  lastError: true,
} as const;

/** Mensagem única de "sem ID de afiliado": usada ao gerar link e pelo compose antes de chamar o provider. */
export function missingAffiliateTagMessage(marketplace: string): string {
  return `Configure seu ID de afiliado para ${marketplace} antes de gerar links (PUT /marketplace-tags)`;
}

@Injectable()
export class MarketplaceTagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialCrypto: CredentialCryptoService,
    private readonly awin: AwinLinkBuilderService,
  ) {}

  upsert(userId: string, dto: SetMarketplaceTagDto) {
    // affiliateTag pode ser um ID simples (Mercado Livre, Amazon) ou um JSON
    // com token de API de verdade (marketplaces atendidos pela Awin) —
    // criptografado em repouso pra cobrir os dois casos com segurança.
    let normalized: string;
    try {
      normalized = normalizeCredential(dto.marketplace, dto.affiliateTag);
    } catch (err) {
      const field = err instanceof Error ? err.message : 'affiliateTag';
      throw new BadRequestException(`Campo inválido: ${field}`);
    }
    // Formato único em repouso: JSON com um campo por chave. ID simples vira { tag }.
    const stored =
      getCredentialSchema(dto.marketplace).format === 'plain'
        ? JSON.stringify({ tag: normalized })
        : normalized;
    const encrypted = this.credentialCrypto.encrypt(stored);

    return this.prisma.marketplaceTag.upsert({
      where: {
        userId_marketplace: { userId, marketplace: dto.marketplace },
      },
      update: { affiliateTag: encrypted, status: 'PENDING', lastCheckedAt: null, lastError: null },
      create: {
        userId,
        marketplace: dto.marketplace,
        affiliateTag: encrypted,
      },
      select: TAG_SUMMARY_SELECT,
    });
  }

  /** Catálogo público de campos por marketplace (sem valores de ninguém). */
  listProviders() {
    return Object.values(Marketplace).map((marketplace) => {
      const schema = getCredentialSchema(marketplace);
      return {
        marketplace,
        availability: schema.availability,
        requiredFieldCount: schema.fields.filter((f) => f.required).length,
        fields: schema.fields.map((f) => ({
          key: f.key,
          label: f.label,
          required: f.required,
          secret: f.secret,
          maxLength: f.maxLength,
          pattern: f.pattern.source,
          helpUrl: f.helpUrl ?? null,
        })),
      };
    });
  }

  /**
   * Teste de conexão. Só há verificação real onde existe API para checar (Awin); nos demais o
   * valor apenas monta a URL, então o estado continua PENDING e a resposta diz que não foi verificado.
   */
  async testConnection(userId: string, marketplace: Marketplace) {
    const tag = await this.prisma.marketplaceTag.findUnique({
      where: { userId_marketplace: { userId, marketplace } },
      select: { affiliateTag: true },
    });
    if (!tag) throw new NotFoundException('Afiliação não configurada para este marketplace');

    if (!hasRemoteVerification(marketplace)) {
      return {
        marketplace,
        status: 'PENDING' as const,
        verified: false,
        message: 'Este programa não tem API para verificar a tag; só o formato foi validado.',
      };
    }

    let status: 'CONNECTED' | 'INVALID';
    let lastError: string | null = null;
    try {
      const ok = await this.awin.verifyCredential(this.credentialCrypto.decrypt(tag.affiliateTag));
      status = ok ? 'CONNECTED' : 'INVALID';
      if (!ok) lastError = 'Token inválido ou conta de publisher não encontrada';
    } catch {
      // Falha do provedor (timeout, 5xx) não prova credencial ruim: não grava INVALID.
      throw new BadRequestException(
        'Não foi possível verificar agora. Tente novamente em instantes.',
      );
    }

    await this.prisma.marketplaceTag.update({
      where: { userId_marketplace: { userId, marketplace } },
      data: { status, lastCheckedAt: new Date(), lastError },
    });
    return { marketplace, status, verified: true, message: lastError };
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

  /** Só confere se o usuário configurou a tag (sem descriptografar): checagem barata antes de chamadas externas. */
  async hasTag(userId: string, marketplace: SetMarketplaceTagDto['marketplace']) {
    const count = await this.prisma.marketplaceTag.count({ where: { userId, marketplace } });
    return count > 0;
  }

  /** Uso interno (AffiliateLinksService) — nunca exposto via controller. */
  async getDecryptedTag(userId: string, marketplace: SetMarketplaceTagDto['marketplace']) {
    const tag = await this.prisma.marketplaceTag.findUnique({
      where: { userId_marketplace: { userId, marketplace } },
      select: { affiliateTag: true },
    });
    if (!tag) return null;
    return this.unwrapForProvider(marketplace, this.credentialCrypto.decrypt(tag.affiliateTag));
  }

  /**
   * Os providers de ID simples esperam a string; o valor novo é `{ "tag": "..." }`. Valor antigo
   * (string crua, gravada antes do formato JSON) passa direto: o padrão do campo não admite `{`,
   * então nunca é confundido com JSON. Dispensa migração em massa de dados criptografados.
   */
  private unwrapForProvider(marketplace: Marketplace, value: string): string {
    if (getCredentialSchema(marketplace).format !== 'plain') return value;
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed === 'object' && parsed !== null) {
        const tag = (parsed as { tag?: unknown }).tag;
        if (typeof tag === 'string') return tag;
      }
    } catch {
      // string crua legada
    }
    return value;
  }
}
