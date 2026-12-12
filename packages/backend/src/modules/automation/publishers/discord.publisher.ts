import { Injectable } from '@nestjs/common';
import { CHANNEL_CHAR_LIMITS } from '../../content/channel-char-limits';
import { isDiscordWebhookUrl } from '../../shared/http/egress-guard';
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

interface DiscordCredential {
  webhookUrl: string;
}

interface DiscordMessageResponse {
  id?: string;
}

const LABEL = 'Discord';

@Injectable()
export class DiscordPublisher implements SocialPublisher {
  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<DiscordCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

    if (!cred.webhookUrl) {
      return {
        success: false,
        errorMessage: 'Credencial de Discord inválida (webhookUrl ausente)',
      };
    }
    // Só o webhook oficial (#28): outro host seria SSRF, com o status da resposta servindo de sonda da rede interna.
    if (!isDiscordWebhookUrl(cred.webhookUrl)) {
      return {
        success: false,
        errorMessage:
          'Credencial de Discord inválida (webhookUrl não é um webhook https do Discord)',
      };
    }

    // Acima de 4096 o Discord recusa o webhook inteiro com 400: corta antes de enviar.
    const description = payload.message.slice(0, CHANNEL_CHAR_LIMITS.DISCORD);
    const embed = {
      description,
      color: 0x5865f2,
      ...(payload.imageUrl && { image: { url: payload.imageUrl } }),
      timestamp: new Date().toISOString(),
    };

    const response = await safeFetch(cred.webhookUrl, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: payload.message.length > 0 ? undefined : '📢 Nova publicação',
        embeds: [embed],
        // O texto vem de template ou do usuário: nenhuma menção (@everyone, @here, cargo ou usuário) deve notificar
        // ninguém. Dentro de embed o Discord já não notifica; isto cobre também o `content` e qualquer mudança futura.
        allowed_mentions: { parse: [] },
      }),
    });

    if (!response) {
      return networkFailure(LABEL);
    }
    if (!response.ok) {
      return httpFailure(LABEL, response.status);
    }

    // Sem `?wait=true` a API responde 204 sem corpo; com `wait` devolve a mensagem criada (id). Um 200 sem id
    // (ex.: HTML de gateway) não confirma nada. A própria doc avisa que, sem `wait`, mensagem não salva não gera
    // erro: o 204 é a melhor confirmação possível sem mudar a requisição.
    if (response.status === 204) {
      return { success: true };
    }
    const body = await readJson<DiscordMessageResponse>(response);
    return hasId(body.id) ? { success: true } : unconfirmedFailure(LABEL);
  }
}
