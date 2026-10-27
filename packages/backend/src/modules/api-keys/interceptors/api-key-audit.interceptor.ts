import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Response } from 'express';
import { catchError, Observable, tap, throwError } from 'rxjs';
import { ApiKeyRequest } from '../guards/api-key.guard';
import { ApiKeyUsageLogService } from '../services/api-key-usage-log.service';

interface HttpExceptionLike {
  getStatus?: () => number;
}

// Registra respostas do handler (sucesso e exceções lançadas dentro dele, ex.:
// 404 de produto). Recusas que acontecem antes, nos guards (403 de plano/cota,
// 429 por chave), são registradas pelos próprios guards via o mesmo service.
@Injectable()
export class ApiKeyAuditInterceptor implements NestInterceptor {
  constructor(private readonly usageLog: ApiKeyUsageLogService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<ApiKeyRequest>();
    const response = context.switchToHttp().getResponse<Response>();

    return next.handle().pipe(
      tap(() => this.log(request, response.statusCode)),
      catchError((error: HttpExceptionLike) => {
        const statusCode = typeof error.getStatus === 'function' ? error.getStatus() : 500;
        this.log(request, statusCode);
        return throwError(() => error);
      }),
    );
  }

  private log(request: ApiKeyRequest, statusCode: number): void {
    if (!request.apiKeyId) {
      return;
    }
    // Fire-and-forget como antes; record() nunca rejeita.
    void this.usageLog.record(request.apiKeyId, request, statusCode);
  }
}
