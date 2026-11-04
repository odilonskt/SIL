import { GUARDS_METADATA } from '@nestjs/common/constants';
import { PlanFeatureGuard } from '../automation/guards/plan-feature.guard';
import { AiContentService } from './ai-content.service';
import { ContentTemplatesController } from './content-templates.controller';
import { ContentTemplatesService } from './content-templates.service';

describe('ContentTemplatesController.generateAiCopy', () => {
  it('usa o userId do token (nunca do corpo) e não tem PlanFeatureGuard', async () => {
    const ai = { generatePersuasiveCopy: jest.fn().mockResolvedValue({ content: 'x' }) };
    const controller = new ContentTemplatesController(
      {} as ContentTemplatesService,
      ai as unknown as AiContentService,
    );

    const dto = { productId: 'p1', userId: 'attacker' } as never;
    await controller.generateAiCopy({ userId: 'u1' } as never, dto);

    expect(ai.generatePersuasiveCopy).toHaveBeenCalledWith('u1', 'p1');
    const guards = (Reflect.getMetadata(GUARDS_METADATA, controller.generateAiCopy) ??
      []) as unknown[];
    const classGuards = (Reflect.getMetadata(GUARDS_METADATA, ContentTemplatesController) ??
      []) as unknown[];
    expect([...guards, ...classGuards]).not.toContain(PlanFeatureGuard);
  });
});
