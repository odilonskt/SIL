import { HttpException } from '@nestjs/common';

/**
 * Traduz uma exceção de domínio (ex.: ForbiddenException de limite de
 * plano, NotFoundException de link alheio) pra uma mensagem que faz
 * sentido mostrar direto no chat — mesmo texto que o endpoint HTTP
 * devolveria, nunca stack trace/mensagem crua do Prisma.
 */
export function telegramFriendlyErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof HttpException) {
    const response = err.getResponse();
    if (typeof response === 'string') return response;
    if (typeof response === 'object' && response && 'message' in response) {
      const { message } = response as { message: string | string[] };
      return Array.isArray(message) ? message.join(', ') : message;
    }
  }
  return fallback;
}
