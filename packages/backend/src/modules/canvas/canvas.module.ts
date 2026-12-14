import { Module } from '@nestjs/common';
import { PlanAccessModule } from '../shared/plan-access/plan-access.module';
import { CanvasDesignsController } from './canvas-designs.controller';
import { CanvasDesignsService } from './canvas-designs.service';

// Artes do canvas (BR-CANV-*): contrato do documento (validador/DTOs) e a API de artes (#864).
@Module({
  imports: [PlanAccessModule],
  controllers: [CanvasDesignsController],
  providers: [CanvasDesignsService],
  exports: [CanvasDesignsService],
})
export class CanvasModule {}
