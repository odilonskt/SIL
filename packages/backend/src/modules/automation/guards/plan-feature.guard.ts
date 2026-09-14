import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { PlanAccessService } from '../../shared/plan-access/plan-access.service';

@Injectable()
export class PlanFeatureGuard implements CanActivate {
  constructor(private readonly planAccess: PlanAccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user: AuthenticatedUser }>();

    const hasAccess = await this.planAccess.hasApiAccess(request.user.userId);

    if (!hasAccess) {
      throw new ForbiddenException(
        'Automação de divulgação disponível apenas para os planos Profissional e Agência com assinatura ativa',
      );
    }

    return true;
  }
}
