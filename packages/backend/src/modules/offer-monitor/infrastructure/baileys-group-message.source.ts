import { Injectable, Logger } from '@nestjs/common';
import {
  BaileysSessionManager,
  MessagesUpsert,
} from '../../zapi/infrastructure/baileys-session.manager';
import { GroupMessage } from '../domain/group-message';
import { groupCore } from '../domain/group-id';
import { GroupMessageHandler, GroupMessageSource } from '../domain/monitor.ports';

const GROUP_JID_SUFFIX = '@g.us';
const NOTIFY = 'notify';

/** Só os campos lidos da mensagem do Baileys: remetente, LID e nome nem entram no tipo. */
export interface RawGroupMessage {
  key?: { remoteJid?: string | null; fromMe?: boolean | null } | null;
  message?: {
    conversation?: string | null;
    extendedTextMessage?: { text?: string | null } | null;
  } | null;
  messageTimestamp?: number | { toNumber(): number } | null;
}

export type GroupText = Omit<GroupMessage, 'userId'>;

function timestampOf(raw: RawGroupMessage['messageTimestamp'], fallback: Date): Date {
  const seconds = typeof raw === 'number' ? raw : raw?.toNumber();
  return seconds && seconds > 0 ? new Date(seconds * 1000) : fallback;
}

/**
 * Reduz uma mensagem do Baileys a `{groupId, text, receivedAt}`. `null` para o que não interessa: conversa individual,
 * mensagem nossa (evita laço) e o que não é texto. É aqui que o remetente é descartado (BR-MON-008).
 */
export function toGroupText(raw: RawGroupMessage, now: Date = new Date()): GroupText | null {
  const groupId = raw.key?.remoteJid;
  if (!groupId?.endsWith(GROUP_JID_SUFFIX) || raw.key?.fromMe) {
    return null;
  }
  const text = raw.message?.conversation ?? raw.message?.extendedTextMessage?.text;
  if (!text) {
    return null;
  }
  return { groupId, text, receivedAt: timestampOf(raw.messageTimestamp, now) };
}

/**
 * Fonte das mensagens de grupo: o `messages.upsert` da sessão Baileys do usuário. Só escuta os grupos pedidos em
 * `listen` e descarta o resto antes de qualquer leitura do texto.
 * shortcut: a sessão vive no processo de UMA réplica; com várias réplicas, só a que tem a sessão recebe mensagens.
 */
@Injectable()
export class BaileysGroupMessageSource extends GroupMessageSource {
  private readonly logger = new Logger(BaileysGroupMessageSource.name);
  // Grupos escutados por usuário; a entrada sai em `stop` (ou quando a sessão cai), então o mapa não cresce sem teto.
  private readonly wanted = new Map<string, Set<string>>();
  private handler: GroupMessageHandler | null = null;

  constructor(private readonly sessions: BaileysSessionManager) {
    super();
  }

  subscribe(handler: GroupMessageHandler): void {
    this.handler = handler;
  }

  onReady(handler: (userId: string) => void): void {
    this.sessions.onSessionOpen(handler);
  }

  async listen(userId: string, groupIds: readonly string[]): Promise<boolean> {
    const connected = await this.sessions.addMessageListener(userId, (event) =>
      this.onUpsert(userId, event),
    );
    if (connected) {
      this.wanted.set(userId, new Set(groupIds.map(groupCore)));
    } else {
      this.wanted.delete(userId);
    }
    return connected;
  }

  stop(userId: string): void {
    this.sessions.removeMessageListener(userId);
    this.wanted.delete(userId);
  }

  private onUpsert(userId: string, event: MessagesUpsert): void {
    const groups = this.wanted.get(userId);
    if (event.type !== NOTIFY || !groups || !this.handler) {
      return;
    }
    for (const raw of event.messages) {
      if (groups.has(groupCore(raw.key?.remoteJid ?? ''))) {
        void this.deliver(userId, raw);
      }
    }
  }

  private async deliver(userId: string, raw: RawGroupMessage): Promise<void> {
    const parsed = toGroupText(raw);
    if (parsed === null) {
      return;
    }
    try {
      await this.handler?.({ userId, ...parsed });
    } catch {
      // Nunca o texto da mensagem no log.
      this.logger.warn('Falha ao processar mensagem de grupo');
    }
  }
}
