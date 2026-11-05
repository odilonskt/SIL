import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

describe('ProductsController', () => {
  let controller: ProductsController;
  let service: {
    findOne: jest.Mock;
    remove: jest.Mock;
    approve: jest.Mock;
    findAll?: jest.Mock;
  };

  beforeEach(async () => {
    service = {
      findOne: jest.fn(),
      remove: jest.fn(),
      approve: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [{ provide: ProductsService, useValue: service }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<ProductsController>(ProductsController);
  });

  it('findOne repassa o ip e o user-agent da requisição pro serviço', async () => {
    service.findOne.mockResolvedValue({ id: 'prod-1' });
    const req = { ip: '127.0.0.1', headers: { 'user-agent': 'jest-agent' } };

    await controller.findOne('prod-1', req as unknown as Request);

    expect(service.findOne).toHaveBeenCalledWith('prod-1', '127.0.0.1', 'jest-agent');
  });

  it('remove repassa o id do produto e o id do usuário autenticado', async () => {
    service.remove.mockResolvedValue(undefined);

    await controller.remove('prod-1', { userId: 'user-1', email: '', role: 'ADMIN', name: '' });

    expect(service.remove).toHaveBeenCalledWith('prod-1', 'user-1');
  });

  it('approve repassa só o id do produto (sem depender do usuário)', async () => {
    service.approve.mockResolvedValue({ id: 'prod-1', status: 'APPROVED' });

    await controller.approve('prod-1');

    expect(service.approve).toHaveBeenCalledWith('prod-1');
  });

  describe('GET /products (ValidationPipe global)', () => {
    let app: INestApplication;

    beforeEach(async () => {
      service.findAll = jest.fn().mockResolvedValue({ data: [] });
      const moduleRef = await Test.createTestingModule({
        controllers: [ProductsController],
        providers: [{ provide: ProductsService, useValue: service }],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue({ canActivate: () => true })
        .overrideGuard(RolesGuard)
        .useValue({ canActivate: () => true })
        .compile();
      app = moduleRef.createNestApplication();
      app.useGlobalPipes(
        new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
      );
      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it.each(['limit=100000000', 'page=abc', 'page=0', 'limit=-5', 'limit=51'])(
      '?%s dá 400 sem chamar findAll',
      async (qs) => {
        await request(app.getHttpServer()).get(`/products?${qs}`).expect(400);
        expect(service.findAll).not.toHaveBeenCalled();
      },
    );

    it('?limit=50 chega ao serviço como 50', async () => {
      await request(app.getHttpServer()).get('/products?limit=50').expect(200);
      expect(service.findAll).toHaveBeenCalledWith(1, 50, undefined, undefined);
    });

    it('sem query chega page=1 e limit=10', async () => {
      await request(app.getHttpServer()).get('/products').expect(200);
      expect(service.findAll).toHaveBeenCalledWith(1, 10, undefined, undefined);
    });

    it('repassa category e search', async () => {
      await request(app.getHttpServer()).get('/products?category=c1&search=tenis').expect(200);
      expect(service.findAll).toHaveBeenCalledWith(1, 10, 'c1', 'tenis');
    });
  });
});
