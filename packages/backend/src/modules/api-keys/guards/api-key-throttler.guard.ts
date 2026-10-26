import { ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard } from '@nestjs/throttler';
import { ApiKeyUsageLogService } from '../services/api-key-usage-log.service';
import { ApiKeyRequest } from './api-key.guard';

// Roda depois do ApiKeyGuard (que já preencheu request.apiKeyId), então o
// limite é por chave de API, não por IP — várias integrações atrás do
// mesmo IP corporativo não dividem o mesmo teto, e uma chave vazada não
// esconde o abuso atrás de IPs variados.
@Injectable()
export class ApiKeyThrottlerGuard extends ThrottlerGuard {
  // Injeção por propriedade para não reescrever o construtor do ThrottlerGuard.
  @Inject(ApiKeyUsageLogService)
  private readonly usageLog!: ApiKeyUsageLogService;

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      return await super.canActivate(context);
    } catch (error: unknown) {
      // 429 de uma chave já identificada entra no log de uso da chave.
      const request = context.switchToHttp().getRequest<ApiKeyRequest>();
      if (error instanceof ThrottlerException && request.apiKeyId) {
        await this.usageLog.record(request.apiKeyId, request, HttpStatus.TOO_MANY_REQUESTS);
      }
      throw error;
    }
  }

  protected async getTracker(req: ApiKeyRequest): Promise<string> {
    return req.apiKeyId ?? req.ip ?? 'unknown';
  }
}
