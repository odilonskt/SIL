import { IsEnum, IsOptional } from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';

export class ListSocialConnectionsQueryDto {
  /** Filtro no servidor: a tela de cada canal pede só os seus bots. */
  @IsOptional()
  @IsEnum(SocialPlatform)
  platform?: SocialPlatform;
}
