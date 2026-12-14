import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes, randomUUID } from 'crypto';
import { Readable } from 'stream';
import { Prisma } from '../../../generated/prisma/client';
import { detectImageType, extensionForImageType } from '../auth/utils/image-signature.util';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CANVAS_STORAGE, CanvasStorage } from './canvas-storage';
import {
  CANVAS_MAX_UPLOADS_PER_USER,
  CANVAS_UPLOAD_IN_USE_CODE,
  CANVAS_UPLOAD_LIMIT_CODE,
  CANVAS_UPLOAD_LINK_INVALID_MESSAGE,
  CANVAS_UPLOAD_MAX_DIMENSION,
  CANVAS_UPLOAD_NOT_FOUND_MESSAGE,
  CANVAS_UPLOAD_URL_TTL_SECONDS,
} from './canvas.constants';
import { CanvasUploadResponse, CanvasUploadUrlResponse } from './dto/canvas-upload.dto';
import { lockCanvasUserData } from './utils/canvas-lock.util';
import { readImageDimensions } from './utils/image-dimensions.util';
import { signUpload, verifyUploadLink } from './utils/signed-url.util';

export interface CanvasUploadFile {
  stream: Readable;
  mimeType: string;
  sizeBytes: number;
  extension: string;
  remainingSeconds: number;
}

type Db = PrismaService | Prisma.TransactionClient;

