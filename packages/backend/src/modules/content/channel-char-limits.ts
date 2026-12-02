import { SocialPlatform } from '../../../generated/prisma/client';

/**
 * Limite de caracteres do CORPO da publicação por canal (design.md D3 da
 * change `validar-templates-de-conteudo`). Construída do zero: nenhum
 * publisher em `automation/publishers/` tinha limite de corpo antes desta
 * change (só `NOTION_TITLE_MAX_LENGTH`/`WECHAT_TITLE_MAX_LENGTH`, que são
 * limite de TÍTULO).
 *
 * Valores vêm do limite documentado publicamente de cada API; quando a
 * plataforma não documenta um teto fixo pro tipo de conteúdo que publicamos,
 * o valor é uma aproximação conservadora (marcado abaixo).
 *
 * Único lugar que define isso — reaproveitado por `POST /content-templates/preview`
 * e, depois, pela change `gerar-copy-ia-por-canal-e-idioma` (nunca duplicar
 * esta tabela em outro módulo).
 */
export const CHANNEL_CHAR_LIMITS: Record<SocialPlatform, number> = {
  X: 280, // limite real da API
  TELEGRAM: 4096, // sendMessage; com foto a legenda vai só até 1024 (ver getChannelCharLimit)
  WHATSAPP: 4096, // Cloud API
  INSTAGRAM: 2200, // legenda
  DISCORD: 4096, // embed.description (payload atual usa embed)
  LINE: 5000, // mensagem de texto
  WECHAT: 2000, // corpo do artigo (aproximação; título já tem teto próprio)
  WEIBO: 2000, // aproximação — limite varia por tipo de conta
  VK: 4096, // post de wall
  TIKTOK_SHOP: 2200, // descrição de produto, aproximação
  POSTIZ: 2200, // agregador — usa o menor teto comum entre canais
  SAAS_FEED: 4096, // feed interno, sem limite externo real; teto alto de segurança
  NOTION: 2000, // corpo de página, aproximação
  WHATSAPP_ASSISTED: 4096, // mesmo teto do WhatsApp; o texto vai no `wa.me?text=` (#176)
  WHATSAPP_ZAPI: 4096, // texto puro por QR Code, teto conservador; com imagem a legenda cai para 1024 (abaixo)
};

/**
 * Legenda de foto do Telegram (`sendPhoto.caption`): a Bot API aceita até 1024 caracteres, contra 4096 do
 * `sendMessage`. Acima disso ela recusa a mensagem inteira com HTTP 400 (confirmado contra a API real: foto com
 * legenda de 300 caracteres aceita, de 1100 recusada, e texto puro de 1100 aceito).
 */
export const TELEGRAM_PHOTO_CAPTION_LIMIT = 1024;

/** Canais em que a imagem muda o teto do texto: o post vira "mídia + legenda", e a legenda tem teto menor. */
const PHOTO_CAPTION_LIMITS: Partial<Record<SocialPlatform, number>> = {
  TELEGRAM: TELEGRAM_PHOTO_CAPTION_LIMIT,
  // Legenda de imagem do WhatsApp: aproximação conservadora (1024), o WhatsApp em grupos repassa a legenda ao app.
  WHATSAPP_ZAPI: 1024,
};

export interface ChannelCharLimitOptions {
  /** O post leva imagem (no Telegram vai como foto + legenda). Padrão: sem imagem. */
  hasImage?: boolean;
}

export function getChannelCharLimit(
  platform: SocialPlatform,
  { hasImage = false }: ChannelCharLimitOptions = {},
): number {
  const limit = CHANNEL_CHAR_LIMITS[platform];
  const captionLimit = hasImage ? PHOTO_CAPTION_LIMITS[platform] : undefined;
  return captionLimit === undefined ? limit : Math.min(limit, captionLimit);
}
