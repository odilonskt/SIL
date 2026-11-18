import { Reservation, ZapiSendPolicy } from './send-policy';
import {
  PairingQr,
  ZapiCredential,
  ZapiGroupMetadata,
  ZapiGroupSummary,
  ZapiInstanceAuth,
  ZapiResult,
} from './zapi.types';

/**
 * Portas do domínio: o que a aplicação precisa do mundo de fora. São classes abstratas (e não interfaces) para
 * servirem de token de injeção do Nest. Cada uma tem UMA implementação em `infrastructure/`; trocar Redis, a API da
 * Z-API ou o banco é escrever outra implementação, sem tocar na aplicação.
 */

/** Fala com a Z-API. */
export abstract class ZapiGateway {
  abstract status(auth: ZapiInstanceAuth): Promise<ZapiResult<{ connected: boolean }>>;
  abstract device(auth: ZapiInstanceAuth): Promise<ZapiResult<{ phone: string }>>;
  /** QR Code para o cliente escanear no WhatsApp (Aparelhos conectados). Só faz sentido com a instância desconectada. */
  abstract pairingQr(auth: ZapiInstanceAuth): Promise<ZapiResult<PairingQr>>;
  abstract listGroups(auth: ZapiInstanceAuth): Promise<ZapiResult<ZapiGroupSummary[]>>;
  abstract groupMetadata(
    auth: ZapiInstanceAuth,
    groupId: string,
  ): Promise<ZapiResult<ZapiGroupMetadata>>;
  abstract sendToGroup(
    credential: ZapiCredential,
    message: {
      text: string;
      imageUrl?: string;
      delayMessageSeconds: number;
      delayTypingSeconds: number;
    },
  ): Promise<ZapiResult<{ messageId: string }>>;
}

export interface ReserveSendInput {
  userId: string;
  instanceId: string;
  /** Teto diário do plano, somando todas as instâncias do usuário. */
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
