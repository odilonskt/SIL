import {
  isUUID,
  Validate,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { SocialPlatform } from '../../../../generated/prisma/client';

/**
 * "Exatamente um de connectionId/platform" (design.md D4) — QA #351: a
 * primeira versão tinha esse `@Validate(...)` na MESMA propriedade que
 * também levava `@IsOptional()`. `class-validator` pula TODOS os
 * validadores de uma propriedade (não só o `@IsOptional()` em si) quando o
 * valor dela é `undefined`/`null` — então "nenhum dos dois setado" nunca
 * era rejeitado, só "os dois setados". `connectionId` e `platform` ficaram
 * sem NENHUM `@IsOptional()`/`@ValidateIf()` de propósito: este único
 * validador cobre presença (exatamente um) E formato (UUID/enum) dos dois
 * campos, pra nunca ser pulado só porque um deles está ausente.
 */
interface ChannelTargetShape {
  connectionId?: unknown;
  platform?: unknown;
}

function isValidSocialPlatform(value: unknown): value is SocialPlatform {
  return typeof value === 'string' && (Object.values(SocialPlatform) as string[]).includes(value);
}

@ValidatorConstraint({ name: 'ExactlyOneChannelTarget', async: false })
class ExactlyOneChannelTargetConstraint implements ValidatorConstraintInterface {
  validate(_: unknown, args: ValidationArguments): boolean {
    const { connectionId, platform } = args.object as ChannelTargetShape;
    const hasConnection = connectionId !== undefined && connectionId !== null;
    const hasPlatform = platform !== undefined && platform !== null;

    if (hasConnection === hasPlatform) {
      // os dois setados, ou nenhum — ambos inválidos.
      return false;
    }
    if (hasConnection) {
      return typeof connectionId === 'string' && isUUID(connectionId);
    }
    return isValidSocialPlatform(platform);
  }

  defaultMessage(): string {
    return 'Informe connectionId (UUID) OU platform (valor válido de SocialPlatform) — nunca os dois, nunca nenhum';
  }
}

/**
 * Aplicar em QUALQUER UMA das duas propriedades (nunca nas duas, e nunca
 * junto com `@IsOptional()`/`@ValidateIf()` na mesma propriedade — isso
 * reabriria o bug do #351).
 */
export function IsExactlyOneChannelTarget() {
  return Validate(ExactlyOneChannelTargetConstraint);
}
