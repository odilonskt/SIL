import { GUARDS_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { PlanFeatureGuard } from './guards/plan-feature.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { SalesPostsController } from './sales-posts.controller';
import { SalesPostsService } from './sales-posts.service';

describe('SalesPostsController: logs de admin e feed público', () => {
  let controller: SalesPostsController;
  let service: { findAllLogsForAdmin: jest.Mock; getPublicFeed: jest.Mock };

  beforeEach(() => {
    service = {
      findAllLogsForAdmin: jest.fn().mockResolvedValue([]),
      getPublicFeed: jest.fn().mockResolvedValue([]),
    };
    controller = new SalesPostsController(service as unknown as SalesPostsService);
  });

  describe('admin/logs', () => {
    // O `role` do token é só uma claim (vale 7 dias): quem decide o e-mail é o papel que o service
    // relê do banco, então o controller passa o id de quem pediu, nunca o papel do token.
    const user = {
      userId: 'user-1',
      email: 'a@example.com',
      role: 'ADMIN',
      name: 'A',
    } satisfies AuthenticatedUser;

    it('passa filtros e o id do usuário logado ao service (nunca o papel do token)', async () => {
      await controller.findAllLogsForAdmin(user, { platform: 'TELEGRAM', status: 'SENT' });

      expect(service.findAllLogsForAdmin).toHaveBeenCalledWith('TELEGRAM', 'SENT', 'user-1');
      expect(service.findAllLogsForAdmin.mock.calls[0]).not.toContain('ADMIN');
    });

    it('continua restrita a ADMIN e ANALYST', () => {
      const roles = Reflect.getMetadata(
        ROLES_KEY,
        SalesPostsController.prototype.findAllLogsForAdmin,
      );

      expect(roles).toEqual(['ADMIN', 'ANALYST']);
    });
  });

  describe('feed/public', () => {
    it('delega ao service e não recebe usuário (rota sem login)', async () => {
      await controller.getPublicFeed();

      expect(service.getPublicFeed).toHaveBeenCalledWith();
    });

    it('é a rota pública: por isso o feed não pode identificar pessoas', () => {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, SalesPostsController.prototype.getPublicFeed)).toBe(
        true,
      );
    });
  });
});

describe('SalesPostsController: confirm-sent (#176)', () => {
  const user = { userId: 'user-1', email: 'a@example.com', role: 'USER', name: 'A' };
  const handler = SalesPostsController.prototype.confirmAssistedSent;

  it('passa o dono do token, o post e o destino da rota ao service (nunca um id do corpo)', async () => {
    const service = { confirmAssistedSent: jest.fn().mockResolvedValue({ id: 'post-1' }) };
    const controller = new SalesPostsController(service as unknown as SalesPostsService);

    await controller.confirmAssistedSent(user, 'post-1', 'target-1');

    expect(service.confirmAssistedSent).toHaveBeenCalledWith('user-1', 'post-1', 'target-1');
  });

  it('é POST :id/targets/:targetId/confirm-sent, autenticada e com plano de automação', () => {
    expect(Reflect.getMetadata('path', handler)).toBe(':id/targets/:targetId/confirm-sent');
    expect(Reflect.getMetadata('method', handler)).toBe(1); // RequestMethod.POST
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(PlanFeatureGuard);
  });

  it('não sai do limite de taxa global (sem @SkipThrottle em nenhum dos dois throttlers)', () => {
    expect(Reflect.getMetadata('THROTTLER:SKIPdefault', handler)).toBeUndefined();
    expect(Reflect.getMetadata('THROTTLER:SKIPapi-key', handler)).toBeUndefined();
  });
});
