import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { CredentialCryptoService } from '../../shared/crypto/credential-crypto.service';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import { MarketplaceTagsService } from '../../marketplace/marketplace-tags.service';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { parseStoreCredential } from '../../marketplace/providers/store-credential';
import { PrismaService } from '../../shared/prisma/prisma.service';

const STATE_TTL_MS = 10 * 60 * 1000;
const AUTHORIZE_URL = 'https://services.tiktokshop.com/open/authorize';
const TOKEN_URL = 'https://auth.tiktok-shops.com/api/v2/token/get';

interface TikTokCredential {
  accessToken: string;
  refreshToken: string;
  openId: string;
}

interface TikTokTokenResponse {
  data?: {
    access_token?: string;
    refresh_token?: string;
    open_id?: string;
  };
  message?: string;
}

export interface TikTokEligibleProduct {
  id: string;
  name: string;
  imageUrl?: string;
  commissionRate?: number;
}

@Injectable()
export class TikTokShopService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly credentialCrypto: CredentialCryptoService,
    private readonly planAccess: PlanAccessService,
    private readonly marketplaceTags: MarketplaceTagsService,
  ) {}

  // App do próprio usuário (cadastrado em Credenciais); nunca do env da plataforma.
  private async getAppCredentials(userId: string): Promise<{ appKey: string; appSecret: string }> {
    const raw = await this.marketplaceTags.getDecryptedTag(userId, 'TIKTOK_SHOP');
    try {
      return parseStoreCredential('TikTok Shop', raw ?? undefined, ['appKey', 'appSecret']);
    } catch {
      throw new BadRequestException(
        'Cadastre o App Key e o App Secret do seu app do TikTok Shop em Credenciais antes de conectar',
      );
    }
  }

  async getAuthorizeUrl(userId: string): Promise<string> {
    const { appKey } = await this.getAppCredentials(userId);

    const state = this.signState(userId);
    // Formato documentado pelo TikTok Shop pro OAuth de parceiro: app_key +
    // state, redirecionando de volta pra redirect_uri cadastrada no Partner
    // Center — não há um parâmetro redirect_uri aqui porque o TikTok Shop
    // usa a URL fixa configurada no cadastro do app, não uma passada em
    // runtime. Verificar contra o Partner Center antes de produção: a doc
    // oficial é uma SPA que não pôde ser lida por aqui.
    return `${AUTHORIZE_URL}?app_key=${encodeURIComponent(appKey)}&state=${encodeURIComponent(state)}`;
  }

  async handleCallback(code: string, state: string): Promise<{ frontendRedirect: string }> {
    const userId = this.verifyState(state);
    const frontendUrl = this.config.get<string>('FRONTEND_URL') || 'http://localhost:3000';

    if (!userId) {
      return { frontendRedirect: `${frontendUrl}/automations?tiktok=invalid_state` };
    }

    try {
      const tokens = await this.exchangeCode(userId, code);

      const existing = await this.prisma.socialConnection.findFirst({
        where: { userId, platform: 'TIKTOK_SHOP' },
        select: { id: true },
      });

      const credential = this.credentialCrypto.encrypt(JSON.stringify(tokens));

      if (existing) {
        await this.prisma.socialConnection.update({
          where: { id: existing.id },
          data: { credential, isActive: true },
        });
      } else {
        // Teto de grupos/canais do plano. Passar do teto cai no `tiktok=error` genérico do catch abaixo.
        await this.prisma.$transaction(async (tx) => {
          await this.planAccess.assertCanCreateConnection(userId, tx);
          await tx.socialConnection.create({
            data: {
              userId,
              platform: 'TIKTOK_SHOP',
              label: 'TikTok Shop',
              credential,
            },
          });
        });
      }

      return { frontendRedirect: `${frontendUrl}/automations?tiktok=connected` };
    } catch {
      return { frontendRedirect: `${frontendUrl}/automations?tiktok=error` };
    }
  }

  async listEligibleProducts(
    userId: string,
    connectionId: string,
  ): Promise<TikTokEligibleProduct[]> {
    const credential = await this.getOwnedCredential(userId, connectionId);

    // Endpoint best-effort pra "produtos já liberados pro criador afiliado"
    // (API affiliate_creator) — nomes exatos de campo não confirmados contra
    // a doc ao vivo (SPA bloqueada pra leitura automática); testar contra o
    // sandbox do Partner Center antes de depender disso em produção.
    const response = await fetchWithTimeout(
      'https://open-api.tiktokglobalshop.com/affiliate_creator/202405/collaborations/open/products/search',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tts-access-token': credential.accessToken,
        },
        body: JSON.stringify({ page_size: 20 }),
      },
    );

    if (!response.ok) {
      throw new BadRequestException('Não foi possível buscar produtos elegíveis no TikTok Shop');
    }

    const body = (await response.json().catch(() => ({}))) as {
      data?: {
        products?: {
          product_id: string;
          product_name: string;
          product_image?: string;
          commission_rate?: number;
        }[];
      };
    };

    return (body.data?.products ?? []).map((p) => ({
      id: p.product_id,
      name: p.product_name,
      imageUrl: p.product_image,
      commissionRate: p.commission_rate,
    }));
  }

  async generateProductLink(
    userId: string,
    connectionId: string,
    productId: string,
  ): Promise<{ link: string }> {
    const credential = await this.getOwnedCredential(userId, connectionId);

    const response = await fetchWithTimeout(
      'https://open-api.tiktokglobalshop.com/affiliate_creator/202405/products/promotion_link',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tts-access-token': credential.accessToken,
        },
        body: JSON.stringify({ product_id: productId }),
      },
    );

    if (!response.ok) {
      throw new BadRequestException('Não foi possível gerar o link de promoção no TikTok Shop');
    }

    const body = (await response.json().catch(() => ({}))) as {
      data?: { promotion_link?: string };
    };

    if (!body.data?.promotion_link) {
      throw new BadRequestException(
        'O TikTok Shop não retornou um link de promoção para este produto',
      );
    }

    return { link: body.data.promotion_link };
  }

  private async getOwnedCredential(
    userId: string,
    connectionId: string,
  ): Promise<TikTokCredential> {
    const connection = await this.prisma.socialConnection.findFirst({
      where: { id: connectionId, userId, platform: 'TIKTOK_SHOP' },
      select: { credential: true },
    });
    if (!connection) {
      throw new NotFoundException('Conexão do TikTok Shop não encontrada');
    }
    return JSON.parse(this.credentialCrypto.decrypt(connection.credential)) as TikTokCredential;
  }

  private async exchangeCode(userId: string, code: string): Promise<TikTokCredential> {
    const { appKey, appSecret } = await this.getAppCredentials(userId);

    const url = `${TOKEN_URL}?app_key=${encodeURIComponent(appKey)}&app_secret=${encodeURIComponent(appSecret)}&auth_code=${encodeURIComponent(code)}&grant_type=authorized_code`;
    const response = await fetchWithTimeout(url);
    const body = (await response.json().catch(() => ({}))) as TikTokTokenResponse;

    if (!response.ok || !body.data?.access_token) {
      throw new InternalServerErrorException(
        body.message ?? 'Falha ao trocar o código de autorização do TikTok Shop',
      );
    }

    return {
      accessToken: body.data.access_token,
      refreshToken: body.data.refresh_token ?? '',
      openId: body.data.open_id ?? '',
    };
  }

  // O redirecionamento OAuth volta como navegação de outro site — o cookie
  // de sessão (SameSite=strict) não acompanha essa requisição, então não dá
  // pra saber quem é o usuário pelo JWT normal. O `state` assinado aqui
  // carrega o userId de forma verificável (HMAC) sem precisar de uma tabela
  // nova só pra isso.
  private signState(userId: string): string {
    const secret = this.config.get<string>('JWT_SECRET') as string;
    const payload = Buffer.from(
      JSON.stringify({
        userId,
        exp: Date.now() + STATE_TTL_MS,
        nonce: randomBytes(8).toString('hex'),
      }),
    ).toString('base64url');
    const signature = createHmac('sha256', secret).update(payload).digest('hex');
    return `${payload}.${signature}`;
  }

  private verifyState(state: string): string | null {
    const secret = this.config.get<string>('JWT_SECRET') as string;
    const [payload, signature] = state.split('.');
    if (!payload || !signature) return null;

    const expected = createHmac('sha256', secret).update(payload).digest('hex');
    const expectedBuffer = Buffer.from(expected, 'hex');
    const signatureBuffer = Buffer.from(signature, 'hex');
    if (
      expectedBuffer.length !== signatureBuffer.length ||
      !timingSafeEqual(expectedBuffer, signatureBuffer)
    ) {
      return null;
    }

    try {
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        userId: string;
        exp: number;
      };
      if (decoded.exp < Date.now()) return null;
      return decoded.userId;
    } catch {
      return null;
    }
  }
}
