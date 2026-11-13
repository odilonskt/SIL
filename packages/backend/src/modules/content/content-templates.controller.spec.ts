import { GUARDS_METADATA } from '@nestjs/common/constants';
import { NotFoundException } from '@nestjs/common';
import { PlanFeatureGuard } from '../automation/guards/plan-feature.guard';
import { AiContentService } from './ai-content.service';
import { ContentPreviewService } from './content-preview.service';
import { ContentTemplatesController } from './content-templates.controller';
import { ContentTemplatesService } from './content-templates.service';

function buildController(overrides?: { preview?: Partial<ContentPreviewService> }) {
  const service = {} as ContentTemplatesService;
  const ai = {
    generateCopyVariations: jest.fn().mockResolvedValue({ variations: ['x'], discardedCount: 0 }),
  };
  const preview = (overrides?.preview ?? {
    preview: jest.fn(),
  }) as unknown as ContentPreviewService;
  const controller = new ContentTemplatesController(
    service,
    ai as unknown as AiContentService,
    preview,
  );
  return { controller, ai, preview };
}

describe('ContentTemplatesController.generateAiCopy', () => {
  it('usa o userId do token (nunca do corpo) e não tem PlanFeatureGuard', async () => {
    const { controller, ai } = buildController();

    const dto = {
      productId: 'p1',
      userId: 'attacker',
      channel: 'INSTAGRAM',
      locale: 'pt',
      variations: 1,
    } as never;
    await controller.generateAiCopy({ userId: 'u1' } as never, dto);

    expect(ai.generateCopyVariations).toHaveBeenCalledWith('u1', dto);
    const guards = (Reflect.getMetadata(GUARDS_METADATA, controller.generateAiCopy) ??
      []) as unknown[];
    const classGuards = (Reflect.getMetadata(GUARDS_METADATA, ContentTemplatesController) ??
      []) as unknown[];
    expect([...guards, ...classGuards]).not.toContain(PlanFeatureGuard);
  });
});

describe('ContentTemplatesController.previewTemplate', () => {
  it('usa o userId do token e delega pro ContentPreviewService', async () => {
    const previewFn = jest.fn().mockResolvedValue({ text: 'oi', charCount: 2, warnings: [] });
    const { controller, preview } = buildController({ preview: { preview: previewFn } });

    const dto = { templateId: 't1', platform: 'TELEGRAM' } as never;
    const result = await controller.previewTemplate({ userId: 'u1' } as never, dto);

    expect(preview.preview).toHaveBeenCalledWith('u1', dto);
    expect(result).toEqual({ text: 'oi', charCount: 2, warnings: [] });
  });

  it('template sem productId usa produto de exemplo (sem erro, repassado pelo service)', async () => {
    const previewFn = jest
      .fn()
      .mockResolvedValue({ text: 'Produto de exemplo', charCount: 19, warnings: [] });
    const { controller } = buildController({ preview: { preview: previewFn } });

    const dto = { templateId: 't1', platform: 'DISCORD' } as never;
    const result = await controller.previewTemplate({ userId: 'u1' } as never, dto);

    expect(result.warnings).toEqual([]);
    expect(result.text).toBeTruthy();
  });

  it('texto acima do limite do canal: devolve o texto completo (não truncado) e um aviso', async () => {
    const longText = 'x'.repeat(300);
    const previewFn = jest.fn().mockResolvedValue({
      text: longText,
      charCount: 300,
      warnings: ['Texto com 300 caracteres excede o limite de 280 do canal X'],
    });
    const { controller } = buildController({ preview: { preview: previewFn } });

    const dto = { templateId: 't1', platform: 'X' } as never;
    const result = await controller.previewTemplate({ userId: 'u1' } as never, dto);

    expect(result.text).toHaveLength(300);
    expect(result.warnings[0]).toContain('excede o limite');
  });

  it('template de outro usuário: propaga o 404 do service', async () => {
    const previewFn = jest.fn().mockRejectedValue(new NotFoundException('Template não encontrado'));
    const { controller } = buildController({ preview: { preview: previewFn } });

    const dto = { templateId: 'outro-usuario-template', platform: 'TELEGRAM' } as never;
    await expect(controller.previewTemplate({ userId: 'u1' } as never, dto)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
