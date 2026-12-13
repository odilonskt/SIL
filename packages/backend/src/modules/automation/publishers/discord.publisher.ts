import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  // Ausente quando a conexão foi feita pelo bot da plataforma (BR-CHAN-019): publica por REST no canal.
  webhookUrl?: string;
  viaPlatformBot?: boolean;
  channelId?: string;
}

// O id do canal entra no caminho da URL: só snowflake (dígitos), nunca texto livre.
const SNOWFLAKE = /^\d{5,25}$/;
const DISCORD_API_BASE = 'https://discord.com/api/v10';

interface DiscordMessageResponse {
  id?: string;
}

const LABEL = 'Discord';

@Injectable()
export class DiscordPublisher implements SocialPublisher {
  // Opcional para os specs que montam o publisher sem Nest; em produção o ConfigService é global.
  constructor(@Optional() private readonly config?: ConfigService) {}

  async publish(credential: string, payload: SocialPublishPayload): Promise<SocialPublishResult> {
    const cred = parseCredential<DiscordCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    let url: string;
    if (cred.viaPlatformBot === true) {
      // Conexão pelo bot da plataforma: o token nunca é gravado na conexão, vem do ambiente.
      const token = this.config?.get<string>('DISCORD_BOT_TOKEN');
      if (!token) {
        return { success: false, errorMessage: 'Bot do SIL no Discord não está configurado' };
      }
      if (typeof cred.channelId !== 'string' || !SNOWFLAKE.test(cred.channelId)) {
        return {
          success: false,
          errorMessage: 'Credencial de Discord inválida (canal ausente ou inválido)',
        };
      }
      url = `${DISCORD_API_BASE}/channels/${cred.channelId}/messages`;
      headers.Authorization = `Bot ${token}`;
    } else {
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
      url = cred.webhookUrl;
    }

    // Acima de 4096 o Discord recusa o webhook inteiro com 400: corta antes de enviar.
    const description = payload.message.slice(0, CHANNEL_CHAR_LIMITS.DISCORD);
    const embed = {
      description,
      color: 0x5865f2,
      ...(payload.imageUrl && { image: { url: payload.imageUrl } }),
      timestamp: new Date().toISOString(),
    };

    const response = await safeFetch(url, {
      method: 'POST',
      redirect: 'manual',
      headers,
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