/** Imagens enviadas para o canvas (BR-CANV-004, BR-CANV-010). Escopo sempre por userId. */
@Injectable()
export class CanvasUploadsService {
  private readonly logger = new Logger(CanvasUploadsService.name);
  private readonly secret: string;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CANVAS_STORAGE) private readonly storage: CanvasStorage,
    config: ConfigService,
  ) {
    // Fora de produção sem segredo: aleatório por processo (URLs morrem no restart; nunca um default fixo).
    this.secret = config.get<string>('CANVAS_UPLOAD_URL_SECRET') ?? randomBytes(32).toString('hex');
    this.apiBase = (config.get<string>('API_BASE_URL') ?? '').replace(/\/+$/, '');
  }

  private readonly apiBase: string;

  async create(userId: string, file: Buffer): Promise<CanvasUploadResponse> {
    const mimeType = detectImageType(file);
    if (!mimeType) {
      throw new BadRequestException('Formato de imagem inválido: envie um JPEG, PNG ou WEBP');
    }
    const dims = readImageDimensions(file);
    if (
      !dims ||
      dims.width < 1 ||
      dims.height < 1 ||
      dims.width > CANVAS_UPLOAD_MAX_DIMENSION ||
      dims.height > CANVAS_UPLOAD_MAX_DIMENSION
    ) {
      throw new BadRequestException(
        `A imagem deve ter no máximo ${CANVAS_UPLOAD_MAX_DIMENSION}x${CANVAS_UPLOAD_MAX_DIMENSION} pixels`,
      );
    }
    const id = randomUUID();
    const storageKey = `${id}${extensionForImageType(mimeType)}`;
    try {
      await this.storage.put(storageKey, file);
    } catch (err) {
      // EEXIST: o arquivo não é nosso, não apagar.
      if ((err as NodeJS.ErrnoException)?.code !== 'EEXIST') {
        await this.storage.delete(storageKey).catch(() => undefined);
      }
      throw err;
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        // Trava por usuário: dois envios simultâneos com uma vaga só não passam os dois.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`canvas-upload:${userId}`}::text, 0))`;
        const count = await tx.canvasUpload.count({ where: { userId } });
        if (count >= CANVAS_MAX_UPLOADS_PER_USER) {
          throw new ForbiddenException({
            code: CANVAS_UPLOAD_LIMIT_CODE,
            message: 'Você atingiu o limite de imagens enviadas. Apague alguma para enviar outra.',
          });
        }
        await tx.canvasUpload.create({
          data: {
            id,
            userId,
            storageKey,
            mimeType,
            sizeBytes: file.length,
            width: dims.width,
            height: dims.height,
            rightsConfirmedAt: new Date(),
          },
        });
      });
    } catch (err) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw err;
    }
    return {
      id,
      mimeType,
      width: dims.width,
      height: dims.height,
      sizeBytes: file.length,
      ...this.buildUrl(id),
    };
  }

  async getUrl(userId: string, id: string): Promise<CanvasUploadUrlResponse> {
    const found = await this.prisma.canvasUpload.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!found) throw notFound();
    return this.buildUrl(id);
  }

  /** Rota pública: qualquer falha vira o mesmo 403, e a assinatura é checada antes de banco/disco. */
  async openFile(id: string, expires: unknown, signature: unknown): Promise<CanvasUploadFile> {
    const remaining = verifyUploadLink(this.secret, id, expires, signature);
    if (remaining === null) throw invalidLink();
    const upload = await this.prisma.canvasUpload.findUnique({
      where: { id },
      select: { storageKey: true, mimeType: true, sizeBytes: true },
    });
    if (!upload) throw invalidLink();
    let stream: Readable;
    try {
      stream = await this.storage.stream(upload.storageKey);
    } catch {
      throw invalidLink();
    }
    return {
      stream,
      mimeType: upload.mimeType,
      sizeBytes: upload.sizeBytes,
      extension: upload.storageKey.slice(upload.storageKey.lastIndexOf('.') + 1),
      remainingSeconds: remaining,
    };
  }

  async remove(userId: string, id: string): Promise<void> {
    // Conferir "em uso" e apagar a linha na mesma transação, com a trava do usuário: uma arte que está sendo
    // salva com esta imagem (create, duplicate, update) toma a mesma trava e confere a posse antes ou depois, nunca no meio.
    const storageKey = await this.prisma.$transaction(async (tx) => {
      await lockCanvasUserData(tx, userId);
      const upload = await tx.canvasUpload.findFirst({
        where: { id, userId },
        select: { storageKey: true },
      });
      if (!upload) throw notFound();
      const used = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "CanvasDesign"
        WHERE "userId" = ${userId}
          AND "document"->'layers' @> ${JSON.stringify([{ uploadId: id }])}::jsonb
        LIMIT 1`;
      if (used.length > 0) {
        throw new ConflictException({
          code: CANVAS_UPLOAD_IN_USE_CODE,
          message: 'Esta imagem está em uso em uma arte ou modelo. Remova-a de lá antes de apagar.',
        });
      }
      await tx.canvasUpload.deleteMany({ where: { id, userId } });
      return upload.storageKey;
    });
    try {
      await this.storage.delete(storageKey);
    } catch {
      this.logger.warn('Falha ao apagar arquivo de upload do canvas (órfão fica no armazenamento)');
    }
  }

  /** Todos os ids têm de ser de uploads do usuário; senão 404 (não revela se existem). */
  async assertOwnedUploadIds(userId: string, ids: string[], db: Db = this.prisma): Promise<void> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return;
    const count = await db.canvasUpload.count({ where: { userId, id: { in: unique } } });
    if (count !== unique.length) throw notFound();
  }

  private buildUrl(id: string): CanvasUploadUrlResponse {
    const expires = Math.floor(Date.now() / 1000) + CANVAS_UPLOAD_URL_TTL_SECONDS;
    const signature = signUpload(this.secret, id, expires);
    return {
      url: `${this.apiBase}/api/v1/canvas/uploads/${id}/file?expires=${expires}&signature=${signature}`,
      expiresAt: new Date(expires * 1000).toISOString(),
    };
  }
}

function notFound(): NotFoundException {
  return new NotFoundException(CANVAS_UPLOAD_NOT_FOUND_MESSAGE);
}

function invalidLink(): ForbiddenException {
  return new ForbiddenException(CANVAS_UPLOAD_LINK_INVALID_MESSAGE);
}
