import { randomUUID } from 'crypto';
import { STATUS_CODES } from 'http';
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
import { EgressBlockedError } from '../http/egress-guard';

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
export const PRISMA_FOREIGN_KEY_DELETE_MESSAGE =
  'Não é possível remover: há registros relacionados a este item';
export const PRISMA_FOREIGN_KEY_NEUTRAL_MESSAGE = 'Operação inválida: há registros relacionados';
export const PRISMA_NOT_FOUND_MESSAGE = 'Registro não encontrado';
export const INTERNAL_ERROR_MESSAGE = 'Erro interno do servidor';
export const EGRESS_BLOCKED_MESSAGE = 'Endereço de destino não permitido';
/** JSON malformado no corpo: o texto do body-parser vem em inglês e repete trechos do que foi enviado. */
export const INVALID_JSON_MESSAGE = 'O corpo da requisição não é um JSON válido';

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
  expose: true;
}

/** Chaves de `error.meta` do Prisma que são só nome de tabela/coluna/constraint (nunca valores). */
const PRISMA_STRUCTURAL_META_KEYS = ['modelName', 'target', 'field_name', 'table'] as const;
const FOREIGN_KEY_WRITE_OPERATIONS = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
]);
const FOREIGN_KEY_DELETE_OPERATIONS = new Set(['delete', 'deleteMany']);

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

/**
 * Só erro de biblioteca que se declara público (`expose === true`, como o do
 * body-parser/http-errors) é repassado. Erro sem `expose` (Stripe, axios...) traz
 * status e texto da API externa: repassar viraria 401/429 falsos para o cliente.
 */
function isHttpErrorLike(error: unknown): error is HttpErrorLike {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { statusCode?: unknown; message?: unknown; expose?: unknown };
  return (
    candidate.expose === true &&
    typeof candidate.statusCode === 'number' &&
    candidate.statusCode >= 400 &&
    candidate.statusCode < 600 &&
    typeof candidate.message === 'string' &&
    candidate.message.length > 0
  );
}

/**
 * Erro de sintaxe do JSON.parse que o body-parser repassa (`type: 'entity.parse.failed'`). Só o SyntaxError: erros
 * nossos com o mesmo `type` (ex.: documento do canvas aninhado demais) já trazem texto próprio em português.
 */
