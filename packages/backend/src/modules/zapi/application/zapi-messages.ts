import { SocialPublishResult } from '../../automation/publishers/social-publisher.interface';
import { ContentPolicy } from '../domain/content-policy';
import { RETRYABLE_THROTTLE_REASONS, ThrottleReason } from '../domain/send-policy';
import { ZapiFailureReason } from '../domain/zapi.types';

/** Textos mostrados ao usuário. Fixos e nossos: nunca repassam corpo de resposta ou `error.message` de terceiros. */
export const LABEL = 'WhatsApp (QR Code)';

/** Falha ao conectar o WhatsApp (resposta 400 para o cliente). */
export const CONNECT_FAILURE_MESSAGES: Readonly<Record<ZapiFailureReason, string>> = {
  network: 'Não foi possível falar com o WhatsApp agora. Tente novamente em instantes',
  unauthorized: 'O WhatsApp recusou a sessão. Escaneie o QR Code de novo',
  not_found: 'Sessão do WhatsApp não encontrada. Gere o QR Code e conecte o número',
  not_connected: 'O canal não está conectado ao WhatsApp. Escaneie o QR Code para conectar',
  http: 'O WhatsApp respondeu com erro. Tente novamente em instantes',
  unexpected: 'O WhatsApp respondeu de forma inesperada. Tente novamente em instantes',
};

/** Problema mostrado em `verify` quando o canal caiu: não é uma regra do grupo, por isso fica aqui. */
export const CHANNEL_DISCONNECTED_PROBLEM = {
  code: 'CHANNEL_DISCONNECTED',
  message: 'O canal está desconectado do WhatsApp. Escaneie o QR Code de novo',
} as const;

const THROTTLE_MESSAGES: Readonly<Record<ThrottleReason, string>> = {
  QUIET_HOURS: 'envio fora do horário permitido (22h às 7h, horário de Brasília)',
  PLAN_DAILY_LIMIT: 'limite diário de envios do seu plano atingido',
  WARMUP_DAILY_LIMIT:
    'número em aquecimento (primeiros dias) com limite diário reduzido para evitar banimento',
  HOURLY_LIMIT: 'limite de envios por hora atingido para proteger o número',
  TOO_SOON: 'aguardando o intervalo mínimo entre envios',
  GUARD_UNAVAILABLE: 'proteção anti-banimento indisponível, envio adiado',
};

export function throttledResult(reason: ThrottleReason): SocialPublishResult {
  return {
    success: false,
    errorMessage: `${LABEL}: ${THROTTLE_MESSAGES[reason]}`,
    ...(RETRYABLE_THROTTLE_REASONS.has(reason) && { retryable: true }),
  };
}

export function duplicateGroupResult(policy: ContentPolicy): SocialPublishResult {
  return blockedResult(
    `a mesma mensagem já foi enviada a este grupo nas últimas ${policy.duplicateWindowHours} horas; varie o texto`,
  );
}

export function spreadLimitResult(policy: ContentPolicy): SocialPublishResult {
  return {
    ...blockedResult(
      `o mesmo texto já foi a ${policy.spreadMaxGroups} grupos na última hora; varie o texto ou aguarde`,
    ),
    retryable: true,
  };
}

export function blockedResult(reason: string): SocialPublishResult {
  return { success: false, errorMessage: `${LABEL}: ${reason}` };
}

/** Falha do WhatsApp durante a publicação: transitória (rede, 429, 5xx) pode tentar de novo; o resto não. */
export function publishFailureResult(
  reason: ZapiFailureReason,
  status?: number,
): SocialPublishResult {
  switch (reason) {
    case 'network':
      return {
        success: false,
        retryable: true,
        errorMessage: `Falha de rede ao contatar ${LABEL}`,
      };
    case 'unauthorized':
      return { success: false, errorMessage: `${LABEL}: sessão recusada; reconecte o número` };
    case 'not_found':
      return {
        success: false,
        errorMessage: `${LABEL}: sessão não encontrada; reconecte o número`,
      };
    case 'not_connected':
      return {
        success: false,
        errorMessage: `${LABEL}: canal desconectado; escaneie o QR Code de novo em Conexões`,
      };
    case 'http': {
      const retryable = status === 429 || (status !== undefined && status >= 500);
      return {
        success: false,
        errorMessage: `${LABEL} respondeu ${status ?? 'com erro'}`,
        ...(retryable && { retryable: true }),
      };
    }
    default:
      return { success: false, errorMessage: `${LABEL} não confirmou a publicação` };
  }
}
