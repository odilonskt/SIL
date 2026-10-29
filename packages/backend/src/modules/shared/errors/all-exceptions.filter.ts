import {
  ArgumentsHost,
  Catch,
  ConflictException,
  HttpException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { Prisma } from '../../../../generated/prisma/client';
import { redactSensitive } from './redact-sensitive';

export const INTERNAL_ERROR_MESSAGE = 'Erro interno do servidor. Tente novamente em instantes.';

/** Só os códigos que o código já enfrenta; os demais seguem como 500 genérico. */
function translatePrisma(exception: unknown): HttpException | null {
  if (!(exception instanceof Prisma.PrismaClientKnownRequestError)) return null;
  switch (exception.code) {
    case 'P2002':
      return new ConflictException('Já existe um registro com esses dados');
    case 'P2025':
      return new NotFoundException('Recurso não encontrado');
    case 'P2003':
      return new ConflictException('Operação conflita com registros relacionados');
    default:
      return null;
  }
}

/**
 * Filtro global único (APP_FILTER). HttpException passa intacta; erros conhecidos do Prisma viram
 * 409/404; o resto vira 500 com mensagem fixa. Stack, SQL e meta só vão para o log, com o id da
 * resposta em `X-Request-Id` (gerado aqui, nunca aceito do cliente).
 */
@Catch()
export class AllExceptionsFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') {
      super.catch(exception, host);
      return;
    }

    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const requestId = randomUUID();

    const translated = translatePrisma(exception);
    const httpException = exception instanceof HttpException ? exception : translated;
    const status = httpException?.getStatus() ?? 500;

    if (status >= 500 || translated) {
      this.log(exception, requestId, request, status);
    }

    response.setHeader('X-Request-Id', requestId);
    response.status(status).json(this.body(httpException, status));
  }

  private body(exception: HttpException | null, status: number): string | object {
    if (!exception) return { statusCode: 500, message: INTERNAL_ERROR_MESSAGE };
    const payload = exception.getResponse();
    // Mesmo formato do Nest para HttpException criada com string.
    return typeof payload === 'string' ? { statusCode: status, message: payload } : payload;
  }

  private log(exception: unknown, requestId: string, request: Request, status: number): void {
    // Rota por template: request.url traz query string e valores de parâmetro (tokens de reset/OAuth).
    const route = request.route?.path ?? '';
    const name = exception instanceof Error ? exception.constructor.name : typeof exception;
    const code = (exception as { code?: unknown } | null)?.code;
    const message =
      exception instanceof Error
        ? exception.message
        : typeof exception === 'string'
          ? exception
          : '';
    const line = `[${requestId}] ${request.method} ${route} -> ${status} ${name}${
      typeof code === 'string' ? ` ${code}` : ''
    }: ${redactSensitive(message)}`;
    this.logger.error(
      line,
      exception instanceof Error ? redactSensitive(exception.stack ?? '') : undefined,
    );
  }
}
