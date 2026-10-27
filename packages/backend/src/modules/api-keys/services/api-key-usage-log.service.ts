import { Injectable, Logger } from '@nestjs/common';
import { Request } from 'express';
import { PrismaService } from '../../shared/prisma/prisma.service';

// Único caminho de escrita do log de uso por chave (ApiKeyRequestLog), usado
// pelo ApiKeyAuditInterceptor (respostas do handler) e pelos guards
// (recusas 403/429 depois que a chave já foi identificada). Nunca lança:
// falha ao gravar o log não pode mudar a resposta da requisição.
@Injectable()
export class ApiKeyUsageLogService {
  private readonly logger = new Logger(ApiKeyUsageLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(apiKeyId: string, request: Request, statusCode: number): Promise<void> {
    try {
      await this.prisma.apiKeyRequestLog.create({
        data: {
          apiKeyId,
          endpoint: `${request.method} ${request.path}`,
          statusCode,
          ip: request.ip,
        },
      });
    } catch (error: unknown) {
      // Sem a chave, IP ou corpo da requisição no log da aplicação.
      this.logger.warn(
        `Falha ao gravar log de uso da chave de API (status ${statusCode}): ${
          error instanceof Error ? error.message : 'erro desconhecido'
        }`,
      );
    }
  }
}
