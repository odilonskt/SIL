/** Linguagem do domínio da Z-API: tipos puros, sem Nest, Prisma nem HTTP. */

/** Dados para falar com UMA instância (um número de WhatsApp) na Z-API. */
export interface ZapiInstanceAuth {
  instanceId: string;
  token: string;
  clientToken: string;
}

/** Conexão = uma instância + um grupo. É o que fica guardado (cifrado) na `SocialConnection`. */
export interface ZapiCredential extends ZapiInstanceAuth {
  /** Id do grupo na Z-API, ex.: `120363019502650977-group`. */
  groupId: string;
  /** Número do WhatsApp da instância (só dígitos): é como achamos o bot na lista de participantes do grupo. */
  botPhone: string;
}

export interface ZapiParticipant {
  phone: string;
  isAdmin: boolean;
  isSuperAdmin: boolean;
}

export interface ZapiGroupMetadata {
  phone: string;
  subject: string;
  adminOnlyMessage: boolean;
  participants: ZapiParticipant[];
}

export interface ZapiGroupSummary {
  phone: string;
  name: string;
}

/**
 * O que a Z-API devolve para parear o número: o QR Code (imagem em data URL) ou, em aparelhos que exigem Passkey,
 * um desafio que só se conclui no painel da Z-API (o desafio em si nunca sai do servidor).
 */
export type PairingQr = { kind: 'qr'; imageDataUrl: string } | { kind: 'passkey' };

/** Por que uma chamada à Z-API falhou. Nunca carrega corpo de resposta de terceiro. */
export type ZapiFailureReason =
  'network' | 'unauthorized' | 'not_connected' | 'http' | 'unexpected';

export type ZapiResult<T> =
  { ok: true; data: T } | { ok: false; reason: ZapiFailureReason; status?: number };

/** O que o dispatch sabe de quem publica; a credencial sozinha não diz de quem é a conexão. */
export interface ZapiPublishContext {
  userId: string;
  connectionId: string;
}
