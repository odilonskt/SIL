import { Equals } from 'class-validator';

export class CreateCanvasUploadDto {
  // Multipart manda texto: só o literal "true" vale ("TRUE", "1" e ausente são recusados).
  @Equals('true', { message: 'Confirme que você tem os direitos de uso da imagem' })
  rightsConfirmed!: string;
}

export class CanvasUploadUrlResponse {
  url!: string;
  expiresAt!: string;
}

export class CanvasUploadResponse extends CanvasUploadUrlResponse {
  id!: string;
  mimeType!: string;
  width!: number;
  height!: number;
  sizeBytes!: number;
}
