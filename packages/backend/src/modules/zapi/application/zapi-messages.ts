import { SocialPublishResult } from '../../automation/publishers/social-publisher.interface';
import { RETRYABLE_THROTTLE_REASONS, ThrottleReason } from '../domain/send-policy';
import { ZapiFailureReason } from '../domain/zapi.types';

/** Textos mostrados ao usuário. Fixos e nossos: nunca repassam corpo de resposta ou `error.message` de terceiros. */
export const LABEL = 'WhatsApp (Z-API)';

/** Falha ao falar com a Z-API durante a conexão do grupo (resposta 400 para o cliente). */
export const CONNECT_FAILURE_MESSAGES: Readonly<Record<ZapiFailureReason, string>> = {
  network: 'Não foi possível falar com a Z-API agora. Tente novamente em instantes',
  unauthorized: 'A Z-API recusou as credenciais da instância (Instance ID, token ou Client-Token)',
  not_connected:
    'A instância da Z-API não está conectada ao WhatsApp. Leia o QR Code no painel da Z-API',
  http: 'A Z-API respondeu com erro. Confira a instância no painel da Z-API',
  unexpected: 'A Z-API respondeu em formato inesperado. Confira a instância no painel da Z-API',
};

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

/** Falha da Z-API durante a publicação: transitória (rede, 429, 5xx) pode tentar de novo; o resto não. */
export function publishFailureResult(
  reason: ZapiFailureReason,
  status?: number,
): SocialPublishResult {
  if (reason === 'network') {
    return { success: false, retryable: true, errorMessage: `Falha de rede ao contatar ${LABEL}` };
  }
  if (reason === 'unauthorized') {
    return {
      success: false,
      errorMessage: `Credencial de ${LABEL} recusada; reconecte a instância`,
    };
  }
  if (reason === 'http' && status !== undefined) {
    const retryable = status === 429 || status >= 500;
    return {
      success: false,
      errorMessage: `${LABEL} respondeu ${status}`,
      ...(retryable && { retryable: true }),
    };
  }
  return { success: false, errorMessage: `${LABEL} não confirmou a publicação` };
}
