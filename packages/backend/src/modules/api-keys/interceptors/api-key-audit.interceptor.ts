import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Response } from 'express';
import { catchError, Observable, tap, throwError } from 'rxjs';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ApiKeyRequest } from '../guards/api-key.guard';

interface HttpExceptionLike {
  getStatus?: () => number;
}

@Injectable()
export class ApiKeyAuditInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const request = context.switchToHttp().getRequest<ApiKeyRequest>();
    const response = context.switchToHttp().getResponse<Response>();

    return next.handle().pipe(
      tap(() => this.log(request, response.statusCode)),
      catchError((error: HttpExceptionLike) => {
        const statusCode =
          typeof error.getStatus === 'function' ? error.getStatus() : 500;
        void this.log(request, statusCode);
        return throwError(() => error);
      }),
    );
  }

  private async log(request: ApiKeyRequest, statusCode: number) {
    if (!request.apiKeyId) {
      return;
    }

    await this.prisma.apiKeyRequestLog.create({
      data: {
        apiKeyId: request.apiKeyId,
        endpoint: `${request.method} ${request.path}`,
        statusCode,
        ip: request.ip,
      },
    });
  }
}
