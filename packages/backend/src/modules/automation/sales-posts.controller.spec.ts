import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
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
