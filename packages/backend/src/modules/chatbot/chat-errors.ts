import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';

/** Códigos estáveis que a UI transforma em mensagem (o texto pt-BR é seguro para exibir). */
export const CHAT_ERROR_CODES = {
  conversationNotFound: 'CHAT_CONVERSATION_NOT_FOUND',
  runInProgress: 'CHAT_RUN_IN_PROGRESS',
  invalidCursor: 'CHAT_INVALID_CURSOR',
  quotaExceeded: 'CHAT_QUOTA_EXCEEDED',
  budgetExhausted: 'CHAT_BUDGET_EXHAUSTED',
  unavailable: 'CHAT_QUOTA_UNAVAILABLE',
  subscriptionRequired: 'CHAT_SUBSCRIPTION_REQUIRED',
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

export const chatSubscriptionRequired = () =>
  new HttpException(
    body(
      403,
      'Forbidden',
      CHAT_ERROR_CODES.subscriptionRequired,
      'Você precisa de uma assinatura ativa para usar o chat.',
    ),
    HttpStatus.FORBIDDEN,
  );

export const chatAccountInactive = () =>
  new HttpException(
    body(403, 'Forbidden', CHAT_ERROR_CODES.accountInactive, 'Sua conta está inativa.'),
    HttpStatus.FORBIDDEN,
  );
