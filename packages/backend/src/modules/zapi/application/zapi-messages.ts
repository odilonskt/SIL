import { SocialPublishResult } from '../../automation/publishers/social-publisher.interface';
import { RETRYABLE_THROTTLE_REASONS, ThrottleReason } from '../domain/send-policy';
import { ZapiFailureReason } from '../domain/zapi.types';

/** Textos mostrados ao usuário. Fixos e nossos: nunca repassam corpo de resposta ou `error.message` de terceiros. */
export const LABEL = 'WhatsApp (Z-API Omni)';

/** Falha ao falar com o Omni durante a conexão (resposta 400 para o cliente). */
export const CONNECT_FAILURE_MESSAGES: Readonly<Record<ZapiFailureReason, string>> = {
  network: 'Não foi possível falar com o Omni Z-API agora. Tente novamente em instantes',
  unauthorized: 'O Omni Z-API recusou a Secret Key. Gere uma nova em Segurança no painel do Omni',
  not_found: 'Canal não encontrado neste workspace. Confira o ID do canal',
  not_connected: 'O canal não está conectado ao WhatsApp. Escaneie o QR Code para conectar',
  http: 'O Omni Z-API respondeu com erro. Confira o canal no painel do Omni',
  unexpected: 'O Omni Z-API respondeu em formato inesperado. Confira o canal no painel do Omni',
};

export const WRONG_CHANNEL_TYPE_MESSAGE =
  'Este canal não é um WhatsApp por QR Code (Z_API_WHATSAPP). Crie um canal desse tipo no painel do Omni';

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

export function blockedResult(reason: string): SocialPublishResult {
  return { success: false, errorMessage: `${LABEL}: ${reason}` };
}

/** Falha do Omni durante a publicação: transitória (rede, 429, 5xx) pode tentar de novo; o resto não. */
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
      return { success: false, errorMessage: `Secret Key de ${LABEL} recusada; reconecte o canal` };
    case 'not_found':
      return { success: false, errorMessage: `${LABEL}: canal não encontrado; reconecte o canal` };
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
