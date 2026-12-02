import { ContentDecision, ContentPolicy } from './content-policy';
import { Reservation, ZapiSendPolicy } from './send-policy';
import {
  ZapiChannelAuth,
  ZapiChannelStatus,
  ZapiCredential,
  ZapiGroupInfo,
  ZapiResult,
} from './zapi.types';

/**
 * Portas do domínio: o que a aplicação precisa do mundo de fora. São classes abstratas (e não interfaces) para
 * servirem de token de injeção do Nest. Cada uma tem UMA implementação em `infrastructure/`; trocar Redis, o WhatsApp
 * ou o banco é escrever outra implementação, sem tocar na aplicação.
 */

/** Fala com o WhatsApp (Baileys). */
export abstract class ZapiGateway {
  /** Estado do canal (conectado? número? é WhatsApp por QR Code?). */
  abstract channelStatus(auth: ZapiChannelAuth): Promise<ZapiResult<ZapiChannelStatus>>;
  /** QR Code (imagem em data URL) para escanear em WhatsApp > Aparelhos conectados; `null` se já conectado. */
  abstract pairingQr(auth: ZapiChannelAuth): Promise<ZapiResult<{ imageDataUrl: string | null }>>;
  /** Grupos em que o número conectado participa, com admin e "só admin fala" lidos do WhatsApp agora. */
  abstract groups(auth: ZapiChannelAuth): Promise<ZapiResult<ZapiGroupInfo[]>>;
  abstract sendToGroup(
    credential: ZapiCredential,
    message: { text: string; imageUrl?: string },
  ): Promise<ZapiResult<{ messageId: string }>>;
}

export interface ReserveSendInput {
  userId: string;
  channelId: string;
  /** Teto diário do plano, somando todos os canais do usuário. */
  planDailyLimit: number;
}

/** Reserva o direito de enviar agora, aplicando tetos e intervalo. Falha fechado: na dúvida, não envia. */
export abstract class SendThrottle {
  abstract reserve(
    input: ReserveSendInput,
    policy: ZapiSendPolicy,
    now: Date,
  ): Promise<Reservation>;
}

/** Guarda de conteúdo: guarda só a impressão digital do texto. Erro propaga: quem chama falha fechado. */
export abstract class ContentGuard {
  abstract check(
    channelId: string,
    groupId: string,
    fingerprint: string,
    policy: ContentPolicy,
    now: Date,
  ): Promise<ContentDecision>;
  /** Chamar só depois de um envio bem-sucedido. */
  abstract record(
    channelId: string,
    groupId: string,
    fingerprint: string,
    policy: ContentPolicy,
    now: Date,
  ): Promise<void>;
}

/** Conexões de grupo do usuário. A credencial só existe decifrada dentro da implementação e no objeto devolvido. */
export interface StoredZapiConnection {
  id: string;
  label: string;
  isActive: boolean;
  createdAt: Date;
}

export abstract class ZapiConnectionRepository {
  /** Cria sob o teto de conexões do plano, na mesma transação, com auditoria. */
  abstract create(
    userId: string,
    label: string,
    credential: ZapiCredential,
  ): Promise<StoredZapiConnection>;
  abstract list(userId: string): Promise<StoredZapiConnection[]>;
  abstract findCredential(userId: string, connectionId: string): Promise<ZapiCredential | null>;
  abstract listCredentials(userId: string): Promise<ZapiCredential[]>;
  /** `false` quando a conexão não existe para este usuário. Recusa (409) se há envio agendado ou campanha ativa. */
  abstract remove(userId: string, connectionId: string): Promise<boolean>;
}

export interface ConsentRecord {
  acceptedAt: Date;
  termsVersion: number;
}

export abstract class ZapiConsentRepository {
  abstract find(userId: string): Promise<ConsentRecord | null>;
  abstract accept(userId: string): Promise<ConsentRecord>;
  abstract currentTermsVersion(): Promise<number>;
}
