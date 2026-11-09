import { randomUUID } from 'crypto';
import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ConflictException,
  ExceptionFilter,
  HttpException,
  Logger,
  NotFoundException,
  Provider,
} from '@nestjs/common';
import { APP_FILTER, HttpAdapterHost } from '@nestjs/core';
import { Prisma } from '../../../../generated/prisma/client';

/**
 * Filtro global de exceções (#224, #86).
 *
 * Traduz erros previsíveis do Prisma para o HTTP certo, preserva toda
 * `HttpException` de domínio como está e responde 500 genérico para o resto.
 * O corpo continua `{ statusCode, message }` (o formato que o frontend já
 * consome). O detalhe vai só para o log do servidor, com um id de requisição e
 * sem token, senha nem dado pessoal.
 */

export const PRISMA_UNIQUE_MESSAGE = 'Já existe um registro com estes dados';
export const PRISMA_FOREIGN_KEY_MESSAGE = 'Um dos registros relacionados informados não existe';
export const PRISMA_NOT_FOUND_MESSAGE = 'Registro não encontrado';
export const INTERNAL_ERROR_MESSAGE = 'Erro interno do servidor';

const REQUEST_ID_HEADER = 'x-request-id';
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

interface HttpRequestLike {
  method?: string;
  url?: string;
  baseUrl?: string;
  route?: { path?: string };
  headers?: Record<string, string | string[] | undefined>;
}

interface HttpErrorLike {
  statusCode: number;
  message: string;
}

/** Remove de um texto livre o que não pode ir para o log: e-mail, JWT, Bearer e pares senha/token. */
export function redactSensitive(text: string): string {
  return text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, '[jwt]')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [redacted]')
    .replace(
      /\b(password|passwd|senha|token|secret|api[_-]?key|authorization|cookie)\b(["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi,
      '$1$2[redacted]',
    )
    .replace(/\b[0-9a-f]{32,}\b/gi, '[hex]');
}

const isPrismaClientError = (error: Error): boolean => error.name.startsWith('PrismaClient');

/**
 * Só confia no contrato do http-errors (body-parser: JSON inválido, payload grande): 4xx com
 * `expose === true`. Erro de SDK/terceiro também traz `statusCode` e `message`, mas a mensagem
 * pode carregar segredo (ex.: chave de API) e o 401 dele não pode virar 401 para o usuário.
 */
function isExposableHttpError(error: unknown): error is HttpErrorLike {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { statusCode?: unknown; message?: unknown; expose?: unknown };
  return (
    candidate.expose === true &&
    typeof candidate.statusCode === 'number' &&
    candidate.statusCode >= 400 &&
    candidate.statusCode < 500 &&
    typeof candidate.message === 'string' &&
    candidate.message.length > 0
  );
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<HttpRequestLike>();
    const response = ctx.getResponse<unknown>();
    const { httpAdapter } = this.httpAdapterHost;

    const requestId = this.resolveRequestId(request);
    const { status, body } = this.translate(exception);

    this.log(exception, status, request, requestId);

    if (httpAdapter.isHeadersSent(response)) {
      return;
    }
    httpAdapter.setHeader(response, REQUEST_ID_HEADER, requestId);
    httpAdapter.reply(response, body, status);
  }

  private translate(exception: unknown): { status: number; body: object | string } {
    // Erro de domínio já escolhido por quem lançou: status e corpo intactos.
    if (exception instanceof HttpException) {
      return { status: exception.getStatus(), body: this.httpExceptionBody(exception) };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = this.mapPrismaError(exception);
      if (mapped) {
        return { status: mapped.getStatus(), body: this.httpExceptionBody(mapped) };
      }
    }

    // Erro 4xx de biblioteca que se declara exposto (body-parser: JSON inválido, payload
    // grande) mantém o status e a mensagem do comportamento padrão do Nest.
    if (isExposableHttpError(exception)) {
      return {
        status: exception.statusCode,
        body: { statusCode: exception.statusCode, message: exception.message },
      };
    }

    return { status: 500, body: { statusCode: 500, message: INTERNAL_ERROR_MESSAGE } };
  }

  private mapPrismaError(error: Prisma.PrismaClientKnownRequestError): HttpException | null {
    switch (error.code) {
      case 'P2002':
        return new ConflictException(PRISMA_UNIQUE_MESSAGE);
      case 'P2003':
        return new BadRequestException(PRISMA_FOREIGN_KEY_MESSAGE);
      case 'P2025':
        return new NotFoundException(PRISMA_NOT_FOUND_MESSAGE);
      default:
        return null;
    }
  }

  /** Mesmo corpo que o filtro padrão do Nest produziria para a HttpException. */
  private httpExceptionBody(exception: HttpException): object | string {
    const response = exception.getResponse();
    return typeof response === 'string'
      ? { statusCode: exception.getStatus(), message: response }
      : response;
  }

  private resolveRequestId(request: HttpRequestLike): string {
    const header = request.headers?.[REQUEST_ID_HEADER];
    const value = Array.isArray(header) ? header[0] : header;
    // Só aceita um id curto e "inofensivo": o valor vem do cliente e vai para o log.
    return value && REQUEST_ID_PATTERN.test(value) ? value : randomUUID();
  }

  private log(
    exception: unknown,
    status: number,
    request: HttpRequestLike,
    requestId: string,
  ): void {
    const isDomainClientError = exception instanceof HttpException && status < 500;
    if (isDomainClientError) {
      // 4xx de domínio é fluxo normal da API: sem log, só ruído.
      return;
    }

    const entry = {
      requestId,
      method: request.method,
      route: this.routeOf(request),
      statusCode: status,
      ...this.describe(exception),
    };

    if (status >= 500) {
      this.logger.error(entry, this.stackOf(exception));
    } else {
      this.logger.warn(entry);
    }
  }

  /**
   * O stack abre com a `message`, e a do Prisma embute os valores enviados (nome, CPF, telefone),
   * que `redactSensitive` não reconhece. Erro do Prisma loga só código e meta (ver `describe`).
   */
  private stackOf(exception: unknown): string | undefined {
    if (!(exception instanceof Error) || isPrismaClientError(exception)) return undefined;
    return redactSensitive(exception.stack ?? '');
  }

  /** Rota pelo padrão (`/products/:id`), não pela URL: URL pode carregar token e id de usuário. */
  private routeOf(request: HttpRequestLike): string {
    if (request.route?.path) {
      return `${request.baseUrl ?? ''}${request.route.path}`;
    }
    return (request.url ?? '').split('?')[0] ?? '';
  }

  private describe(exception: unknown): Record<string, unknown> {
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      // A mensagem do Prisma embute o comando com os valores enviados (e-mail,
      // hash...). Loga só código e metadados estruturais (coluna/constraint).
      return { error: exception.name, prismaCode: exception.code, prismaMeta: exception.meta };
    }
    if (exception instanceof Error) {
      return {
        error: exception.name,
        // Erros do Prisma carregam os argumentos da consulta na mensagem: não loga.
        message: isPrismaClientError(exception) ? undefined : redactSensitive(exception.message),
      };
    }
    return { error: 'NonErrorThrown' };
  }
}

/** Provider único do filtro: `app.module.ts` e os testes usam o mesmo registro. */
export const globalExceptionFilterProviders: Provider[] = [
  { provide: APP_FILTER, useClass: GlobalExceptionFilter },
];
