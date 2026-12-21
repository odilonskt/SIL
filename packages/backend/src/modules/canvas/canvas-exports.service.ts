import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { instanceToPlain } from 'class-transformer';
import { randomBytes } from 'crypto';
import { Readable } from 'stream';
import { CanvasExportStatus } from '../../../generated/prisma/client';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';
import { collectUploadIds, parseCanvasDocument } from './canvas-document.validator';
import { CanvasExportQueueService } from './canvas-export-queue.service';
import { CANVAS_RENDERER, CanvasRenderer, CanvasRenderError } from './canvas-renderer';
import { CANVAS_STORAGE, CanvasStorage } from './canvas-storage';
import {
  CANVAS_DESIGN_NOT_FOUND_MESSAGE,
  CANVAS_EXPORT_BUSY_CODE,
  CANVAS_EXPORT_ERROR_CODES as ERR,
  CANVAS_EXPORT_MAX_BYTES,
  CANVAS_EXPORT_MAX_PENDING_PER_USER,
  CANVAS_EXPORT_NOT_FOUND_MESSAGE,
  CANVAS_EXPORT_PENDING_MAX_AGE_SECONDS,
  CANVAS_EXPORT_ROW_RETENTION_MS,
  CANVAS_EXPORT_SWEEP_BATCH,
  CANVAS_EXPORT_TTL_SECONDS,
  CANVAS_UPLOAD_LINK_INVALID_MESSAGE,
} from './canvas.constants';
import {
  CanvasExportApiStatus,
  CanvasExportCreated,
  CanvasExportResponse,
} from './dto/canvas-export.dto';
import { lockCanvasUserData } from './utils/canvas-lock.util';
import { signExport, verifyExportLink } from './utils/canvas-export-link.util';

export interface CanvasExportFile {
  stream: Readable;
  sizeBytes: number;
  remainingSeconds: number;
}

const PENDING: CanvasExportStatus[] = ['QUEUED', 'PROCESSING'];
const API_STATUS: Record<CanvasExportStatus, CanvasExportApiStatus> = {
  QUEUED: 'queued',
  PROCESSING: 'processing',
  DONE: 'done',
  FAILED: 'failed',
  EXPIRED: 'expired',
};

