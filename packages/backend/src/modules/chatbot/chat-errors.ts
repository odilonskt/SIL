import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import type { ChatPlanOffer } from './trial/chat-plan-offer';

/** Códigos estáveis que a UI transforma em mensagem (o texto pt-BR é seguro para exibir). */
export const CHAT_ERROR_CODES = {
  conversationNotFound: 'CHAT_CONVERSATION_NOT_FOUND',
  runInProgress: 'CHAT_RUN_IN_PROGRESS',
  invalidCursor: 'CHAT_INVALID_CURSOR',
  quotaExceeded: 'CHAT_QUOTA_EXCEEDED',
  budgetExhausted: 'CHAT_BUDGET_EXHAUSTED',
  unavailable: 'CHAT_QUOTA_UNAVAILABLE',
  trialUsed: 'CHAT_TRIAL_USED',
  accountInactive: 'CHAT_ACCOUNT_INACTIVE',
} as const;

export type ChatErrorCode = (typeof CHAT_ERROR_CODES)[keyof typeof CHAT_ERROR_CODES];

function body(status: number, error: string, code: ChatErrorCode, message: string) {
  return { statusCode: status, error, code, message };
}

export const chatConversationNotFound = () =>
  new NotFoundException(
    body(404, 'Not Found', CHAT_ERROR_CODES.conversationNotFound, 'Conversa não encontrada.'),
  );

export const chatRunInProgress = () =>
  new ConflictException(
    body(
      409,
      'Conflict',
      CHAT_ERROR_CODES.runInProgress,
      'Já existe uma resposta em andamento nesta conversa. Aguarde ela terminar.',
    ),
  );

export const chatInvalidCursor = () =>
  new BadRequestException(
    body(400, 'Bad Request', CHAT_ERROR_CODES.invalidCursor, 'Cursor de paginação inválido.'),
  );

export const chatQuotaExceeded = (window: 'minute' | 'day') =>
  new HttpException(
    {
      ...body(
        429,
        'Too Many Requests',
        CHAT_ERROR_CODES.quotaExceeded,
        window === 'minute'
          ? 'Você enviou mensagens demais em pouco tempo. Tente novamente em instantes.'
          : 'Você atingiu o limite diário de mensagens do chat. Tente novamente amanhã.',
      ),
      window,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );

export const chatBudgetExhausted = () =>
  new HttpException(
    body(
      429,
      'Too Many Requests',
      CHAT_ERROR_CODES.budgetExhausted,
      'O chat atingiu o limite de uso de hoje. Tente novamente amanhã.',
    ),
    HttpStatus.TOO_MANY_REQUESTS,
  );

/** Redis fora: nega (falha fechada) com 503, pois o problema é nosso e não do usuário. */
export const chatUnavailable = () =>
  new HttpException(
    body(
      503,
      'Service Unavailable',
      CHAT_ERROR_CODES.unavailable,
      'O chat está indisponível no momento. Tente novamente em instantes.',
    ),
    HttpStatus.SERVICE_UNAVAILABLE,
  );

/** Teste único já usado e sem assinatura (BR-CHAT-021/022): o corpo leva a oferta de plano, não um erro seco. */
export const chatTrialUsed = (planOffer: ChatPlanOffer) =>
  new HttpException(
    {
      ...body(
        403,
        'Forbidden',
        CHAT_ERROR_CODES.trialUsed,
        `Você já usou o teste do chat. ${planOffer.question}`,
      ),
      planOffer,
    },
    HttpStatus.FORBIDDEN,
  );

export const chatAccountInactive = () =>
  new HttpException(
    body(403, 'Forbidden', CHAT_ERROR_CODES.accountInactive, 'Sua conta está inativa.'),
    HttpStatus.FORBIDDEN,
  );

/** Ações pendentes do chat (#886, BR-CHAT-016/017/018). */
export const CHAT_ACTION_ERROR_CODES = {
  notFound: 'CHAT_ACTION_NOT_FOUND',
  expired: 'CHAT_ACTION_EXPIRED',
  inProgress: 'CHAT_ACTION_IN_PROGRESS',
  stale: 'CHAT_ACTION_STALE',
  notUndoable: 'CHAT_ACTION_NOT_UNDOABLE',
  notPending: 'CHAT_ACTION_NOT_PENDING',
  quietHours: 'CHAT_ACTION_QUIET_HOURS',
  dailyLimit: 'CHAT_ACTION_DAILY_LIMIT',
} as const;

export type ChatActionErrorCode =
  (typeof CHAT_ACTION_ERROR_CODES)[keyof typeof CHAT_ACTION_ERROR_CODES];

function actionError(status: number, error: string, code: ChatActionErrorCode, message: string) {
  return { statusCode: status, error, code, message };
}

export const chatActionNotFound = () =>
  new NotFoundException(
    actionError(404, 'Not Found', CHAT_ACTION_ERROR_CODES.notFound, 'Ação não encontrada.'),
  );

export const chatActionExpired = () =>
  new HttpException(
    actionError(
      410,
      'Gone',
      CHAT_ACTION_ERROR_CODES.expired,
      'Esta ação expirou. Peça novamente no chat.',
    ),
    HttpStatus.GONE,
  );

export const chatActionInProgress = () =>
  new ConflictException(
    actionError(
      409,
      'Conflict',
      CHAT_ACTION_ERROR_CODES.inProgress,
      'Esta ação já está sendo confirmada. Aguarde um instante.',
    ),
  );

export const chatActionStale = () =>
  new HttpException(
    actionError(
      422,
      'Unprocessable Entity',
      CHAT_ACTION_ERROR_CODES.stale,
      'O post ou o horário mudou desde a proposta. Peça novamente no chat.',
    ),
    HttpStatus.UNPROCESSABLE_ENTITY,
  );

export const chatActionNotUndoable = () =>
  new ConflictException(
    actionError(
      409,
      'Conflict',
      CHAT_ACTION_ERROR_CODES.notUndoable,
      'Não dá mais para desfazer: o envio já começou ou está muito próximo.',
    ),
  );

export const chatActionNotPending = () =>
  new ConflictException(
    actionError(
      409,
      'Conflict',
      CHAT_ACTION_ERROR_CODES.notPending,
      'Esta ação não está mais aguardando confirmação.',
    ),
  );

/** WhatsApp em grupos (Z-API) não envia na janela de silêncio e falharia sem adiar: recusa até o dono decidir. */
export const chatActionQuietHours = () =>
  new HttpException(
    actionError(
      422,
      'Unprocessable Entity',
      CHAT_ACTION_ERROR_CODES.quietHours,
      'Grupos de WhatsApp não recebem envios nesse horário (silêncio noturno). Escolha outro horário.',
    ),
    HttpStatus.UNPROCESSABLE_ENTITY,
  );

export const chatActionDailyLimit = () =>
  new HttpException(
    actionError(
      429,
      'Too Many Requests',
      CHAT_ACTION_ERROR_CODES.dailyLimit,
      'Você atingiu o limite diário de confirmações do chat. Tente novamente amanhã.',
    ),
    HttpStatus.TOO_MANY_REQUESTS,
  );