function isJsonSyntaxError(error: HttpErrorLike): boolean {
  return (
    error instanceof SyntaxError && (error as { type?: unknown }).type === 'entity.parse.failed'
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

    // Barreira de SSRF (#808): o motivo (host, IP, regra) fica só no log; o cliente recebe um 400 genérico.
    if (exception instanceof EgressBlockedError) {
      return { status: 400, body: { statusCode: 400, message: EGRESS_BLOCKED_MESSAGE } };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = this.mapPrismaError(exception);
      if (mapped) {
        return { status: mapped.getStatus(), body: this.httpExceptionBody(mapped) };
      }
    }

    // Erros HTTP públicos de bibliotecas (body-parser: JSON inválido, payload
    // grande) já tinham status próprio no comportamento padrão do Nest; mantém.
    // Qualquer outro erro de biblioteca cai no 500 genérico abaixo.
    if (isHttpErrorLike(exception)) {
      if (isJsonSyntaxError(exception)) {
        return { status: 400, body: { statusCode: 400, message: INVALID_JSON_MESSAGE } };
      }
      const message =
        exception.statusCode >= 500
          ? (STATUS_CODES[exception.statusCode] ?? INTERNAL_ERROR_MESSAGE)
          : exception.message;
      return { status: exception.statusCode, body: { statusCode: exception.statusCode, message } };
    }

    return { status: 500, body: { statusCode: 500, message: INTERNAL_ERROR_MESSAGE } };
  }

  private mapPrismaError(error: Prisma.PrismaClientKnownRequestError): HttpException | null {
    switch (error.code) {
      case 'P2002':
        return new ConflictException(PRISMA_UNIQUE_MESSAGE);
      case 'P2003':
        return this.mapForeignKeyError(error);
      case 'P2025':
        return new NotFoundException(PRISMA_NOT_FOUND_MESSAGE);
      default:
        return null;
    }
  }

  /**
   * P2003 ocorre em escrita (pai inexistente) e em remoção (filhos dependentes).
   * `error.meta` não diz qual: com driver adapter traz só `driverAdapterError`
   * (tipo e constraint). A operação só aparece no início da mensagem
   * (`Invalid \`prisma.product.delete()\` invocation`), lida aqui apenas para
   * classificar (a mensagem nunca é devolvida nem logada). Sem como distinguir,
   * responde 400 com texto neutro.
   */
  private mapForeignKeyError(error: Prisma.PrismaClientKnownRequestError): HttpException {
    const operation = this.prismaOperationOf(error);
    if (operation && FOREIGN_KEY_DELETE_OPERATIONS.has(operation)) {
      return new ConflictException(PRISMA_FOREIGN_KEY_DELETE_MESSAGE);
    }
    if (operation && FOREIGN_KEY_WRITE_OPERATIONS.has(operation)) {
      return new BadRequestException(PRISMA_FOREIGN_KEY_MESSAGE);
    }
    return new BadRequestException(PRISMA_FOREIGN_KEY_NEUTRAL_MESSAGE);
  }

  private prismaOperationOf(error: Error): string | undefined {
    // eslint-disable-next-line no-control-regex
    const plain = error.message.replace(/\u001b\[[0-9;]*m/g, '');
    return /Invalid `prisma\.[A-Za-z0-9_]+\.([A-Za-z]+)\(/.exec(plain)?.[1];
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
      // Erro do Prisma: sem stack (a 1ª linha é a mensagem, que embute os argumentos da consulta).
      const stack =
        exception instanceof Error && !isPrismaClientError(exception)
          ? redactSensitive(exception.stack ?? '')
          : undefined;
      this.logger.error(entry, stack);
    } else {
      this.logger.warn(entry);
    }
  }

  /** Rota pelo padrão (`/products/:id`), não pela URL: URL pode carregar token e id de usuário. */
  private routeOf(request: HttpRequestLike): string {
    if (request.route?.path) {
      return `${request.baseUrl ?? ''}${request.route.path}`;
    }
    return (request.url ?? '').split('?')[0] ?? '';
  }

  private describe(exception: unknown): Record<string, unknown> {
    if (exception instanceof Error && isPrismaClientError(exception)) {
      // A mensagem do Prisma embute o comando com os valores enviados (nome, CPF,
      // e-mail, hash...). Loga só classe, código e nomes de tabela/coluna.
      const code = (exception as { code?: unknown }).code;
      return {
        error: exception.name,
        prismaCode: typeof code === 'string' ? code : undefined,
        prismaMeta: structuralMeta((exception as { meta?: unknown }).meta),
      };
    }
    if (exception instanceof Error) {
      return { error: exception.name, message: redactSensitive(exception.message) };
    }
    return { error: 'NonErrorThrown' };
  }
}

function isPrismaClientError(exception: unknown): boolean {
  return exception instanceof Error && exception.name.startsWith('PrismaClient');
}

/** Copia de `meta` só as chaves que são nome de tabela/coluna/constraint, e só se forem texto. */
function structuralMeta(meta: unknown): Record<string, string | string[]> | undefined {
  if (typeof meta !== 'object' || meta === null) return undefined;
  const source = meta as Record<string, unknown>;
  const picked: Record<string, string | string[]> = {};
  for (const key of PRISMA_STRUCTURAL_META_KEYS) {
    const value = source[key];
    if (typeof value === 'string') {
      picked[key] = value;
    } else if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      picked[key] = value as string[];
    }
  }
  return Object.keys(picked).length > 0 ? picked : undefined;
}

/** Provider único do filtro: `app.module.ts` e os testes usam o mesmo registro. */
export const globalExceptionFilterProviders: Provider[] = [
  { provide: APP_FILTER, useClass: GlobalExceptionFilter },
];
