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
  SocialPublishContext,
  SocialPublishPayload,
  SocialPublishResult,
  SocialPublisher,
} from './social-publisher.interface';

interface DiscordCredential {
  webhookUrl?: string;
  // Só na conexão pelo bot do SIL: o id do canal.
  chatId?: string;
}

const DISCORD_API_BASE = 'https://discord.com/api/v10';

interface DiscordMessageResponse {
  id?: string;
}

const LABEL = 'Discord';

@Injectable()
export class DiscordPublisher implements SocialPublisher {
  // Opcional para os specs que montam o publisher sem Nest; em produção o ConfigService é global.
  constructor(@Optional() private readonly config?: ConfigService) {}

  async publish(
    credential: string,
    payload: SocialPublishPayload,
    context?: SocialPublishContext,
  ): Promise<SocialPublishResult> {
    const cred = parseCredential<DiscordCredential>(credential);
    if (!cred) {
      return invalidCredentialFailure(LABEL);
    }

    // Só a coluna da conexão autoriza o token do SIL; a chave no JSON (linha forjada) é credencial inválida.
    const viaPlatformBot = context?.viaPlatformBot === true;
    if (!viaPlatformBot && 'viaPlatformBot' in cred) {
      return invalidCredentialFailure(LABEL);
    }
    let url: string;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (viaPlatformBot) {
      const token = this.config?.get<string>('DISCORD_BOT_TOKEN');
      if (!token) {
        return { success: false, errorMessage: 'Bot do SIL no Discord não está configurado' };
      }
      // O id entra na URL: só dígitos, para não virar outro caminho da API com o token do SIL.
      if (!/^\d{1,25}$/.test(cred.chatId ?? '')) {
        return invalidCredentialFailure(LABEL);
      }
      url = `${DISCORD_API_BASE}/channels/${cred.chatId}/messages`;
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
