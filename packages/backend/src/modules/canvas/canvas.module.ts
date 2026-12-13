import { Module } from '@nestjs/common';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { CANVAS_STORAGE } from './canvas-storage';
import { CanvasDesignsController } from './canvas-designs.controller';
import { CanvasDesignsService } from './canvas-designs.service';
import { CanvasUploadsController } from './canvas-uploads.controller';
import { CanvasUploadsService } from './canvas-uploads.service';
import { LocalCanvasStorage } from './local-canvas-storage';

// Artes do canvas (BR-CANV-*): contrato do documento, API de artes (#864) e upload de imagem (#866).
@Module({
  imports: [PlanAccessModule],
  controllers: [CanvasDesignsController, CanvasUploadsController],
  providers: [
    CanvasDesignsService,
    CanvasUploadsService,
    { provide: CANVAS_STORAGE, useClass: LocalCanvasStorage },
  ],
  exports: [CanvasDesignsService, CanvasUploadsService],
})
export class CanvasModule {}
