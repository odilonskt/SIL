import { Injectable, Logger } from '@nestjs/common';
import type { AnyMessageContent, BaileysEventMap, WASocket } from 'baileys';
import { CredentialCryptoService } from '../../shared/crypto/credential-crypto.service';
import { RedisService } from '../../shared/redis/redis.service';
import { ZapiGroupInfo } from '../domain/zapi.types';
import { BaileysAuthLib, loadAuthState } from './baileys-auth-state';
import { toZapiGroups } from './baileys-group.mapper';

type BaileysModule = typeof import('baileys');

/** O Baileys 7 é só ESM e o backend é CommonJS: `import()` de verdade (o `tsc` o trocaria por `require`). */
const importEsm = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<BaileysModule>;

const SESSION_TTL_SECONDS = 90 * 24 * 3600;
const POLL_MS = 250;
const CONNECT_WAIT_MS = 10_000;
const GROUPS_TTL_MS = 60_000;
const LOGGED_OUT = 401;
const MAX_RECONNECTS = 5;

interface CachedGroups {
  at: number;
  groups: ZapiGroupInfo[];
}

/** Lote de mensagens do WhatsApp (`messages.upsert`), como o Baileys entrega. */
export type MessagesUpsert = BaileysEventMap['messages.upsert'];
export type MessagesListener = (event: MessagesUpsert) => void;

/** Sem sessão aberta para este usuário (nunca pareou, saiu ou ainda conectando). */
export class NotConnectedError extends Error {}

interface Session {
  sock?: WASocket;
  connected: boolean;
  phone: string;
  qr?: string;
  reconnects: number;
  closed: boolean;
}

