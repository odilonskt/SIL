import { Allow, IsUUID } from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';
import { IsExactlyOneChannelTarget } from './exactly-one-channel-target.decorator';

export class AutoCopyDto {
  // Link de afiliado do próprio usuário (escopado por userId no service): preço, cupom e link vêm do banco,
  // nunca do cliente (#184, regra de negócio no backend).
  @IsUUID()
  affiliateLinkId: string;

  // Exatamente um dos dois (mesma regra e mesmo decorator do preview; ver exactly-one-channel-target.decorator.ts).
  @IsExactlyOneChannelTarget()
  connectionId?: string;

  @Allow() // libera no `whitelist`; a validação é a do decorator acima
  platform?: SocialPlatform;
}
