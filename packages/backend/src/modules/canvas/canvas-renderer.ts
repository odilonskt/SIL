export const CANVAS_RENDERER = Symbol('CANVAS_RENDERER');

export interface CanvasRenderInput {
  /** Documento já validado (`parseCanvasDocument`) em objeto simples. */
  document: { width: number; height: number; layers: Array<Record<string, unknown>> };
  /** Bytes das imagens do próprio usuário, por `uploadId`. É a única fonte de imagem: o renderizador nunca busca URL. */
  images: ReadonlyMap<string, Buffer>;
  /** Cor de fundo (#RRGGBB); ausente = branco. */
  background?: string;
}

/**
 * Porta do desenho do PNG. O serviço e a fila não sabem como se desenha: trocar a biblioteca (ou testar com um
 * renderizador falso) não mexe neles. A implementação real usa só fontes locais com licença OFL (BR-CANV-013).
 */
export interface CanvasRenderer {
  render(input: CanvasRenderInput): Promise<Buffer>;
}

/** Falha previsível do desenho, com código fixo para gravar em `errorCode`: não é repetida pela fila. */
export class CanvasRenderError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'CanvasRenderError';
  }
}
