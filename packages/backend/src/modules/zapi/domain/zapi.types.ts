/** Linguagem do domínio do WhatsApp em grupos (QR Code): tipos puros, sem Nest, Prisma nem HTTP. */

/** Identifica UM canal: a sessão de WhatsApp (QR Code) de um usuário. `channelId` é o id do usuário, vindo do servidor. */
export interface ZapiChannelAuth {
  channelId: string;
}

/** Conexão = um canal + um grupo. É o que fica guardado (cifrado) na `SocialConnection`. */
export interface ZapiCredential extends ZapiChannelAuth {
  /** Id canônico do grupo (`<dígitos>@g.us`). */
  groupId: string;
  /** Quando o sistema confirmou no WhatsApp que o número é admin e que só admins falam (ISO 8601). */
  verifiedAt: string;
  /** Número do canal (só dígitos) no momento da conexão; informativo. */
  botPhone?: string;
}

/** Um grupo como o WhatsApp o mostra agora. O nome (`subject`) só volta na leitura; nunca vai para a credencial. */
export interface ZapiGroupInfo {
  groupId: string;
  subject: string;
  botIsAdmin: boolean;
  adminOnlyMessages: boolean;
}

/** Estado da sessão do canal. */
export interface ZapiChannelStatus {
  /** `true` quando o WhatsApp do canal está conectado (QR escaneado e celular online). */
  connected: boolean;
  /** Número conectado (só dígitos); vazio se ainda não conectado. */
  phone: string;
  /** Sempre `true` com o Baileys (todo canal é WhatsApp por QR Code); mantido pela porta. */
  isQrWhatsapp: boolean;
}

/** Por que uma chamada ao WhatsApp falhou. Nunca carrega detalhe de terceiro. */
export type ZapiFailureReason =
  'network' | 'unauthorized' | 'not_found' | 'not_connected' | 'http' | 'unexpected';

export type ZapiResult<T> =
  { ok: true; data: T } | { ok: false; reason: ZapiFailureReason; status?: number };

/** O que o dispatch sabe de quem publica; a credencial sozinha não diz de quem é a conexão. */
export interface ZapiPublishContext {
  userId: string;
  connectionId: string;
}
