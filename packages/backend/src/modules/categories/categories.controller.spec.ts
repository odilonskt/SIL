import { Test, TestingModule } from '@nestjs/testing';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';

describe('CategoriesController', () => {
  let controller: CategoriesController;
  let service: {
    create: jest.Mock;
    findAll: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };

  beforeEach(async () => {
    service = {
      create: jest.fn(),
      findAll: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CategoriesController],
      providers: [{ provide: CategoriesService, useValue: service }],
    })
      // A autorização (@Roles('ADMIN')) é coberta em roles.guard.spec.ts —
      // aqui só queremos testar a delegação do controller pro serviço.
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<CategoriesController>(CategoriesController);
  });

  it('create repassa o DTO pro serviço', async () => {
    service.create.mockResolvedValue({ id: 'cat-1', name: 'Eletrônicos' });

    const result = await controller.create({ name: 'Eletrônicos' });

    expect(service.create).toHaveBeenCalledWith({ name: 'Eletrônicos' });
    expect(result).toEqual({ id: 'cat-1', name: 'Eletrônicos' });
  });

  it('remove repassa o id pro serviço', async () => {
    service.remove.mockResolvedValue({ message: 'Categoria removida com sucesso' });

    await controller.remove('cat-1');

    expect(service.remove).toHaveBeenCalledWith('cat-1');
  });

  // create/update/remove exigem @Roles('ADMIN') via RolesGuard — a
  // aplicação real dessa checagem é testada em auth/guards/roles.guard.spec.ts,
  // não aqui (o controller em si não tem lógica de autorização própria).
});
