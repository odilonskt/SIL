import { Test, TestingModule } from '@nestjs/testing';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { FeedbackController } from './feedback.controller';
import { FeedbackService } from './feedback.service';

const user: AuthenticatedUser = {
  userId: 'user-1',
  email: 'user@example.com',
  role: 'USER',
  name: 'User',
};

describe('FeedbackController', () => {
  let controller: FeedbackController;
  let service: { findAll: jest.Mock; toggleLike: jest.Mock; remove: jest.Mock };

  beforeEach(async () => {
    service = { findAll: jest.fn(), toggleLike: jest.fn(), remove: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [FeedbackController],
      providers: [{ provide: FeedbackService, useValue: service }],
    }).compile();

    controller = module.get<FeedbackController>(FeedbackController);
  });

  it('o filtro "mine" sempre usa o id do usuário autenticado, nunca um valor vindo do cliente', async () => {
    service.findAll.mockResolvedValue({ feedbacks: [], meta: {} });

    await controller.findAll(
      { page: 1, limit: 10, mine: true },
      user,
    );

    expect(service.findAll).toHaveBeenCalledWith('user-1', 1, 10, undefined, 'user-1');
  });

  it('sem mine=true, não filtra por autor', async () => {
    service.findAll.mockResolvedValue({ feedbacks: [], meta: {} });

    await controller.findAll({ page: 1, limit: 10, mine: false }, user);

    expect(service.findAll).toHaveBeenCalledWith('user-1', 1, 10, undefined, undefined);
  });

  it('toggleLike usa o id do usuário autenticado, não um valor do corpo/query', async () => {
    service.toggleLike.mockResolvedValue({ liked: true, likesCount: 1 });

    await controller.toggleLike('fb-1', user);

    expect(service.toggleLike).toHaveBeenCalledWith('user-1', 'fb-1');
  });

  it('remove repassa o id do feedback e o id do usuário autenticado', async () => {
    service.remove.mockResolvedValue({ id: 'fb-1' });

    await controller.remove('fb-1', user);

    expect(service.remove).toHaveBeenCalledWith('fb-1', 'user-1');
  });
});
