import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AdminCustomersController } from './admin-customers.controller';
import { AdminCustomersService } from './admin-customers.service';

// Auth falsa: "Bearer <id>" vira o usuário; sem header = 401 (como o JwtAuthGuard global).
class FakeAuth implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const h = req.headers.authorization as string | undefined;
    if (!h) throw new UnauthorizedException();
    req.user = { userId: h.replace('Bearer ', '') };
    return true;
  }
}

describe('admin/customers através do RolesGuard real', () => {
  let app: INestApplication;
  const svc = {
    getMetrics: jest.fn().mockResolvedValue({}),
    list: jest.fn().mockResolvedValue({}),
  };
  const roles: Record<string, string> = { u: 'USER', s: 'SUPPORT', n: 'ANALYST', a: 'ADMIN' };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [AdminCustomersController],
      providers: [
        RolesGuard,
        { provide: AdminCustomersService, useValue: svc },
        {
          provide: PrismaService,
          useValue: {
            user: {
              findUnique: ({ where }: { where: { id: string } }) =>
                Promise.resolve(roles[where.id] ? { role: roles[where.id] } : null),
            },
          },
        },
      ],
    }).compile();
    app = mod.createNestApplication();
    app.useGlobalGuards(new FakeAuth());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    await app.init();
  });
  afterAll(() => app.close());

  const paths = ['/admin/customers/metrics', '/admin/customers'];
  it.each(paths)('%s sem token = 401', async (p) => {
    await request(app.getHttpServer()).get(p).expect(401);
  });
  it.each(paths.flatMap((p) => ['u', 's', 'n'].map((r) => [p, r])))(
    '%s com %s = 403',
    async (p, r) => {
      await request(app.getHttpServer()).get(p).set('Authorization', `Bearer ${r}`).expect(403);
      expect(svc.getMetrics).not.toHaveBeenCalled();
      expect(svc.list).not.toHaveBeenCalled();
    },
  );
  it.each(paths)('%s ADMIN = 200', async (p) => {
    await request(app.getHttpServer()).get(p).set('Authorization', 'Bearer a').expect(200);
  });
  it.each([
    '/admin/customers/metrics?period=5',
    '/admin/customers?limit=51',
    '/admin/customers?page=1001',
    '/admin/customers?plan=XYZ',
    '/admin/customers?role=ADMIN',
    '/admin/customers?createdFrom=2026-W10',
  ])('%s ADMIN = 400', async (p) => {
    await request(app.getHttpServer()).get(p).set('Authorization', 'Bearer a').expect(400);
  });
});
