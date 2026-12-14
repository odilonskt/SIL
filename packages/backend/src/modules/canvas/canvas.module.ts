import { Module } from '@nestjs/common';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { CANVAS_STORAGE } from './canvas-storage';
import { CanvasDesignsController } from './canvas-designs.controller';
import { CanvasDesignsService } from './canvas-designs.service';
import { CanvasTemplatesController } from './canvas-templates.controller';
import { CanvasTemplatesService } from './canvas-templates.service';
import { CanvasUploadsController } from './canvas-uploads.controller';
import { CanvasUploadsService } from './canvas-uploads.service';
import { LocalCanvasStorage } from './local-canvas-storage';

// Artes do canvas (BR-CANV-*): contrato do documento, API de artes (#864), upload de imagem (#866) e modelos (#874).
@Module({
  imports: [PlanAccessModule],
  controllers: [CanvasDesignsController, CanvasTemplatesController, CanvasUploadsController],
  providers: [
    CanvasDesignsService,
    CanvasTemplatesService,
    CanvasUploadsService,
    { provide: CANVAS_STORAGE, useClass: LocalCanvasStorage },
  ],
  exports: [CanvasDesignsService, CanvasTemplatesService, CanvasUploadsService],
})
export class CanvasModule {}
