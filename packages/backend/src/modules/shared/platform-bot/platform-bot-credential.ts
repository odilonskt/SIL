import { BadRequestException } from '@nestjs/common';

/**
 * Marca que a credencial é do bot da plataforma (BR-CHAN-019): o publisher troca o token do ambiente pelo chat da
 * credencial. Por isso SÓ o servidor a escreve (`connectViaPlatformBot`, depois de provar que o usuário administra o
 * chat). Credencial vinda do usuário com esta chave é recusada em todo ponto de escrita: do contrário qualquer usuário
 * com bot próprio apontaria o token da plataforma para um chat qualquer.
 */
export const PLATFORM_BOT_MARKER = 'viaPlatformBot';

/** `true` se o JSON (objeto) traz a marca do bot da plataforma, com qualquer valor. */
export function hasPlatformBotMarker(credential: unknown): boolean {
  let parsed: unknown = credential;
  if (typeof credential === 'string') {
    try {
      parsed = JSON.parse(credential);
    } catch {
      return false;
    }
  }
  return (
    parsed !== null &&
    typeof parsed === 'object' &&
    Object.prototype.hasOwnProperty.call(parsed, PLATFORM_BOT_MARKER)
  );
}

/** Recusa (400) credencial enviada pelo usuário que tente se passar por conexão do bot da plataforma. */
export function assertNoPlatformBotMarker(credential: unknown): void {
  if (hasPlatformBotMarker(credential)) {
    throw new BadRequestException('Credencial inválida');
  }
}
