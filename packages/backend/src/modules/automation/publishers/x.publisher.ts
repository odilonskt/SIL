import { Injectable } from '@nestjs/common';
import { createHmac, randomBytes } from 'crypto';
import {
  hasId,
  httpFailure,
  invalidCredentialFailure,
  networkFailure,
  parseCredential,
  readJson,
  safeFetch,
  unconfirmedFailure,
} from './publisher-errors';
import {
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface XCredential {
  consumerKey: string;
  consumerSecret: string;
  accessToken: string;
  accessTokenSecret: string;
}

interface XPostResponse {
  data?: { id?: string };
}

const TWEETS_URL = 'https://api.twitter.com/2/tweets';
const LABEL = 'X';
const REQUIRED_FIELDS = [
  'consumerKey',
  'consumerSecret',
  'accessToken',
  'accessTokenSecret',
] as const;

/**
 * A API v2 da X só permite criar posts em nome de um usuário via OAuth 1.0a
 * user context (um Bearer token de app sozinho não tem permissão de
 * escrita) — por isso assinamos a requisição na mão em vez de só mandar um
 * token, diferente do Telegram/WhatsApp.
 */
@Injectable()
export class XPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<XCredential>(credential);
    // Campos ausentes/não-string fariam percentEncode lançar fora do safeFetch.
    if (
      !cred ||
      !REQUIRED_FIELDS.every((field) => typeof cred[field] === 'string' && cred[field])
    ) {
      return invalidCredentialFailure(LABEL);
    }
    const authHeader = this.buildOAuthHeader('POST', TWEETS_URL, cred);

    const response = await safeFetch(TWEETS_URL, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: payload.message }),
    });

    if (!response) {
      return networkFailure(LABEL);
    }
    if (!response.ok) {
      return httpFailure(LABEL, response.status);
    }

    // POST /2/tweets devolve `{ data: { id, text } }` com o post criado.
    const body = await readJson<XPostResponse>(response);
    if (!hasId(body.data?.id)) {
      return unconfirmedFailure(LABEL);
    }

    return { success: true };
  }

  private buildOAuthHeader(method: string, url: string, cred: XCredential): string {
    const oauthParams: Record<string, string> = {
      oauth_consumer_key: cred.consumerKey,
      oauth_nonce: randomBytes(16).toString('hex'),
      oauth_signature_method: 'HMAC-SHA1',
      oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
      oauth_token: cred.accessToken,
      oauth_version: '1.0',
    };

    const signature = this.sign(method, url, oauthParams, cred);
    const signedParams = { ...oauthParams, oauth_signature: signature };

    const headerParams = Object.keys(signedParams)
      .sort()
      .map((key) => `${this.percentEncode(key)}="${this.percentEncode(signedParams[key])}"`)
      .join(', ');

    return `OAuth ${headerParams}`;
  }

  private sign(
    method: string,
    url: string,
    oauthParams: Record<string, string>,
    cred: XCredential,
  ): string {
    // A base string da assinatura leva só os parâmetros OAuth — este
    // endpoint não recebe parâmetros de query/body no signing (o corpo é
    // JSON, não application/x-www-form-urlencoded).
    const paramString = Object.keys(oauthParams)
      .sort()
      .map((key) => `${this.percentEncode(key)}=${this.percentEncode(oauthParams[key])}`)
      .join('&');

    const baseString = [
      method.toUpperCase(),
      this.percentEncode(url),
      this.percentEncode(paramString),
    ].join('&');

    const signingKey = `${this.percentEncode(cred.consumerSecret)}&${this.percentEncode(cred.accessTokenSecret)}`;

    return createHmac('sha1', signingKey).update(baseString).digest('base64');
  }

  private percentEncode(value: string): string {
    // RFC 3986 — encodeURIComponent já cobre a maior parte, só falta tratar
    // um punhado de caracteres que ele deixa passar sem codificar.
    return encodeURIComponent(value).replace(
      /[!'()*]/g,
      (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  }
}