const silentLogger = {
  level: 'silent',
  child() {
    return silentLogger;
  },
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/**
 * Uma sessão do WhatsApp (Baileys, não oficial) por usuário, no próprio processo do backend. O QR Code sai do
 * evento `connection.update`; a sessão fica cifrada no Redis e é retomada sob demanda após reinício.
 * shortcut: sessões em memória de UMA réplica do backend; com várias réplicas, fixe o usuário a uma ou use lock.
 */
@Injectable()
export class BaileysSessionManager {
  private readonly logger = new Logger(BaileysSessionManager.name);
  private readonly sessions = new Map<string, Session>();
  // shortcut: cache por processo de 60 s; com várias réplicas cada uma consulta o WhatsApp, passe a Redis se o volume doer.
  private readonly groupsCache = new Map<string, CachedGroups>();
  // Um ouvinte por usuário, lido a cada evento: sobrevive à troca de socket numa reconexão e sai em `removeMessageListener`.
  private readonly messageListeners = new Map<string, MessagesListener>();
  private readonly openHandlers: Array<(userId: string) => void> = [];
  private lib?: Promise<BaileysModule>;

  constructor(
    private readonly redis: RedisService,
    private readonly crypto: CredentialCryptoService,
  ) {}

  /** Conectado agora? Retoma a sessão salva (se houver) e espera um pouco o socket abrir. */
  async status(userId: string): Promise<{ connected: boolean; phone: string }> {
    const session = await this.ensure(userId, false);
    if (session) {
      await this.waitFor(session, () => session.connected, CONNECT_WAIT_MS);
    }
    return { connected: session?.connected === true, phone: session?.phone ?? '' };
  }

  /** Registra (troca, se já houver) o ouvinte de mensagens do usuário. `false` se a sessão não está conectada. */
  async addMessageListener(userId: string, listener: MessagesListener): Promise<boolean> {
    if (!(await this.status(userId)).connected) {
      this.messageListeners.delete(userId);
      return false;
    }
    this.messageListeners.set(userId, listener);
    return true;
  }

  removeMessageListener(userId: string): void {
    this.messageListeners.delete(userId);
  }

  /** Avisa sempre que a sessão de um usuário abre (QR lido, retomada ou reconexão); quem recebe deve ser idempotente. */
  onSessionOpen(handler: (userId: string) => void): void {
    this.openHandlers.push(handler);
  }

  /** QR atual (texto), ou `null` se já conectou. Lança se o WhatsApp não mandou QR a tempo. */
  async qr(userId: string, timeoutMs = 15_000): Promise<string | null> {
    const session = (await this.ensure(userId, true)) as Session;
    await this.waitFor(session, () => session.connected || Boolean(session.qr), timeoutMs);
    if (session.connected) {
      return null;
    }
    if (!session.qr) {
      throw new Error('QR Code não gerado a tempo');
    }
    return session.qr;
  }

  /** Grupos do número conectado, do cache quando ainda vale; só consulta o WhatsApp após o TTL. */
  async groups(userId: string): Promise<ZapiGroupInfo[]> {
    const cached = this.groupsCache.get(userId);
    if (cached && Date.now() - cached.at < GROUPS_TTL_MS) {
      return cached.groups;
    }
    const sock = await this.connectedSocket(userId);
    const all = await sock.groupFetchAllParticipating();
    const self = [sock.user?.id, sock.user?.lid].filter((id): id is string => Boolean(id));
    const groups = toZapiGroups(all, self);
    this.groupsCache.set(userId, { at: Date.now(), groups });
    return groups;
  }

  async send(userId: string, jid: string, content: AnyMessageContent): Promise<string> {
    const sock = await this.connectedSocket(userId);
    const sent = await sock.sendMessage(jid, content);
    const id = sent?.key?.id;
    if (!id) {
      throw new Error('WhatsApp não confirmou o envio');
    }
    return id;
  }

  /** Socket da sessão conectada; `NotConnectedError` se não houver (espera um pouco o socket abrir). */
  private async connectedSocket(userId: string): Promise<WASocket> {
    const session = await this.ensure(userId, false);
    if (session) {
      await this.waitFor(session, () => session.connected, CONNECT_WAIT_MS);
    }
    if (!session?.connected || !session.sock) {
      throw new NotConnectedError();
    }
    return session.sock;
  }

  private async ensure(userId: string, create: boolean): Promise<Session | null> {
    const existing = this.sessions.get(userId);
    if (existing) {
      return existing;
    }
    if (!create && !(await this.store(userId).read())) {
      return null;
    }
    const session: Session = { connected: false, phone: '', reconnects: 0, closed: false };
    this.sessions.set(userId, session);
    await this.open(userId, session);
    return session;
  }

  private store(userId: string) {
    const key = `wa:auth:${userId}`;
    return {
      read: async () => {
        const saved = await this.redis.getJson<{ v: string }>(key);
        return saved ? this.crypto.decrypt(saved.v) : null;
      },
      write: (blob: string) =>
        this.redis.setJson(key, { v: this.crypto.encrypt(blob) }, SESSION_TTL_SECONDS),
      remove: () => this.redis.deleteKeys(key),
    };
  }

  private async open(userId: string, session: Session): Promise<void> {
    const baileys = await (this.lib ??= importEsm('baileys'));
    const store = this.store(userId);
    const { state, saveCreds } = await loadAuthState(store, baileys as unknown as BaileysAuthLib);
    const sock = baileys.default({
      auth: state,
      logger: silentLogger as never,
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    session.sock = sock;
    sock.ev.on('creds.update', () => void saveCreds());
    sock.ev.on('messages.upsert', (event) => this.messageListeners.get(userId)?.(event));
    sock.ev.on('connection.update', (update) => {
      if (update.qr) {
        session.qr = update.qr;
      }
      if (update.connection === 'open') {
        session.connected = true;
        session.qr = undefined;
        session.reconnects = 0;
        session.phone = (sock.user?.id ?? '').split(':')[0].split('@')[0].replace(/\D/g, '');
        this.openHandlers.forEach((handler) => handler(userId));
      }
      if (update.connection === 'close') {
        session.connected = false;
        this.groupsCache.delete(userId);
        const error = update.lastDisconnect?.error as
          { output?: { statusCode?: number } } | undefined;
        void this.onClose(userId, session, error?.output?.statusCode);
      }
    });
  }

  private async onClose(userId: string, session: Session, code?: number): Promise<void> {
    if (session.closed) {
      return;
    }
    if (code === LOGGED_OUT || session.reconnects >= MAX_RECONNECTS) {
      session.closed = true;
      this.sessions.delete(userId);
      this.messageListeners.delete(userId);
      if (code === LOGGED_OUT) {
        await this.store(userId).remove();
      }
      this.logger.warn(`Sessão WhatsApp encerrada (código ${code ?? 'desconhecido'})`);
      return;
    }
    // Após escanear o QR o WhatsApp fecha de propósito (restartRequired): abrir um socket novo é o fluxo normal.
    session.reconnects += 1;
    await new Promise((resolve) => setTimeout(resolve, 1000 * session.reconnects));
    await this.open(userId, session).catch(() => this.onClose(userId, session));
  }

  private async waitFor(session: Session, done: () => boolean, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!done() && !session.closed && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }
}
