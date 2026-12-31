import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { fetchWithTimeout } from '../../shared/http/fetch-with-timeout';
import { AffiliateLinkResult } from '../interfaces/marketplace-provider.interface';

export interface AwinCredential {
  // Token pessoal OAuth2 gerado em ui.awin.com/awin-api — secreto, nunca
  // deve ser logado nem devolvido em texto puro pela API.
  apiToken: string;
  // ID da conta de publisher (afiliado) na Awin.
  publisherId: string;
  // ID do anunciante (a loja específica, ex.: Magalu, Natura) dentro da
  // Awin — cada loja aprovada tem o seu próprio, visível no painel Awin.
  advertiserId: string;
}

interface AwinLinkResponse {
  url?: string;
}

interface AwinErrorResponse {
  message?: string;
  error?: string;
}

const AWIN_API_BASE_URL = 'https://api.awin.com';

/**
 * Fala com a API oficial e documentada da Awin (help.awin.com/apidocs) —
 * usada por várias lojas que rodam o programa de afiliados 100% através
 * dela (Magazine Luiza, Americanas, Casas Bahia, KaBuM!, Natura, Netshoes,
 * Centauro, Decathlon, Dafiti, Renner, C&A, Fast Shop, Tok&Stok, Leroy
 * Merlin, Ikea — nenhuma delas tem API própria de afiliados). Cada provider
 * de loja só valida que a URL é da loja certa e delega a chamada real aqui.
 */
@Injectable()
export class AwinLinkBuilderService {
  async generateLink(
    productUrl: string,
    credentialJson: string,
    hostPattern?: RegExp,
    advertiserId?: string,
  ): Promise<AffiliateLinkResult> {
    const url = this.parseUrl(productUrl, hostPattern);
    const credential = this.parseCredential(credentialJson);

    const response = await fetchWithTimeout(
      `${AWIN_API_BASE_URL}/publishers/${credential.publisherId}/linkbuilder/generate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${credential.apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          advertiserId: Number(advertiserId ?? credential.advertiserId),
          destinationUrl: url.toString(),
        }),
      },
    );

    if (response.status === 429) {
      // Doc oficial da Awin: 20 chamadas por minuto por usuário (help.awin.com/apidocs/introduction-to-awins-apis).
      throw new HttpException(
        'A Awin limita a 20 chamadas por minuto: aguarde um instante e tente de novo',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as AwinErrorResponse;
      throw new BadRequestException(
        body.message ?? body.error ?? `Awin respondeu ${response.status}`,
      );
    }

    const body = (await response.json().catch(() => ({}))) as AwinLinkResponse;
    if (!body.url) {
      throw new BadRequestException('Awin não retornou um link de afiliado');
    }

    return { generatedUrl: body.url };
  }

  /**
   * Confere o token e o publisherId contra a API da Awin (GET /accounts), sem gerar link.
   * Devolve `true` se o token vale e a conta publisher informada está entre as do token.
   */
  async verifyCredential(credentialJson: string): Promise<boolean> {
    // /accounts não usa advertiserId: a conta de cupons da plataforma não tem um.
    const credential = this.parseCredential(credentialJson, false);
    const response = await fetchWithTimeout(`${AWIN_API_BASE_URL}/accounts`, {
      headers: { Authorization: `Bearer ${credential.apiToken}` },
    });
    if (response.status === 401 || response.status === 403) return false;
    if (!response.ok) {
      throw new BadRequestException(`Awin respondeu ${response.status}`);
    }
    const body = (await response.json().catch(() => ({}))) as {
      accounts?: { accountId?: number | string }[];
    };
    return (body.accounts ?? []).some((a) => String(a.accountId) === credential.publisherId);
  }

  private parseUrl(rawUrl: string, hostPattern?: RegExp): URL {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException('URL de produto inválida');
    }
    // Sem hostPattern (Awin genérica): qualquer loja aprovada na conta Awin
    // do usuário pode ser usada, então não há um domínio fixo pra validar
    // aqui — a Awin é quem confirma, no lado dela, se o advertiserId
    // informado é válido pra essa URL.
    if (hostPattern && !hostPattern.test(url.hostname)) {
      throw new BadRequestException('A URL informada não é dessa loja');
    }
    return url;
  }

  private parseCredential(credentialJson: string, needsAdvertiser = true): AwinCredential {
    try {
      const parsed = JSON.parse(credentialJson) as Partial<AwinCredential>;
      if (!parsed.apiToken || !parsed.publisherId || (needsAdvertiser && !parsed.advertiserId)) {
        throw new Error('missing fields');
      }
      return parsed as AwinCredential;
    } catch {
      throw new BadRequestException(
        'Credencial da Awin incompleta — configure apiToken, publisherId e advertiserId',
      );
    }
  }
}
