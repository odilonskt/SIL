import { Allow, IsOptional, IsUUID } from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';
import { IsExactlyOneChannelTarget } from './exactly-one-channel-target.decorator';

export class PreviewContentTemplateDto {
  @IsUUID()
  templateId: string;

  // Produto real do usuário (scoped por userId no service). Sem isso, usa
  // um produto de exemplo fixo — nunca aceita preço/desconto/link vindos do
  // cliente (#184, regra de negócio no backend).
  @IsOptional()
  @IsUUID()
  affiliateLinkId?: string;

  // Pra resolver a ChannelSignature mais específica (conexão > plataforma)
  // e o limite de caracteres do canal (design.md D3/D4). Exatamente um dos
  // dois (nunca @IsOptional()/@ValidateIf() aqui — ver #351, QA regression,
  // em exactly-one-channel-target.decorator.ts): o decorator único cobre
  // presença E formato dos dois campos.
  @IsExactlyOneChannelTarget()
  connectionId?: string;

  // Só para o `whitelist` do ValidationPipe aceitar o campo; quem valida é o decorator acima.
  @Allow()
  platform?: SocialPlatform;
}
