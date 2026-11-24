import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { BotAnalyticsService } from './bot-analytics.service';
import { ChannelAnalyticsService } from './channel-analytics.service';
import { ChannelPerformanceService } from './channel-performance.service';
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
  let performance: { getChannelPerformance: jest.Mock };
  let bots: { getBots: jest.Mock; getBot: jest.Mock };
  let channels: { getChannels: jest.Mock; getAudience: jest.Mock; getCorrelations: jest.Mock };

  beforeEach(async () => {
    service = { getCampaignAnalytics: jest.fn(), getCampaignsOverview: jest.fn() };
    performance = { getChannelPerformance: jest.fn() };
    bots = { getBots: jest.fn(), getBot: jest.fn() };
    channels = { getChannels: jest.fn(), getAudience: jest.fn(), getCorrelations: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [
        { provide: AnalyticsService, useValue: service },
        { provide: ChannelAnalyticsService, useValue: channels },
        { provide: ChannelPerformanceService, useValue: performance },
        { provide: BotAnalyticsService, useValue: bots },
      ],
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

  it('bots usa o userId do token e o período (weekly por padrão)', async () => {
    await controller.getBots(user, {});
    await controller.getBot(user, 'bot-1', { period: 'monthly' });

    expect(bots.getBots).toHaveBeenCalledWith('user-1', 'weekly');
    expect(bots.getBot).toHaveBeenCalledWith('user-1', 'bot-1', 'monthly');
  });

  it('getCampaignsOverview nunca aceita um userId vindo de fora do token', async () => {
    service.getCampaignsOverview.mockResolvedValue({ campaigns: [] });

    await controller.getCampaignsOverview(user);

    expect(service.getCampaignsOverview).toHaveBeenCalledWith('user-1');
  });

  it.each(['getChannels', 'getAudience', 'getCorrelations'] as const)(
    '%s usa só o userId do token e weekly por padrão',
    async (method) => {
      await controller[method](user, {});
      await controller[method](user, { period: 'monthly' });

      expect(channels[method]).toHaveBeenNthCalledWith(1, 'user-1', 'weekly');
      expect(channels[method]).toHaveBeenNthCalledWith(2, 'user-1', 'monthly');
    },
  );

  it('getChannelPerformance usa só o userId do token e 30 dias por padrão', async () => {
    await controller.getChannelPerformance(user, {});
    await controller.getChannelPerformance(user, { days: 60 });

    expect(performance.getChannelPerformance).toHaveBeenNthCalledWith(1, 'user-1', 30);
    expect(performance.getChannelPerformance).toHaveBeenNthCalledWith(2, 'user-1', 60);
  });
});
