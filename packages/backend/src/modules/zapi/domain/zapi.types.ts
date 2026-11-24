/** Linguagem do domínio da Z-API Omni: tipos puros, sem Nest, Prisma nem HTTP. */

/** Dados para falar com UM canal (um número de WhatsApp conectado por QR Code) no Omni Z-API. */
export interface ZapiChannelAuth {
  channelId: string;
  /** Secret Key do workspace (header `Authorization: Bearer`). Nunca vai para o navegador nem para log. */
  secretKey: string;
}

/** Conexão = um canal + um grupo. É o que fica guardado (cifrado) na `SocialConnection`. */
export interface ZapiCredential extends ZapiChannelAuth {
  /** Identificador do grupo, informado pelo cliente (o Omni não lista grupos). */
  groupId: string;
  /** Quando o cliente declarou que o número é admin do grupo e que só admins falam (ISO 8601). */
  adminDeclaredAt: string;
  /** Número do canal (só dígitos) no momento da conexão; informativo. */
  botPhone?: string;
}

/** Estado do canal no Omni. */
export interface ZapiChannelStatus {
  /** `true` quando o WhatsApp do canal está conectado (QR escaneado e celular online). */
  connected: boolean;
  /** Número conectado (só dígitos); vazio se ainda não conectado. */
  phone: string;
  /** Só canais `Z_API_WHATSAPP` (WhatsApp por QR Code) servem a este recurso. */
  isQrWhatsapp: boolean;
}

/** Por que uma chamada ao Omni falhou. Nunca carrega corpo de resposta de terceiro. */
export type ZapiFailureReason =
  'network' | 'unauthorized' | 'not_found' | 'not_connected' | 'http' | 'unexpected';

export type ZapiResult<T> =
  { ok: true; data: T } | { ok: false; reason: ZapiFailureReason; status?: number };

/** O que o dispatch sabe de quem publica; a credencial sozinha não diz de quem é a conexão. */
export interface ZapiPublishContext {
  userId: string;
  connectionId: string;
}
