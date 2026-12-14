import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QueueModule } from '../shared/queue/queue.module';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { CANVAS_STORAGE } from './canvas-storage';
import { CanvasAiController } from './canvas-ai.controller';
import { CanvasAiProvider } from './canvas-ai.provider';
import { CanvasAiService } from './canvas-ai.service';
import { CanvasExportProcessor } from './canvas-export.processor';
import { CanvasExportQueueService } from './canvas-export-queue.service';
import { CanvasExportsController } from './canvas-exports.controller';
import { CanvasExportsService } from './canvas-exports.service';
import { CANVAS_RENDERER } from './canvas-renderer';
import { CanvasDesignsController } from './canvas-designs.controller';
import { CanvasDesignsService } from './canvas-designs.service';
import { CanvasTemplatesController } from './canvas-templates.controller';
import { CanvasTemplatesService } from './canvas-templates.service';
import { CanvasUploadsController } from './canvas-uploads.controller';
import { CanvasUploadsService } from './canvas-uploads.service';
import { LocalCanvasStorage } from './local-canvas-storage';
import { UnavailableCanvasRenderer } from './unavailable-canvas-renderer';
import { CANVAS_EXPORT_QUEUE } from './canvas.constants';

// Artes do canvas (BR-CANV-*): contrato do documento, API de artes (#864), upload de imagem (#866), modelos (#874), sugestão por IA (#870) e exportação em PNG (#872).
@Module({
  imports: [PlanAccessModule, QueueModule, BullModule.registerQueue({ name: CANVAS_EXPORT_QUEUE })],
  controllers: [
    CanvasAiController,
    CanvasDesignsController,
    CanvasExportsController,
    CanvasTemplatesController,
    CanvasUploadsController,
  ],
  providers: [
    CanvasAiProvider,
    CanvasExportProcessor,
    CanvasExportQueueService,
    CanvasExportsService,
    { provide: CANVAS_RENDERER, useClass: UnavailableCanvasRenderer },
    CanvasAiService,
    CanvasDesignsService,
    CanvasTemplatesService,
    CanvasUploadsService,
    { provide: CANVAS_STORAGE, useClass: LocalCanvasStorage },
  ],
  exports: [CanvasDesignsService, CanvasTemplatesService, CanvasUploadsService],
})
export class CanvasModule {}
