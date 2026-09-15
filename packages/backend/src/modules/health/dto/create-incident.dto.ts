import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { IncidentSeverity } from '../../../../generated/prisma/enums';

export class CreateIncidentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title: string;

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  message: string;

  @IsOptional()
  @IsEnum(IncidentSeverity)
  severity?: IncidentSeverity;
}
