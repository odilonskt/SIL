import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { ApiKeyWriteAccess } from '../../../../generated/prisma/client';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ApiKeyUsageLogService } from '../services/api-key-usage-log.service';
import { hashApiKey } from '../utils/hash-api-key';

export interface ApiKeyRequest extends Request {
  apiKeyId?: string;
  apiKeyUserId?: string;
  apiKeyWriteAccess?: ApiKeyWriteAccess;
}

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usageLog: ApiKeyUsageLogService,
    private readonly planAccess: PlanAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ApiKeyRequest>();

    // Nunca aceitar a chave via query string, só via header.
    if (request.query.api_key || request.query.apiKey) {
      throw new UnauthorizedException(
        'Chave de API não pode ser enviada via query string, use o header X-API-Key',
      );
    }

    const rawKey = request.header('X-API-Key');
    if (!rawKey) {
      throw new UnauthorizedException('Header X-API-Key ausente');
    }

    const keyHash = hashApiKey(rawKey);
    const apiKey = await this.prisma.apiKey.findUnique({
      where: { keyHash },
      select: {
        id: true,
        userId: true,
        revokedAt: true,
        expiresAt: true,
        writeAccess: true,
        user: { select: { isActive: true } },
      },
    });

    // Mesma mensagem para "não existe" e "revogada/expirada": não vazar qual caso é.
    const invalidKeyError = new UnauthorizedException('Chave de API inválida');

    // Conta desativada responde como chave revogada (BR-USER-004).
    if (!apiKey || apiKey.revokedAt || !apiKey.user.isActive) {
      throw invalidKeyError;
    }
    if (apiKey.expiresAt && apiKey.expiresAt.getTime() < Date.now()) {
      throw invalidKeyError;
    }

    // Daqui em diante a chave está identificada: toda recusa entra no log de
    // uso da chave (o ApiKeyAuditInterceptor não roda quando o guard recusa).
    // Vigência de assinatura e flag do plano vêm só do PlanAccessService
    // (nunca query ad hoc de Subscription/Plan aqui, ver CLAUDE.md).
    const { hasAccess, maxApiRequestsPerMonth } = await this.planAccess.hasApiAccess(apiKey.userId);
    if (!hasAccess) {
      await this.usageLog.record(apiKey.id, request, HttpStatus.FORBIDDEN);
      throw new ForbiddenException('O plano atual da conta não inclui acesso à API');
    }

    const monthlyLimit = maxApiRequestsPerMonth;
    if (monthlyLimit !== null) {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);

      // Cota é da conta: soma todas as chaves, revogadas inclusive.
      // shortcut: conta linhas de log, então uma rajada passa do limite; contador atômico na change harden-api-keys-and-pii-retention.
      const usedThisMonth = await this.prisma.apiKeyRequestLog.count({
        where: { apiKey: { userId: apiKey.userId }, createdAt: { gte: startOfMonth } },
      });

      if (usedThisMonth >= monthlyLimit) {
        await this.usageLog.record(apiKey.id, request, HttpStatus.FORBIDDEN);
        throw new ForbiddenException(
          'Limite mensal de requisições da API do plano atual foi atingido',
        );
      }
    }

    await this.prisma.apiKey.update({
      where: { id: apiKey.id },
      data: { lastUsedAt: new Date(), requestsCount: { increment: 1 } },
    });

    request.apiKeyId = apiKey.id;
    request.apiKeyUserId = apiKey.userId;
    request.apiKeyWriteAccess = apiKey.writeAccess;

    return true;
  }
}
