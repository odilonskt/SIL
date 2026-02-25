import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsController', () => {
  let controller: AnalyticsController;
  let service: AnalyticsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [
        {
          provide: AnalyticsService,
          useValue: {
            getDashboardStats: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<AnalyticsController>(AnalyticsController);
    service = module.get<AnalyticsService>(AnalyticsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getDashboardStats', () => {
    it('should return dashboard stats', async () => {
      const mockStats = {
        totals: {
          users: 10,
          products: 5,
          feedbacks: 20,
          categories: 3,
        },
        recent: {
          users: [],
          products: [],
        },
        topProducts: [],
        feedbackTrend: [],
      };
      jest.spyOn(service, 'getDashboardStats').mockResolvedValue(mockStats as any);

      const result = await controller.getDashboardStats();
      expect(result).toEqual(mockStats);
    });
  });
});
