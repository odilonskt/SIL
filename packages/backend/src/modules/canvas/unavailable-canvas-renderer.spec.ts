import { CanvasRenderError } from './canvas-renderer';
import { UnavailableCanvasRenderer } from './unavailable-canvas-renderer';

describe('UnavailableCanvasRenderer', () => {
  it('nunca devolve um PNG: falha com o código fixo CANVAS_RENDERER_UNAVAILABLE', async () => {
    const error = await new UnavailableCanvasRenderer().render().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CanvasRenderError);
    expect((error as CanvasRenderError).code).toBe('CANVAS_RENDERER_UNAVAILABLE');
  });
});
