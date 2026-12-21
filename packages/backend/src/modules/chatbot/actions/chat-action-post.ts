import { createHash } from 'node:crypto';
import type { SocialPlatform } from '../../../../generated/prisma/client';
import { brazilClock, isQuietHour, type ZapiSendPolicy } from '../../zapi/domain/send-policy';
import {
  CHAT_ACTION_UNDO_LEAD_MS,
  CHAT_POST_PREVIEW_MAX_CHARS,
  type ChatActionSummary,
} from '../contract';
import { cleanExternalText } from '../tools/tool-text';

/** O que a ação precisa do post: lido sempre com `where: { id, userId }`. */
export const ACTION_POST_SELECT = {
  id: true,
  message: true,
  imageUrl: true,
  status: true,
  scheduledAt: true,
  // Identidade de quem agendou (`chat-action:<id>`): a retomada só reconhece o agendamento da própria ação.
  idempotencyKey: true,
  targets: {
    select: {
      connectionId: true,
      platform: true,
      message: true,
      connection: { select: { platform: true, label: true } },
    },
  },
} as const;

export interface ActionPost {
  id: string;
  message: string;
  imageUrl: string | null;
  status: string;
  scheduledAt: Date | null;
  idempotencyKey?: string | null;
  targets: {
    connectionId: string | null;
    message: string | null;
    platform: SocialPlatform | null;
    connection: { platform: SocialPlatform; label: string } | null;
  }[];
}

const BRT_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "12/12/2026 14:30" em horário de Brasília (o servidor formata; o cliente só exibe). */
export function formatBrt(date: Date): string {
  return BRT_FORMAT.format(date).replace(',', '');
}

/**
 * Impressão digital (SHA-256) do que seria publicado: texto, mídia e destinos (com o texto final de cada um), em
 * ordem estável. Gravada na proposta e recomputada na confirmação: se mudou, o usuário não viu esse conteúdo
 * (edição em outra aba) e a ação falha como obsoleta (BR-CHAT-016). Nunca vai ao modelo nem à API.
 */
export function postContentFingerprint(post: ActionPost): string {
  const targets = post.targets
    .map((target) => [target.connectionId, target.platform, target.message])
    .map((parts) => JSON.stringify(parts))
    .sort();
  const canonical = JSON.stringify({ message: post.message, imageUrl: post.imageUrl, targets });
  return createHash('sha256').update(canonical).digest('hex');
}

const platformOf = (target: ActionPost['targets'][number]): SocialPlatform | null =>
  target.connection?.platform ?? target.platform;

export function hasZapiTarget(post: ActionPost): boolean {
  return post.targets.some((target) => platformOf(target) === 'WHATSAPP_ZAPI');
}

/**
 * Janela de silêncio do WhatsApp em grupos (Z-API): o envio nela falha de vez, sem adiar (`QUIET_HOURS` não é
 * retentável). Reusa a função e a política da Z-API, sem copiar as horas.
 */
export function zapiWouldBeQuiet(post: ActionPost, at: Date, policy: ZapiSendPolicy): boolean {
  return hasZapiTarget(post) && isQuietHour(brazilClock(at).hour, policy);
}

/** Resumo do banco (BR-CHAT-016): prévia sanitizada, canais, horário em ISO e BRT, avisos. */
export function buildActionSummary(
  post: ActionPost,
  scheduledAt: Date,
  policy: ZapiSendPolicy,
): ChatActionSummary {
  const warnings: string[] = [];
  if (hasZapiTarget(post)) {
    warnings.push(
      `Grupos de WhatsApp não recebem envios entre ${policy.quietStartHour}h e ${policy.quietEndHour}h (horário de Brasília).`,
    );
  }
  return {
    postId: post.id,
    preview: cleanExternalText(post.message, CHAT_POST_PREVIEW_MAX_CHARS),
    channels: post.targets.map((target) => ({
      platform: platformOf(target) ?? 'REMOVIDO',
      label: target.connection ? cleanExternalText(target.connection.label, 120) : null,
    })),
    scheduledAt: scheduledAt.toISOString(),
    scheduledAtBrt: formatBrt(scheduledAt),
    warnings,
  };
}

/** Fim do prazo de desfazer (`scheduledAt` − 60 s) ou `null` se já passou. */
export function undoableUntil(scheduledAt: Date, now: number = Date.now()): string | null {
  const limit = scheduledAt.getTime() - CHAT_ACTION_UNDO_LEAD_MS;
  return limit > now ? new Date(limit).toISOString() : null;
}
