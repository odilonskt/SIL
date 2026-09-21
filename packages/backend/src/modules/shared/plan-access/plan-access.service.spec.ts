import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { PlanAccessService } from './plan-access.service';

describe('PlanAccessService', () => {
  let service: PlanAccessService;
  let prisma: {
    subscription: { findUnique: jest.Mock };
    salesPost: { count: jest.Mock };
  };

  beforeEach(async () => {
    prisma = {
      subscription: { findUnique: jest.fn() },
      salesPost: { count: jest.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [PlanAccessService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<PlanAccessService>(PlanAccessService);
  });

  describe('assertCanPublish', () => {
    it('rejeita sem assinatura ativa', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);

      await expect(service.assertCanPublish('user-1')).rejects.toThrow(ForbiddenException);
      expect(prisma.salesPost.count).not.toHaveBeenCalled();
    });

    it('permite sem limitar quando o plano não define maxPublicationsPerMonth', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: null },
      });

      await expect(service.assertCanPublish('user-1')).resolves.toBeUndefined();
      expect(prisma.salesPost.count).not.toHaveBeenCalled();
    });

    it('rejeita quando o volume de publicações do mês já atingiu o limite do plano', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: 500 },
      });
      prisma.salesPost.count.mockResolvedValue(500);

      await expect(service.assertCanPublish('user-1')).rejects.toThrow(ForbiddenException);
    });

    it('permite quando o volume do mês ainda está abaixo do limite do plano', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: 500 },
      });
      prisma.salesPost.count.mockResolvedValue(499);

      await expect(service.assertCanPublish('user-1')).resolves.toBeUndefined();
    });
  });
});
