import Anthropic from '@anthropic-ai/sdk';
import { BadRequestException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { AiContentService } from './ai-content.service';

const mockCreate = jest.fn();
jest.mock('@anthropic-ai/sdk', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ messages: { create: mockCreate } })),
}));

const approved = {
  id: 'p1',
  name: 'N',
  description: 'D',
  price: null,
  originalPrice: null,
  status: 'APPROVED',
};

describe('AiContentService', () => {
  let service: AiContentService;
  let prisma: { product: { findUnique: jest.Mock } };
  let planAccess: { assertCanGenerateAi: jest.Mock; recordAiGeneration: jest.Mock };

  beforeEach(async () => {
    mockCreate.mockReset().mockResolvedValue({ content: [{ type: 'text', text: 'Oferta!' }] });
    prisma = {
      product: {
        findUnique: jest.fn().mockResolvedValue(approved),
      },
    };
    planAccess = {
      assertCanGenerateAi: jest.fn().mockResolvedValue(undefined),
      recordAiGeneration: jest.fn().mockResolvedValue(undefined),
    };
    const module = await Test.createTestingModule({
      providers: [
        AiContentService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: () => 'key' } },
        { provide: PlanAccessService, useValue: planAccess },
      ],
    }).compile();
    service = module.get(AiContentService);
  });

  it('sucesso grava 1 AiGeneration (userId, productId, cached=false)', async () => {
    await expect(service.generatePersuasiveCopy('u1', 'p1')).resolves.toEqual({
      content: 'Oferta!',
    });
    expect(planAccess.recordAiGeneration).toHaveBeenCalledTimes(1);
    expect(planAccess.recordAiGeneration).toHaveBeenCalledWith('u1', 'p1', false);
  });

  it('cliente Anthropic criado com timeout 20s e sem retentativas', async () => {
    await service.generatePersuasiveCopy('u1', 'p1');
    expect(Anthropic).toHaveBeenCalledWith({ apiKey: 'key', timeout: 20000, maxRetries: 0 });
  });

  it('sem chave: 400 genérico, sem citar a variável', async () => {
    const module = await Test.createTestingModule({
      providers: [
        AiContentService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: () => undefined } },
        { provide: PlanAccessService, useValue: planAccess },
      ],
    }).compile();
    const err = await module
      .get(AiContentService)
      .generatePersuasiveCopy('u1', 'p1')
      .catch((e: Error) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect((err as Error).message).toBe('Serviço de geração indisponível no momento');
    expect((err as Error).message).not.toContain('ANTHROPIC');
  });

  it('trunca nome (500) e descrição (2000) no prompt', async () => {
    prisma.product.findUnique.mockResolvedValue({
      ...approved,
      name: 'n'.repeat(600),
      description: 'd'.repeat(3000),
    });
    await service.generatePersuasiveCopy('u1', 'p1');
    const prompt: string = mockCreate.mock.calls[0][0].messages[0].content;
    expect(prompt).toContain(`Nome: ${'n'.repeat(500)}\n`);
    expect(prompt).toContain(`Descrição: ${'d'.repeat(2000)}\n`);
  });

  it('erro do provedor não grava', async () => {
    mockCreate.mockRejectedValue(new Error('boom'));
    await expect(service.generatePersuasiveCopy('u1', 'p1')).rejects.toThrow('boom');
    expect(planAccess.recordAiGeneration).not.toHaveBeenCalled();
  });

  it('registro lança: devolve o texto, loga sem PII e libera a trava', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    planAccess.recordAiGeneration.mockRejectedValueOnce(
      new Error('insert falhou: Oferta! key secreta'),
    );
    await expect(service.generatePersuasiveCopy('u1', 'p1')).resolves.toEqual({
      content: 'Oferta!',
    });
    expect(logSpy).toHaveBeenCalledTimes(1);
    const logged = String(logSpy.mock.calls[0][0]);
    expect(logged).toContain('u1');
    expect(logged).toContain('Error');
    expect(logged).not.toContain('Oferta!');
    expect(logged).not.toContain('secreta');
    expect(logged).not.toContain('key');
    await expect(service.generatePersuasiveCopy('u1', 'p1')).resolves.toBeDefined();
    logSpy.mockRestore();
  });

  it('produto PENDING dá 404 sem provedor nem cota', async () => {
    prisma.product.findUnique.mockResolvedValue({ id: 'p1', status: 'PENDING' });
    await expect(service.generatePersuasiveCopy('u1', 'p1')).rejects.toThrow(NotFoundException);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(planAccess.assertCanGenerateAi).not.toHaveBeenCalled();
    expect(planAccess.recordAiGeneration).not.toHaveBeenCalled();
  });

  it('cota esgotada não chama o provedor', async () => {
    planAccess.assertCanGenerateAi.mockRejectedValue(new ForbiddenException());
    await expect(service.generatePersuasiveCopy('u1', 'p1')).rejects.toThrow(ForbiddenException);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(planAccess.recordAiGeneration).not.toHaveBeenCalled();
  });

  it('libera a trava quando a geração lança (provedor ou cota): próxima chamada do usuário passa', async () => {
    mockCreate.mockRejectedValueOnce(new Error('boom'));
    await expect(service.generatePersuasiveCopy('u1', 'p1')).rejects.toThrow('boom');
    planAccess.assertCanGenerateAi.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.generatePersuasiveCopy('u1', 'p1')).rejects.toThrow(ForbiddenException);
    await expect(service.generatePersuasiveCopy('u1', 'p1')).resolves.toEqual({
      content: 'Oferta!',
    });
  });

  it('duas requisições simultâneas do mesmo usuário: a segunda recebe 429', async () => {
    const first = service.generatePersuasiveCopy('u1', 'p1');
    await expect(service.generatePersuasiveCopy('u1', 'p1')).rejects.toMatchObject({ status: 429 });
    await first;
    await expect(service.generatePersuasiveCopy('u1', 'p1')).resolves.toBeDefined();
  });
});
