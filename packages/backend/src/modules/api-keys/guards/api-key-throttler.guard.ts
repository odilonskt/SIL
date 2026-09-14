import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ApiKeyRequest } from './api-key.guard';

// Roda depois do ApiKeyGuard (que já preencheu request.apiKeyId), então o
// limite é por chave de API, não por IP — várias integrações atrás do
// mesmo IP corporativo não dividem o mesmo teto, e uma chave vazada não
// esconde o abuso atrás de IPs variados.
@Injectable()
export class ApiKeyThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: ApiKeyRequest): Promise<string> {
    return req.apiKeyId ?? req.ip ?? 'unknown';
  }
}
