import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

const user: AuthenticatedUser = {
  userId: 'user-1',
  email: 'user@example.com',
  role: 'USER',
  name: 'User',
};

describe('AnalyticsController', () => {
  let controller: AnalyticsController;
  let service: { getCampaignAnalytics: jest.Mock; getCampaignsOverview: jest.Mock };

  beforeEach(async () => {
    service = { getCampaignAnalytics: jest.fn(), getCampaignsOverview: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [{ provide: AnalyticsService, useValue: service }],
    })
      // GET /analytics/dashboard exige @Roles('ADMIN') — a checagem em si é
      // testada em auth/guards/roles.guard.spec.ts.
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AnalyticsController>(AnalyticsController);
  });

  it('getCampaignAnalytics sempre usa o id do usuário autenticado pro escopo de dono', async () => {
    service.getCampaignAnalytics.mockResolvedValue({ campaign: { id: 'camp-1' } });

    await controller.getCampaignAnalytics(user, 'camp-1');

    expect(service.getCampaignAnalytics).toHaveBeenCalledWith('user-1', 'camp-1');
  });

  it('getCampaignsOverview nunca aceita um userId vindo de fora do token', async () => {
    service.getCampaignsOverview.mockResolvedValue({ campaigns: [] });

    await controller.getCampaignsOverview(user);

    expect(service.getCampaignsOverview).toHaveBeenCalledWith('user-1');
  });
});
