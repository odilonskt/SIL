import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { PrismaService } from '../../shared/prisma/prisma.service';

@Injectable()
export class PlanFeatureGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user: AuthenticatedUser }>();

    const subscription = await this.prisma.subscription.findUnique({
      where: { userId: request.user.userId },
      select: {
        status: true,
        plan: { select: { apiEnabled: true } },
      },
    });

    if (
      !subscription ||
      subscription.status !== 'ACTIVE' ||
      !subscription.plan.apiEnabled
    ) {
      throw new ForbiddenException(
        'Automação de divulgação disponível apenas para os planos Profissional e Agência com assinatura ativa',
      );
    }

    return true;
  }
}
