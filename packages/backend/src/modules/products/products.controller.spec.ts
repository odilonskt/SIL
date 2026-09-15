import { Test, TestingModule } from '@nestjs/testing';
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
});
