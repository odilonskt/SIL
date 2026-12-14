import { Injectable } from '@nestjs/common';
import { CANVAS_EXPORT_ERROR_CODES } from './canvas.constants';
import { CanvasRenderer, CanvasRenderError } from './canvas-renderer';

/**
 * Renderizador provisório: enquanto a biblioteca de desenho não entra (a instalação é uma decisão do dono, ver o PR),
 * todo pedido termina em FAILED com `CANVAS_RENDERER_UNAVAILABLE`, de forma honesta e sem nunca devolver um PNG falso.
 * Trocar por uma implementação real é trocar o provider `CANVAS_RENDERER` no módulo.
 */
@Injectable()
export class UnavailableCanvasRenderer implements CanvasRenderer {
  render(): Promise<Buffer> {
    return Promise.reject(new CanvasRenderError(CANVAS_EXPORT_ERROR_CODES.rendererUnavailable));
  }
}
