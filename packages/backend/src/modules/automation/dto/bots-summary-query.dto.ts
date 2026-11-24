import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Filtro de `GET /automation/bots/summary`: janela em dias (1 a 90, padrão 30). Fora disso vira 400. */
export class BotsSummaryQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number;
}