/** Exportação de artes em PNG (BR-CANV-013). Escopo sempre por userId; o desenho em si vive atrás de `CanvasRenderer`. */
@Injectable()
export class CanvasExportsService {
  private readonly logger = new Logger(CanvasExportsService.name);
  private readonly secret: string;
  private readonly apiBase: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: CanvasExportQueueService,
    @Inject(CANVAS_STORAGE) private readonly storage: CanvasStorage,
    @Inject(CANVAS_RENDERER) private readonly renderer: CanvasRenderer,
    config: ConfigService,
  ) {
    // Mesma regra do upload: fora de produção sem segredo, aleatório por processo (nunca um default fixo).
    this.secret = config.get<string>('CANVAS_UPLOAD_URL_SECRET') ?? randomBytes(32).toString('hex');
    this.apiBase = (config.get<string>('API_BASE_URL') ?? '').replace(/\/+$/, '');
  }

  /** Pedido já em andamento para a mesma arte devolve o mesmo (`created: false`, 200); senão cria e enfileira (202). */
  async create(
    userId: string,
    designId: string,
  ): Promise<CanvasExportCreated & { created: boolean }> {
    const design = await this.prisma.canvasDesign.findFirst({
      where: { id: designId, userId, isTemplate: false },
      select: { id: true },
    });
    if (!design) throw new NotFoundException(CANVAS_DESIGN_NOT_FOUND_MESSAGE);

    const freshSince = new Date(Date.now() - CANVAS_EXPORT_PENDING_MAX_AGE_SECONDS * 1000);
    const result = await this.prisma.$transaction(async (tx) => {
      await lockCanvasUserData(tx, userId);
      const existing = await tx.canvasExport.findFirst({
        where: { userId, designId, status: { in: PENDING }, createdAt: { gte: freshSince } },
        select: { id: true, status: true },
      });
      if (existing) return { id: existing.id, status: existing.status, created: false };

      const pending = await tx.canvasExport.count({
        where: { userId, status: { in: PENDING }, createdAt: { gte: freshSince } },
      });
      if (pending >= CANVAS_EXPORT_MAX_PENDING_PER_USER) {
        throw new HttpException(
          {
            code: CANVAS_EXPORT_BUSY_CODE,
            message: 'Você já tem exportações em andamento. Aguarde terminarem para pedir outra.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      // A arte pode ter sido apagada entre a checagem acima e este insert: a FK falha (P2003) e vira 404, não 500.
      const row = await tx.canvasExport
        .create({ data: { userId, designId }, select: { id: true, status: true } })
        .catch((err: unknown) => {
          if ((err as { code?: string })?.code === 'P2003') {
            throw new NotFoundException(CANVAS_DESIGN_NOT_FOUND_MESSAGE);
          }
          throw err;
        });
      return { id: row.id, status: row.status, created: true };
    });

    if (result.created) {
      try {
        await this.queue.enqueue(result.id);
      } catch {
        // Sem fila o pedido nunca andaria: marca como falho em vez de deixar QUEUED para sempre.
        await this.fail(result.id, ERR.enqueueFailed);
        throw new ServiceUnavailableException('Exportação indisponível no momento');
      }
    }
    return {
      id: result.id,
      status: API_STATUS[result.status] as 'queued' | 'processing',
      created: result.created,
    };
  }

  async get(userId: string, id: string): Promise<CanvasExportResponse> {
    const row = await this.prisma.canvasExport.findFirst({
      where: { id, userId },
      select: {
        id: true,
        status: true,
        errorCode: true,
        expiresAt: true,
        createdAt: true,
        storageKey: true,
      },
    });
    if (!row) throw new NotFoundException(CANVAS_EXPORT_NOT_FOUND_MESSAGE);

    const now = Date.now();
    if (PENDING.includes(row.status)) {
      // Travado (worker caiu antes de terminar): vira falha em vez de "processando" eterno.
      if (now - row.createdAt.getTime() > CANVAS_EXPORT_PENDING_MAX_AGE_SECONDS * 1000) {
        if (await this.markFailed(row.id, ERR.timeout)) {
          return { id: row.id, status: 'failed', errorCode: ERR.timeout };
        }
        // O worker terminou entre a leitura e a falha (DONE ou FAILED gravado): responde o estado real.
        return this.get(userId, id);
      }
      return { id: row.id, status: API_STATUS[row.status] };
    }
    if (row.status === 'FAILED') {
      return { id: row.id, status: 'failed', errorCode: row.errorCode ?? ERR.renderFailed };
    }
    if (row.status === 'EXPIRED' || !row.expiresAt || row.expiresAt.getTime() <= now) {
      await this.expire(row.id, row.storageKey);
      return { id: row.id, status: 'expired' };
    }
    const expires = Math.floor(row.expiresAt.getTime() / 1000);
    return {
      id: row.id,
      status: 'done',
      url: `${this.apiBase}/api/v1/canvas/exports/${row.id}/file?expires=${expires}&signature=${signExport(this.secret, row.id, expires)}`,
      expiresAt: row.expiresAt.toISOString(),
    };
  }

  /** Rota pública: qualquer falha vira o mesmo 403, e a assinatura é checada antes de banco e disco. */
  async openFile(id: string, expires: unknown, signature: unknown): Promise<CanvasExportFile> {
    const remaining = verifyExportLink(this.secret, id, expires, signature);
    if (remaining === null) throw invalidLink();
    const row = await this.prisma.canvasExport.findFirst({
      where: { id, status: 'DONE', expiresAt: { gt: new Date() } },
      select: { storageKey: true, sizeBytes: true },
    });
    if (!row?.storageKey || row.sizeBytes === null) throw invalidLink();
    try {
      return {
        stream: await this.storage.stream(row.storageKey),
        sizeBytes: row.sizeBytes,
        remainingSeconds: remaining,
      };
    } catch {
      throw invalidLink();
    }
  }

  /**
   * Chamado pelo processador da fila. Idempotente: pedido que não está mais QUEUED/PROCESSING (já feito, falho ou
   * apagado) é ignorado. Falha previsível (arte sumiu, imagem sumiu, PNG grande demais, renderizador indisponível)
   * grava FAILED com código fixo e NÃO lança (repetir não adianta); erro inesperado (disco, banco) lança para a fila repetir.
   */
  async process(exportId: string): Promise<void> {
    const claimed = await this.prisma.canvasExport.updateMany({
      where: { id: exportId, status: { in: PENDING } },
      data: { status: 'PROCESSING' },
    });
    if (claimed.count === 0) return;
    const row = await this.prisma.canvasExport.findUnique({
      where: { id: exportId },
      select: { userId: true, designId: true },
    });
    if (!row) return;

    // Tudo escopado pelo dono do pedido: a arte e as imagens têm de ser dele (BR-CANV-009).
    const design = await this.prisma.canvasDesign.findFirst({
      where: { id: row.designId, userId: row.userId, isTemplate: false },
      select: { document: true },
    });
    if (!design) return this.fail(exportId, ERR.designGone);

    let document: Record<string, unknown>;
    try {
      document = instanceToPlain(await parseCanvasDocument(design.document)) as Record<
        string,
        unknown
      >;
    } catch {
      return this.fail(exportId, ERR.documentInvalid);
    }

    const images = await this.loadImages(row.userId, collectUploadIds(document));
    if (!images) return this.fail(exportId, ERR.imageMissing);

    let png: Buffer;
    try {
      png = await this.renderer.render({
        document: document as never,
        images,
      });
    } catch (err) {
      if (err instanceof CanvasRenderError) return this.fail(exportId, err.code);
      this.logger.error(
        `Falha ao desenhar a exportação (erro=${err instanceof Error ? err.name : typeof err})`,
      );
      throw err;
    }
    if (png.length === 0 || png.length > CANVAS_EXPORT_MAX_BYTES) {
      return this.fail(exportId, ERR.tooLarge);
    }

    const storageKey = exportFileKey(exportId);
    // Repetição depois de uma falha no meio pode já ter o arquivo: apaga antes (put não sobrescreve).
    await this.storage.delete(storageKey);
    await this.storage.put(storageKey, png);
    const done = await this.prisma.canvasExport.updateMany({
      where: { id: exportId, status: 'PROCESSING' },
      data: {
        status: 'DONE',
        storageKey,
        sizeBytes: png.length,
        errorCode: null,
        expiresAt: new Date(Date.now() + CANVAS_EXPORT_TTL_SECONDS * 1000),
      },
    });
    // Pedido apagado (arte excluída) no meio do desenho: não deixa o arquivo órfão.
    if (done.count === 0) await this.storage.delete(storageKey);
  }

  /**
   * Varredura agendada: apaga o PNG e marca EXPIRED nos pedidos vencidos que ninguém consultou (sem isto o arquivo
   * ficaria para sempre) e remove do banco pedidos terminados há mais de 24 h. Idempotente e em lotes.
   */
  async sweep(): Promise<{ expired: number; removed: number }> {
    // DONE vencido e também EXPIRED que ainda guarda a chave: a exclusão do arquivo falhou antes e é repetida aqui (#1054).
    const due = await this.prisma.canvasExport.findMany({
      where: {
        OR: [
          { status: 'DONE', expiresAt: { lt: new Date() } },
          { status: 'EXPIRED', storageKey: { not: null } },
        ],
      },
      select: { id: true, storageKey: true },
      take: CANVAS_EXPORT_SWEEP_BATCH,
    });
    for (const row of due) await this.expire(row.id, row.storageKey);
    const before = new Date(Date.now() - CANVAS_EXPORT_ROW_RETENTION_MS);
    // Linha EXPIRED com chave fica até o arquivo sair: sem ela, ninguém mais saberia o que apagar.
    const removed = await this.prisma.canvasExport.deleteMany({
      where: {
        updatedAt: { lt: before },
        OR: [{ status: 'FAILED' }, { status: 'EXPIRED', storageKey: null }],
      },
    });
    return { expired: due.length, removed: removed.count };
  }

  /**
   * Apaga, na transação de quem apaga a arte, os pedidos dela e devolve as chaves dos PNG já gravados. O DELETE ...
   * RETURNING trava a linha: se o worker já marcou DONE, a chave volta aqui; se marcar depois, o UPDATE dele não
   * acha mais a linha e ele mesmo apaga o arquivo (ver `process`). Sem isto, apagar a arte no instante em que a
   * exportação termina deixava o PNG órfão. Só do dono.
   */
  async deleteForDesign(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    userId: string,
    designId: string,
  ): Promise<string[]> {
    const rows = await tx.$queryRaw<Array<{ storageKey: string | null }>>`
      DELETE FROM "CanvasExport"
      WHERE "designId" = ${designId} AND "userId" = ${userId}
      RETURNING "storageKey"`;
    return rows.flatMap((r) => (r.storageKey ? [r.storageKey] : []));
  }

  /** Apaga arquivos por chave; falha de um não impede os outros nem desfaz a exclusão da arte. */
  async deleteFiles(keys: string[]): Promise<void> {
    for (const key of keys) {
      try {
        await this.storage.delete(key);
      } catch {
        this.logger.warn(
          'Falha ao apagar PNG de exportação do canvas (órfão fica no armazenamento)',
        );
      }
    }
  }

  /** Falha definitiva (só sai de QUEUED/PROCESSING): usada pelo serviço e pelo processador na última tentativa. */
  async fail(exportId: string, errorCode: string): Promise<void> {
    await this.markFailed(exportId, errorCode);
  }

  /**
   * Marca como falha só se ainda estiver pendente. Devolve se a transição aconteceu. Na transição apaga o PNG do
   * pedido, se houver: o `put` pode ter concluído e o UPDATE para DONE falhado (#1054). A chave é sempre a mesma.
   */
  private async markFailed(exportId: string, errorCode: string): Promise<boolean> {
    const { count } = await this.prisma.canvasExport.updateMany({
      where: { id: exportId, status: { in: PENDING } },
      data: { status: 'FAILED', errorCode },
    });
    if (count === 0) return false;
    try {
      await this.storage.delete(exportFileKey(exportId));
    } catch {
      this.logger.warn('Falha ao apagar o PNG de uma exportação do canvas que falhou');
    }
    return true;
  }

  /**
   * Marca EXPIRED e apaga o PNG. A chave só sai da linha depois que o arquivo saiu: se a exclusão falhar, a próxima
   * varredura tenta de novo (#1054).
   */
  private async expire(id: string, storageKey: string | null): Promise<void> {
    await this.prisma.canvasExport.updateMany({
      where: { id, status: { in: ['DONE', 'EXPIRED'] } },
      data: { status: 'EXPIRED' },
    });
    if (!storageKey) return;
    try {
      await this.storage.delete(storageKey);
    } catch {
      this.logger.warn('Falha ao apagar PNG expirado do canvas; a varredura tenta de novo');
      return;
    }
    await this.prisma.canvasExport.updateMany({
      where: { id, status: 'EXPIRED', storageKey },
      data: { storageKey: null, sizeBytes: null },
    });
  }

  /** Devolve null se alguma imagem não é do usuário ou sumiu do armazenamento. */
  private async loadImages(
    userId: string,
    uploadIds: string[],
  ): Promise<Map<string, Buffer> | null> {
    const ids = [...new Set(uploadIds)];
    const images = new Map<string, Buffer>();
    if (ids.length === 0) return images;
    const uploads = await this.prisma.canvasUpload.findMany({
      where: { userId, id: { in: ids } },
      select: { id: true, storageKey: true },
    });
    if (uploads.length !== ids.length) return null;
    for (const upload of uploads) {
      try {
        images.set(upload.id, await readAll(await this.storage.stream(upload.storageKey)));
      } catch {
        return null;
      }
    }
    return images;
  }
}

/** Chave do PNG de um pedido: sempre a mesma, então dá para apagar mesmo sem ela gravada na linha. */
function exportFileKey(exportId: string): string {
  return `${exportId}.png`;
}

async function readAll(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream)
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function invalidLink(): ForbiddenException {
  return new ForbiddenException(CANVAS_UPLOAD_LINK_INVALID_MESSAGE);
}
