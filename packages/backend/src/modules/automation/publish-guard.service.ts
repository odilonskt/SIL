import { ConflictException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../shared/prisma/prisma.service';

/** Cliente Prisma (ou transação) que as checagens usam: só leitura de alvos de posts. */
export type PublishGuardDb = Pick<PrismaService, 'salesPostTarget'>;

/**
 * Trava de transação por usuário (solta no commit/rollback): serializa as publicações do mesmo usuário, pelo
 * composer e pelo post manual (#68), para que a checagem de cadência e a criação do post sejam atômicas.
 */
export async function lockUserPublishing(
  tx: Pick<PrismaService, '$executeRaw'>,
  userId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`composer-publish:${userId}`}::text, 0))`;
}

export interface GuardTarget {
  id: string;
  label: string;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
// Teto de leitura por checagem: o usuário tem no máximo 20 alvos por compose e a janela é curta; evita varredura.
const MAX_SLOTS_READ = 1000;

/**
 * Posts que ocupam um canal: SCHEDULED, ASSISTED e SENT (rascunho, cancelado e falho não contam). ASSISTED (#176)
 * ocupa o canal desde o disparo, e não só depois da confirmação, para a janela não abrir e fechar no meio.
 */
const OCCUPYING_STATUSES = ['SCHEDULED', 'ASSISTED', 'SENT'] as const;

/**
 * Proteções de saída do composer (#208) que não são cota: dedupe (mesmo produto, mesmo canal, janela) e cadência
 * (intervalo mínimo por canal). Só leem; quem chama roda sob a trava por usuário para que a checagem e a criação
 * do post sejam atômicas. O horário de referência de um post é `scheduledAt ?? createdAt`.
 */
@Injectable()
export class PublishGuardService {
  constructor(private readonly config: ConfigService) {}

  get dedupeWindowHours(): number {
    return this.config.get<number>('COMPOSER_DEDUPE_WINDOW_HOURS', 24);
  }

  get minIntervalMinutes(): number {
    return this.config.get<number>('COMPOSER_MIN_CHANNEL_INTERVAL_MINUTES', 15);
  }

  /**
   * 409 `DUPLICATE_POST` quando o mesmo link de afiliado (= mesmo produto do usuário) já saiu, ou está agendado,
   * em algum dos canais dentro da janela. `confirmDuplicate` (decidido por quem chama) pula esta checagem.
   */
  async assertNoDuplicate(
    db: PublishGuardDb,
    params: { userId: string; affiliateLinkId: string; targets: GuardTarget[]; now?: Date },
  ): Promise<void> {
    const now = params.now ?? new Date();
    const since = new Date(now.getTime() - this.dedupeWindowHours * HOUR_MS);

    const rows = await db.salesPostTarget.findMany({
      where: {
        connectionId: { in: params.targets.map((target) => target.id) },
        status: { in: [...OCCUPYING_STATUSES] },
        salesPost: {
          userId: params.userId,
          affiliateLinkId: params.affiliateLinkId,
          OR: [{ scheduledAt: { gte: since } }, { scheduledAt: null, createdAt: { gte: since } }],
        },
      },
      select: { connectionId: true, salesPost: { select: { scheduledAt: true, createdAt: true } } },
      take: MAX_SLOTS_READ,
    });
    if (rows.length === 0) {
      return;
    }

    const labels = new Map(params.targets.map((target) => [target.id, target.label]));
    const latest = new Map<string, Date>();
    for (const row of rows) {
      const at = row.salesPost.scheduledAt ?? row.salesPost.createdAt;
      const current = latest.get(row.connectionId);
      if (!current || at > current) {
        latest.set(row.connectionId, at);
      }
    }
    const duplicates = [...latest].map(([connectionId, at]) => ({
      connectionId,
      label: labels.get(connectionId) ?? '',
      lastAt: at.toISOString(),
    }));

    throw new ConflictException({
      statusCode: HttpStatus.CONFLICT,
      error: 'Conflict',
      code: 'DUPLICATE_POST',
      message:
        'Este produto já foi publicado ou agendado nesse canal na janela de dedupe. ' +
        'Reenvie com confirmDuplicate: true para publicar mesmo assim.',
      windowHours: this.dedupeWindowHours,
      duplicates,
    });
  }

  /**
   * 429 `CADENCE_TOO_SOON` quando algum canal já tem publicação a menos do intervalo mínimo de `when` (antes ou
   * depois). Nunca reprograma: devolve `nextAvailableAt`, a próxima janela livre para TODOS os canais pedidos.
   */
  async assertCadence(
    db: PublishGuardDb,
    params: { userId: string; targets: GuardTarget[]; when: Date },
  ): Promise<void> {
    const interval = this.minIntervalMinutes * MINUTE_MS;
    const from = new Date(params.when.getTime() - interval);

    const rows = await db.salesPostTarget.findMany({
      where: {
        connectionId: { in: params.targets.map((target) => target.id) },
        status: { in: [...OCCUPYING_STATUSES] },
        salesPost: {
          userId: params.userId,
          OR: [{ scheduledAt: { gt: from } }, { scheduledAt: null, createdAt: { gt: from } }],
        },
      },
      select: { connectionId: true, salesPost: { select: { scheduledAt: true, createdAt: true } } },
      take: MAX_SLOTS_READ,
    });

    const slotsByConnection = new Map<string, number[]>();
    for (const row of rows) {
      const at = (row.salesPost.scheduledAt ?? row.salesPost.createdAt).getTime();
      slotsByConnection.set(row.connectionId, [
        ...(slotsByConnection.get(row.connectionId) ?? []),
        at,
      ]);
    }

    const blocked: string[] = [];
    let nextAvailable = params.when.getTime();
    for (const [connectionId, slots] of slotsByConnection) {
      let candidate = params.when.getTime();
      for (const slot of [...slots].sort((a, b) => a - b)) {
        if (Math.abs(slot - candidate) < interval) {
          candidate = slot + interval;
        }
      }
      if (candidate > params.when.getTime()) {
        blocked.push(connectionId);
        nextAvailable = Math.max(nextAvailable, candidate);
      }
    }
    if (blocked.length === 0) {
      return;
    }

    throw new HttpException(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        error: 'Too Many Requests',
        code: 'CADENCE_TOO_SOON',
        message:
          `Há outra publicação a menos de ${this.minIntervalMinutes} minutos neste canal. ` +
          'Escolha um horário a partir de nextAvailableAt.',
        minIntervalMinutes: this.minIntervalMinutes,
        nextAvailableAt: new Date(nextAvailable).toISOString(),
        connectionIds: blocked,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
