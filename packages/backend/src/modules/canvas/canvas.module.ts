import { Module } from '@nestjs/common';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { CANVAS_STORAGE } from './canvas-storage';
import { CanvasAiController } from './canvas-ai.controller';
import { CanvasAiProvider } from './canvas-ai.provider';
import { CanvasAiService } from './canvas-ai.service';
import { CanvasDesignsController } from './canvas-designs.controller';
import { CanvasDesignsService } from './canvas-designs.service';
import { CanvasTemplatesController } from './canvas-templates.controller';
import { CanvasTemplatesService } from './canvas-templates.service';
import { CanvasUploadsController } from './canvas-uploads.controller';
import { CanvasUploadsService } from './canvas-uploads.service';
import { LocalCanvasStorage } from './local-canvas-storage';

// Artes do canvas (BR-CANV-*): contrato do documento, API de artes (#864), upload de imagem (#866), modelos (#874) e sugestão por IA (#870).
@Module({
  imports: [PlanAccessModule],
  controllers: [
    CanvasAiController,
    CanvasDesignsController,
    CanvasTemplatesController,
    CanvasUploadsController,
  ],
  providers: [
    CanvasAiProvider,
    CanvasAiService,
    CanvasDesignsService,
    CanvasTemplatesService,
    CanvasUploadsService,
    { provide: CANVAS_STORAGE, useClass: LocalCanvasStorage },
  ],
  exports: [CanvasDesignsService, CanvasTemplatesService, CanvasUploadsService],
})
export class CanvasModule {}
