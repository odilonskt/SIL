import { SalesPostsController } from './sales-posts.controller';
import { SalesPostsService } from './sales-posts.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

describe('SalesPostsController (admin/logs)', () => {
  const build = () => {
    const service = { findAllLogsForAdmin: jest.fn().mockResolvedValue([]) };
    const controller = new SalesPostsController(service as unknown as SalesPostsService);
    return { service, controller };
  };
  const userWith = (role: string) =>
    ({ userId: 'u1', email: 'a@b.c', name: 'N', role }) as AuthenticatedUser;

  it.each(['ADMIN', 'ANALYST'])(
    'passa o papel %s ao serviço, que decide o select',
    async (role) => {
      const { service, controller } = build();

      await controller.findAllLogsForAdmin(userWith(role), 'TELEGRAM', 'SENT');

      expect(service.findAllLogsForAdmin).toHaveBeenCalledWith('TELEGRAM', 'SENT', role);
    },
  );
});
